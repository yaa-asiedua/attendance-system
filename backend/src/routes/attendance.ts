import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db/prisma.js';
import { HttpError } from '../http/errors.js';
import { currentUser, requireRole } from '../auth/middleware.js';
import { getSettings } from '../settings.js';
import { dbDate, durationLabel, hhmmToMinutes, localTime, localToUtc } from '../time.js';
import { isValidYmd } from '../attendance/day.js';
import { time12 } from '../reports/labels.js';
import { audit, who, type Change } from '../audit/log.js';

export const attendanceRouter = Router();

const hhmm = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time like 08:30.')
  .nullable();
const correctionBody = z.object({
  staffId: z.string().min(1),
  date: z.string().refine(isValidYmd, 'Choose a valid date.'),
  clockIn: hhmm,
  clockOut: hhmm,
  reason: z.string({ error: 'Say why the record is being corrected.' }).trim().min(3, 'Say why the record is being corrected.').max(200, 'Keep the reason under 200 characters.'),
});

/**
 * PUT /api/attendance - the admin corrects one person's clock-in and clock-out for one day.
 * clockIn null = they didn't come (the record is removed, so the day shows as absent, on leave, etc.).
 * Late or on time is worked out again from the corrected clock-in time. Every correction goes in the activity log.
 */
attendanceRouter.put('/', ...requireRole('ADMIN'), async (req, res) => {
  const v = correctionBody.parse(req.body ?? {});
  const s = await getSettings();
  const now = localTime(new Date(), s.timezone);
  const staff = await prisma.staff.findUnique({ where: { id: v.staffId } });
  if (!staff || staff.role === 'ADMIN') throw new HttpError(400, 'Choose a valid staff member.', 'INVALID_INPUT');
  if (v.date > now.date) throw new HttpError(400, "You can't enter attendance for a day that hasn't happened yet.", 'INVALID_INPUT');
  if (v.clockOut && !v.clockIn) throw new HttpError(400, 'Enter the clock-in time too.', 'INVALID_INPUT');
  const minIn = v.clockIn ? hhmmToMinutes(v.clockIn) : null;
  const minOut = v.clockOut ? hhmmToMinutes(v.clockOut) : null;
  if (minIn !== null && minOut !== null && minOut <= minIn) throw new HttpError(400, 'The clock-out time must be after the clock-in time.', 'INVALID_INPUT');
  if (v.date === now.date && ((minIn ?? 0) > now.minutes || (minOut ?? 0) > now.minutes)) {
    throw new HttpError(400, "Those times are later than now. You can't enter a time that hasn't happened yet.", 'INVALID_INPUT');
  }

  const workDate = dbDate(v.date);
  const before = await prisma.attendanceRecord.findUnique({ where: { staffId_workDate: { staffId: staff.id, workDate } } });
  const fmt = (d: Date | null | undefined) => (d ? time12(localTime(d, s.timezone).time) : null);
  const beforeIn = fmt(before?.clockInAt);
  const beforeOut = fmt(before?.clockOutAt);
  const afterIn = v.clockIn ? time12(v.clockIn) : null;
  const afterOut = v.clockOut ? time12(v.clockOut) : null;
  if (beforeIn === afterIn && beforeOut === afterOut) throw new HttpError(400, 'Nothing has changed.', 'NO_CHANGE');

  const me = currentUser(req);
  if (!v.clockIn) {
    if (before) await prisma.attendanceRecord.delete({ where: { id: before.id } });
  } else {
    const clockInAt = localToUtc(v.date, v.clockIn, s.timezone);
    const clockOutAt = v.clockOut ? localToUtc(v.date, v.clockOut, s.timezone) : null;
    const data = {
      clockInAt,
      clockOutAt,
      status: (minIn! < hhmmToMinutes(s.lateThreshold) ? 'PRESENT' : 'LATE') as 'PRESENT' | 'LATE',
      workedMinutes: clockOutAt ? Math.max(0, Math.floor((clockOutAt.getTime() - clockInAt.getTime()) / 60_000)) : null,
      correctedAt: new Date(),
      correctedById: me.id,
      correctionNote: v.reason,
    };
    await prisma.attendanceRecord.upsert({
      where: { staffId_workDate: { staffId: staff.id, workDate } },
      create: { staffId: staff.id, workDate, ...data },
      update: data,
    });
  }

  const changes: Change[] = [];
  if (beforeIn !== afterIn) changes.push({ field: 'Clock in', from: beforeIn, to: afterIn });
  if (beforeOut !== afterOut) changes.push({ field: 'Clock out', from: beforeOut, to: afterOut });
  await audit(req, {
    category: 'ADMIN',
    action: 'RECORD_CORRECTED',
    target: { id: staff.id, name: who(staff) },
    summary: `Corrected ${who(staff)}'s attendance for ${v.date}: ${changes.map((c) => `${c.field.toLowerCase()} ${c.from ?? 'none'} → ${c.to ?? 'none'}`).join(', ')}. Reason: ${v.reason}`,
    details: { date: v.date, changes, reason: v.reason },
  });

  const after = await prisma.attendanceRecord.findUnique({ where: { staffId_workDate: { staffId: staff.id, workDate } } });
  res.json({
    record: after
      ? { status: after.status, clockIn: afterIn, clockOut: afterOut, workedLabel: after.workedMinutes != null ? durationLabel(after.workedMinutes) : null }
      : null,
  });
});
