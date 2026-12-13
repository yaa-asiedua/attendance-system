// Works out everyone's attendance for one day, the way the dashboards and (later) the reports show it.
//
// Status for a person on a day, in this order:
//   clocked in        -> Present / Late (or "Clocked out" once they have left; their arrival status is kept too)
//   public holiday    -> Holiday
//   approved leave    -> On Leave
//   working day that is over (past day, or today after the closing report time) -> Absent
//   otherwise         -> Not recorded (yet)
// Holiday and leave are worked out from the current lists, so adding or removing leave later fixes past days too.
import type { AttendanceStatus, Prisma } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { getSettings } from '../settings.js';
import { dbDate, durationLabel, hhmmToMinutes, localTime } from '../time.js';
import { initials } from '../auth/sessions.js';

export type DayStatus = 'PRESENT' | 'LATE' | 'CLOCKED_OUT' | 'NOT_RECORDED' | 'ABSENT' | 'ON_LEAVE' | 'HOLIDAY';

export interface DayRow {
  staffId: string;
  staffNumber: string;
  fullName: string;
  initials: string;
  role: 'STAFF' | 'UNIT_HEAD' | 'ADMIN';
  unitId: string | null;
  unitName: string | null;
  status: DayStatus;
  /** Present or Late, for anyone who clocked in (also once clocked out). */
  arrival: 'PRESENT' | 'LATE' | null;
  clockIn: string | null;
  clockOut: string | null;
  workedMinutes: number | null;
  workedLabel: string | null;
  /** The admin corrected this day's times by hand; the reason. */
  correction: string | null;
}

export interface DayCounts {
  total: number;
  present: number;
  late: number;
  clockedOut: number;
  notRecorded: number;
  absent: number;
  onLeave: number;
  holiday: number;
}

