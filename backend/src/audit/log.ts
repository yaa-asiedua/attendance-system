// The activity log: one line for every important thing that happens, written in plain language.
// Entries are only ever added. PINs are never written here.
import type { Request } from 'express';
import type { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma.js';

export type AuditCategory = 'SECURITY' | 'CLOCK' | 'ADMIN' | 'EMAIL';

export interface Change {
  field: string;
  from: string | null;
  to: string | null;
}

interface Entry {
  category: AuditCategory;
  action: string;
  summary: string;
  /** Defaults to the logged-in person. */
  actor?: { id: string | null; name: string };
  target?: { id: string | null; name: string };
  details?: Record<string, unknown>;
}

/** Writes one entry. Never stops the action it describes: a logging problem is reported in the server output instead. */
export async function audit(req: Request | null, e: Entry) {
  const user = req?.auth?.user;
  const actor = e.actor ?? (user ? { id: user.id, name: `${user.fullName} (${user.staffNumber})` } : { id: null, name: 'System' });
  try {
    await prisma.auditLog.create({
      data: {
        category: e.category,
        action: e.action,
        summary: e.summary.slice(0, 500),
        actorId: actor.id,
        actorName: actor.name,
        targetId: e.target?.id ?? null,
        targetName: e.target?.name ?? null,
        details: (e.details ?? undefined) as Prisma.InputJsonValue | undefined,
        ip: req?.ip ?? null,
        userAgent: req?.get('user-agent')?.slice(0, 300) ?? null,
      },
    });
  } catch (err) {
    console.error('Could not write to the activity log:', err);
  }
}

/** "Yaa (STF002)" */
export const who = (p: { fullName: string; staffNumber: string }) => `${p.fullName} (${p.staffNumber})`;

/** Lists what changed between two versions of something, for the log. Only the fields named in `labels`. */
export function diff<T extends Record<string, unknown>>(before: T, after: Partial<T>, labels: Partial<Record<keyof T, string>>, show: (k: keyof T, v: unknown) => string | null = (_k, v) => (v == null || v === '' ? null : String(v))): Change[] {
  const out: Change[] = [];
  for (const k of Object.keys(labels) as (keyof T)[]) {
    if (!(k in after) || after[k] === undefined) continue;
    const a = show(k, before[k]);
    const b = show(k, after[k]);
    if (a !== b) out.push({ field: labels[k]!, from: a, to: b });
  }
  return out;
}

/** The typed Staff ID for a failed login, unless it looks like a PIN typed in the wrong box. */
export const safeTypedId = (s: string) => (/^\d{4,8}$/.test(s.trim()) ? '(hidden: looked like a PIN)' : s.trim().slice(0, 50));
