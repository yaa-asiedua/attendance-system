import { Router } from 'express';
import { requireRole } from '../auth/middleware.js';
import { HttpError } from '../http/errors.js';
import { prisma } from '../db/prisma.js';
import { localTime } from '../time.js';
import { getSettings } from '../settings.js';
import { attendanceForDay, attendanceTrend, isValidYmd, recentActivity } from '../attendance/day.js';
import { unitScope } from './scope.js';

export const dashboardRouter = Router();

/**
 * GET /api/dashboard?date=YYYY-MM-DD&unitId=...
 * Admin: all units, or one unit. Unit head: always their own unit.
 */
dashboardRouter.get('/', ...requireRole('ADMIN', 'UNIT_HEAD'), async (req, res) => {
  const unitId = unitScope(req);
  const q = req.query.date;
  if (q !== undefined && !isValidYmd(q)) throw new HttpError(400, 'Please choose a valid date.', 'INVALID_INPUT');

  // No date given: today, in the bank's time zone.
  const date = typeof q === 'string' ? q : localTime(new Date(), (await getSettings()).timezone).date;
  const day = await attendanceForDay(date, unitId);

  const [trend, activity, unit] = await Promise.all([
    attendanceTrend(date, unitId),
    recentActivity(date, unitId),
    unitId ? prisma.unit.findUnique({ where: { id: unitId } }) : null,
  ]);
  const s = day.settings;
  res.json({
    date: day.date,
    today: day.today,
    unitId,
    unitName: unit?.name ?? null,
    workingDay: day.workingDay,
    holidayName: day.holidayName,
    counts: day.counts,
    rows: day.rows,
    trend,
    activity,
    settings: {
      lateThreshold: s.lateThreshold,
      morningReportTime: s.morningReportTime,
      closingReportTime: s.closingReportTime,
      timezone: s.timezone,
    },
  });
});
