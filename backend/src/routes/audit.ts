import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { requireRole } from '../auth/middleware.js';
import { getSettings } from '../settings.js';
import { localTime, localToUtc } from '../time.js';
import { addDays, isValidYmd } from '../attendance/day.js';
import { who } from '../audit/log.js';

export const auditRouter = Router();
const CATEGORIES = ['SECURITY', 'CLOCK', 'ADMIN', 'EMAIL'];
const PAGE = 100;

/**
 * GET /api/audit?from=&to=&category=&q=&before= - the activity log, newest first (admin only).
 * `before` is the id of the last entry already shown, to load the next page.
 */
auditRouter.get('/', ...requireRole('ADMIN'), async (req, res) => {
  const s = await getSettings();
  const tz = s.timezone;
  const now = new Date();
  const today = localTime(now, tz).date;
  const to = isValidYmd(req.query.to) ? req.query.to : today;
  const from = isValidYmd(req.query.from) ? req.query.from : addDays(to, -6);
  const category = typeof req.query.category === 'string' && CATEGORIES.includes(req.query.category) ? req.query.category : undefined;
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';

  const where: Prisma.AuditLogWhereInput = {
    at: { gte: localToUtc(from, '00:00', tz), lt: localToUtc(addDays(to, 1), '00:00', tz) },
    ...(category ? { category } : {}),
    ...(q
      ? {
          OR: [
            { summary: { contains: q, mode: 'insensitive' } },
            { actorName: { contains: q, mode: 'insensitive' } },
            { targetName: { contains: q, mode: 'insensitive' } },
            { ip: { contains: q } },
          ],
        }
      : {}),
  };
  const before = typeof req.query.before === 'string' ? await prisma.auditLog.findUnique({ where: { id: req.query.before } }) : null;
  const rows = await prisma.auditLog.findMany({
    where: before ? { AND: [where, { OR: [{ at: { lt: before.at } }, { at: before.at, id: { lt: before.id } }] }] } : where,
    orderBy: [{ at: 'desc' }, { id: 'desc' }],
    take: PAGE + 1,
  });
  const more = rows.length > PAGE;
  const page = rows.slice(0, PAGE);

  // The warning panel at the top of the page.
  const startOfToday = localToUtc(today, '00:00', tz);
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
  const [failedToday, lockedNow, locksThisWeek, unknownIdsToday] = await Promise.all([
    prisma.auditLog.count({ where: { action: { in: ['LOGIN_FAILED', 'ACCOUNT_LOCKED', 'LOGIN_WHILE_LOCKED'] }, at: { gte: startOfToday } } }),
    prisma.staff.findMany({ where: { lockedUntil: { gt: now } }, select: { id: true, fullName: true, staffNumber: true, lockedUntil: true } }),
    prisma.auditLog.count({ where: { action: 'ACCOUNT_LOCKED', at: { gte: weekAgo } } }),
    prisma.auditLog.count({ where: { action: 'LOGIN_FAILED', actorId: null, at: { gte: startOfToday } } }),
  ]);

  res.json({
    from,
    to,
    entries: page.map((e) => {
      const l = localTime(e.at, tz);
      return {
        id: e.id,
        date: l.date,
        time: l.time,
        category: e.category,
        action: e.action,
        actorName: e.actorName,
        targetName: e.targetName,
        summary: e.summary,
        details: e.details,
        ip: e.ip,
        device: e.userAgent,
      };
    }),
    nextBefore: more ? page[page.length - 1].id : null,
    warnings: {
      failedLoginsToday: failedToday,
      unknownIdsToday,
      locksThisWeek,
      lockedNow: lockedNow.map((p) => ({ id: p.id, name: who(p), until: localTime(p.lockedUntil!, tz).time })),
    },
  });
});
