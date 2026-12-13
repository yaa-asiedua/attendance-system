import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { HttpError } from '../http/errors.js';
import { currentUser, requireRole } from '../auth/middleware.js';
import { dbDate } from '../time.js';
import { isValidYmd } from '../attendance/day.js';
import { unitScope } from './scope.js';
import { audit, who } from '../audit/log.js';

export const leaveRouter = Router();
export const holidaysRouter = Router();

const ymd = (d: Date) => d.toISOString().slice(0, 10);
const dateField = (what: string) => z.string({ error: `Choose the ${what}.` }).refine(isValidYmd, `Choose a valid ${what}.`);

// ---------- Leave ----------

/** GET /api/leave?from=&to=&unitId= - admin: all (or one unit); unit head: their own unit. Default: today onwards. */
leaveRouter.get('/', ...requireRole('ADMIN', 'UNIT_HEAD'), async (req, res) => {
  const unitId = unitScope(req);
  const from = isValidYmd(req.query.from) ? req.query.from : undefined;
  const to = isValidYmd(req.query.to) ? req.query.to : undefined;
  const leave = await prisma.leave.findMany({
    where: {
      ...(from ? { endDate: { gte: dbDate(from) } } : {}),
      ...(to ? { startDate: { lte: dbDate(to) } } : {}),
      ...(unitId ? { staff: { unitId } } : {}),
    },
    include: { staff: { select: { fullName: true, staffNumber: true, unit: { select: { name: true } } } }, approvedBy: { select: { fullName: true } } },
    orderBy: [{ startDate: 'asc' }, { staff: { fullName: 'asc' } }],
  });
  res.json({
    leave: leave.map((l) => ({
      id: l.id,
      staffId: l.staffId,
      fullName: l.staff.fullName,
      staffNumber: l.staff.staffNumber,
      unitName: l.staff.unit?.name ?? null,
      startDate: ymd(l.startDate),
      endDate: ymd(l.endDate),
      reason: l.reason,
      approvedBy: l.approvedBy?.fullName ?? null,
    })),
  });
});

const leaveBody = z.object({
  staffId: z.string({ error: 'Choose a staff member.' }).min(1, 'Choose a staff member.'),
  startDate: dateField('first day of leave'),
  endDate: dateField('last day of leave'),
  reason: z.string().trim().max(200, 'Keep the reason under 200 characters.').optional(),
});

/** POST /api/leave - record approved leave (admin only). */
leaveRouter.post('/', ...requireRole('ADMIN'), async (req, res) => {
  const v = leaveBody.parse(req.body ?? {});
  if (v.endDate < v.startDate) throw new HttpError(400, 'The last day of leave is before the first day.', 'INVALID_INPUT');
  const staff = await prisma.staff.findUnique({ where: { id: v.staffId } });
  if (!staff || staff.role === 'ADMIN') throw new HttpError(400, 'Choose a valid staff member.', 'INVALID_INPUT');
  const overlap = await prisma.leave.findFirst({
    where: { staffId: v.staffId, startDate: { lte: dbDate(v.endDate) }, endDate: { gte: dbDate(v.startDate) } },
  });
  if (overlap) {
    throw new HttpError(
      409,
      `${staff.fullName} already has leave from ${ymd(overlap.startDate)} to ${ymd(overlap.endDate)} that overlaps these dates.`,
      'OVERLAP'
    );
  }
  const created = await prisma.leave.create({
    data: {
      staffId: v.staffId,
      startDate: dbDate(v.startDate),
      endDate: dbDate(v.endDate),
      reason: v.reason || null,
      approvedById: currentUser(req).id,
    },
  });
  await audit(req, {
    category: 'ADMIN',
    action: 'LEAVE_ADDED',
    target: { id: staff.id, name: who(staff) },
    summary: `Added leave for ${who(staff)}: ${v.startDate} to ${v.endDate}${v.reason ? ` (${v.reason})` : ''}`,
  });
  res.status(201).json({ leave: { id: created.id } });
});

/** DELETE /api/leave/:id - remove leave entered by mistake (admin only). */
leaveRouter.delete('/:id', ...requireRole('ADMIN'), async (req, res) => {
  const leave = await prisma.leave.findUnique({ where: { id: String(req.params.id) }, include: { staff: true } });
  if (!leave) throw new HttpError(404, 'Leave not found.', 'NOT_FOUND');
  await prisma.leave.delete({ where: { id: leave.id } });
  await audit(req, {
    category: 'ADMIN',
    action: 'LEAVE_REMOVED',
    target: { id: leave.staffId, name: who(leave.staff) },
    summary: `Removed leave for ${who(leave.staff)}: ${ymd(leave.startDate)} to ${ymd(leave.endDate)}`,
  });
  res.json({ ok: true });
});

// ---------- Public holidays ----------

/** GET /api/holidays?year=2026 - anyone who manages attendance can see the list. Default: this year and next. */
holidaysRouter.get('/', ...requireRole('ADMIN', 'UNIT_HEAD'), async (req, res) => {
  const year = Number(req.query.year);
  const where = Number.isInteger(year) && year > 2000 && year < 2100 ? { date: { gte: dbDate(`${year}-01-01`), lte: dbDate(`${year}-12-31`) } } : {};
  const holidays = await prisma.holiday.findMany({ where, orderBy: { date: 'asc' } });
  res.json({ holidays: holidays.map((h) => ({ id: h.id, date: ymd(h.date), name: h.name })) });
});

const holidayBody = z.object({
  date: dateField('date'),
  name: z.string({ error: 'Enter the holiday name.' }).trim().min(1, 'Enter the holiday name.').max(80, 'That name is too long.'),
});

/** POST /api/holidays { date, name } - admin only. */
holidaysRouter.post('/', ...requireRole('ADMIN'), async (req, res) => {
  const v = holidayBody.parse(req.body ?? {});
  try {
    const h = await prisma.holiday.create({ data: { date: dbDate(v.date), name: v.name } });
    await audit(req, { category: 'ADMIN', action: 'HOLIDAY_ADDED', summary: `Added the public holiday "${h.name}" on ${v.date}` });
    res.status(201).json({ holiday: { id: h.id, date: v.date, name: h.name } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      throw new HttpError(409, 'There is already a holiday on that date.', 'DUPLICATE');
    }
    throw e;
  }
});

/** DELETE /api/holidays/:id - admin only. */
holidaysRouter.delete('/:id', ...requireRole('ADMIN'), async (req, res) => {
  const h = await prisma.holiday.findUnique({ where: { id: String(req.params.id) } });
  if (!h) throw new HttpError(404, 'Holiday not found.', 'NOT_FOUND');
  await prisma.holiday.delete({ where: { id: h.id } });
  await audit(req, { category: 'ADMIN', action: 'HOLIDAY_REMOVED', summary: `Removed the public holiday "${h.name}" on ${ymd(h.date)}` });
  res.json({ ok: true });
});
