import crypto from 'node:crypto';
import type { Role } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { config } from '../config.js';

export interface AuthUser {
  id: string;
  staffNumber: string;
  fullName: string;
  initials: string;
  role: Role;
  unitId: string | null;
  unitName: string | null;
  mustChangePin: boolean;
}

export interface AuthContext {
  sessionId: string;
  user: AuthUser;
}

const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const limitsFor = (role: Role) => (role === 'STAFF' ? config.session.staff : config.session.manager);

/** Don't write "last seen" to the database on every single request; once a minute is enough. */
const TOUCH_EVERY_MS = 60_000;

export function initials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** Creates a login pass. Returns the secret (goes in the cookie, never stored) and when it expires. */
export async function createSession(staffId: string, role: Role, meta: { ip?: string; userAgent?: string }) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + limitsFor(role).absoluteMinutes * 60_000);
  await prisma.session.create({
    data: { tokenHash: sha256(token), staffId, expiresAt, ip: meta.ip, userAgent: meta.userAgent?.slice(0, 300) },
  });
  return { token, expiresAt };
}

/** Checks a pass. Returns who it belongs to, or null if it is unknown, expired, cancelled or idle too long. */
export async function readSession(token: string): Promise<AuthContext | null> {
  const s = await prisma.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: { staff: { include: { unit: true } } },
  });
  if (!s || s.revokedAt || !s.staff.isActive) return null;
  const now = Date.now();
  const idleLimitMs = limitsFor(s.staff.role).idleMinutes * 60_000;
  if (s.expiresAt.getTime() <= now || s.lastSeenAt.getTime() + idleLimitMs <= now) return null;

  if (now - s.lastSeenAt.getTime() > TOUCH_EVERY_MS) {
    await prisma.session.update({ where: { id: s.id }, data: { lastSeenAt: new Date(now) } });
  }
  const st = s.staff;
  return {
    sessionId: s.id,
    user: {
      id: st.id,
      staffNumber: st.staffNumber,
      fullName: st.fullName,
      initials: initials(st.fullName),
      role: st.role,
      unitId: st.unitId,
      unitName: st.unit?.name ?? null,
      mustChangePin: st.mustChangePin,
    },
  };
}

export async function revokeSession(sessionId: string) {
  await prisma.session.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: new Date() } });
}

/** Logs a person out everywhere (optionally keeping one pass, e.g. the one they are using right now). */
export async function revokeAllSessions(staffId: string, exceptSessionId?: string) {
  await prisma.session.updateMany({
    where: { staffId, revokedAt: null, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) },
    data: { revokedAt: new Date() },
  });
}

/** Housekeeping: delete passes that ended more than 7 days ago. */
export async function deleteOldSessions() {
  const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60_000);
  const { count } = await prisma.session.deleteMany({ where: { OR: [{ expiresAt: { lt: cutoff } }, { revokedAt: { lt: cutoff } }] } });
  return count;
}