const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
export const weekdayOf = (ymd: string) => WEEKDAYS[dbDate(ymd).getUTCDay()];
export const addDays = (ymd: string, n: number) => {
  const d = dbDate(ymd);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const isValidYmd = (s: unknown): s is string =>
  typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(dbDate(s).getTime()) && dbDate(s).toISOString().startsWith(s);

/** People whose attendance counts: active staff and unit heads (the admin account doesn't clock in). */
export function attendeeWhere(unitId?: string | null): Prisma.StaffWhereInput {
  return { isActive: true, role: { in: ['STAFF', 'UNIT_HEAD'] }, ...(unitId ? { unitId } : {}) };
}

export async function attendanceForDay(ymd: string, unitId?: string | null, now = new Date()) {
  const settings = await getSettings();
  const tz = settings.timezone;
  const local = localTime(now, tz);
  const workDate = dbDate(ymd);

  const staff = await prisma.staff.findMany({
    where: attendeeWhere(unitId),
    include: { unit: true },
    orderBy: [{ unit: { name: 'asc' } }, { fullName: 'asc' }],
  });
  const ids = staff.map((s) => s.id);
  const [records, leaves, holiday] = await Promise.all([
    prisma.attendanceRecord.findMany({ where: { workDate, staffId: { in: ids } } }),
    prisma.leave.findMany({ where: { staffId: { in: ids }, startDate: { lte: workDate }, endDate: { gte: workDate } } }),
    prisma.holiday.findUnique({ where: { date: workDate } }),
  ]);
  const recordFor = new Map(records.map((r) => [r.staffId, r]));
  const onLeave = new Set(leaves.map((l) => l.staffId));
  const workingDay = !holiday && settings.reportDays.split(',').includes(weekdayOf(ymd));
  const dayIsOver = ymd < local.date || (ymd === local.date && local.minutes >= hhmmToMinutes(settings.closingReportTime));

  const rows: DayRow[] = staff.map((s) => {
    const r = recordFor.get(s.id);
    let status: DayStatus;
    let arrival: DayRow['arrival'] = null;
    if (r?.clockInAt) {
      arrival = r.status === 'LATE' ? 'LATE' : 'PRESENT';
      status = r.clockOutAt ? 'CLOCKED_OUT' : arrival;
    } else if (holiday) status = 'HOLIDAY';
    else if (onLeave.has(s.id)) status = 'ON_LEAVE';
    else if (workingDay && dayIsOver) status = 'ABSENT';
    else status = 'NOT_RECORDED';
    return {
      staffId: s.id,
      staffNumber: s.staffNumber,
      fullName: s.fullName,
      initials: initials(s.fullName),
      role: s.role,
      unitId: s.unitId,
      unitName: s.unit?.name ?? null,
      status,
      arrival,
      clockIn: r?.clockInAt ? localTime(r.clockInAt, tz).time : null,
      clockOut: r?.clockOutAt ? localTime(r.clockOutAt, tz).time : null,
      workedMinutes: r?.workedMinutes ?? null,
      workedLabel: r?.workedMinutes != null ? durationLabel(r.workedMinutes) : null,
      correction: r?.correctedAt ? (r.correctionNote ?? '') : null,
    };
  });

  const count = (f: (r: DayRow) => boolean) => rows.filter(f).length;
  const counts: DayCounts = {
    total: rows.length,
    present: count((r) => r.arrival === 'PRESENT'),
    late: count((r) => r.arrival === 'LATE'),
    clockedOut: count((r) => r.status === 'CLOCKED_OUT'),
    notRecorded: count((r) => r.status === 'NOT_RECORDED'),
    absent: count((r) => r.status === 'ABSENT'),
    onLeave: count((r) => r.status === 'ON_LEAVE'),
    holiday: count((r) => r.status === 'HOLIDAY'),
  };

  return { date: ymd, today: local.date, workingDay, holidayName: holiday?.name ?? null, rows, counts, settings };
}

/**
 * Share of people who clocked in, for each of the last `n` working days up to and including `ymd`
 * (weekends and holidays skipped). Uses today's staff list.
 */
export async function attendanceTrend(ymd: string, unitId?: string | null, n = 10) {
  const settings = await getSettings();
  const workDays = settings.reportDays.split(',');
  const start = addDays(ymd, -60);
  const holidays = new Set(
    (await prisma.holiday.findMany({ where: { date: { gte: dbDate(start), lte: dbDate(ymd) } } })).map((h) =>
      h.date.toISOString().slice(0, 10)
    )
  );
  const days: string[] = [];
  for (let d = ymd; days.length < n && d >= start; d = addDays(d, -1)) {
    if (workDays.includes(weekdayOf(d)) && !holidays.has(d)) days.unshift(d);
  }
  if (days.length === 0) return [];

  const staff = await prisma.staff.findMany({ where: attendeeWhere(unitId), select: { id: true } });
  const total = staff.length;
  const records = await prisma.attendanceRecord.findMany({
    where: { staffId: { in: staff.map((s) => s.id) }, workDate: { gte: dbDate(days[0]), lte: dbDate(ymd) }, clockInAt: { not: null } },
    select: { workDate: true },
  });
  const perDay = new Map<string, number>();
  for (const r of records) {
    const k = r.workDate.toISOString().slice(0, 10);
    perDay.set(k, (perDay.get(k) ?? 0) + 1);
  }
  return days.map((date) => {
    const clockedIn = perDay.get(date) ?? 0;
    return { date, clockedIn, total, percent: total ? Math.round((clockedIn / total) * 100) : 0 };
  });
}

/** The latest clock-ins and clock-outs on a day, newest first. */
export async function recentActivity(ymd: string, unitId?: string | null, limit = 8) {
  const settings = await getSettings();
  const records = await prisma.attendanceRecord.findMany({
    where: { workDate: dbDate(ymd), clockInAt: { not: null }, staff: attendeeWhere(unitId) },
    include: { staff: { select: { fullName: true } } },
  });
  type Event = { fullName: string; action: 'CLOCK_IN' | 'CLOCK_OUT'; at: Date; status: AttendanceStatus };
  const events: Event[] = [];
  for (const r of records) {
    events.push({ fullName: r.staff.fullName, action: 'CLOCK_IN', at: r.clockInAt!, status: r.status });
    if (r.clockOutAt) events.push({ fullName: r.staff.fullName, action: 'CLOCK_OUT', at: r.clockOutAt, status: r.status });
  }
  return events
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, limit)
    .map((e) => ({ fullName: e.fullName, action: e.action, time: localTime(e.at, settings.timezone).time, status: e.status }));
}
