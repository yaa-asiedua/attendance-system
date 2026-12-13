// Attendance over a period (a week, a month, ...), for the Reports page and the Excel/PDF downloads.
// Uses the same rules as the dashboard (see attendance/day.ts) for every person on every day.
import { prisma } from '../db/prisma.js';
import { getSettings } from '../settings.js';
import { dbDate, durationLabel, hhmmToMinutes, localTime } from '../time.js';
import { addDays, attendeeWhere, weekdayOf, type DayStatus } from '../attendance/day.js';
import { HttpError } from '../http/errors.js';

/** Longest period one report may cover. */
export const MAX_REPORT_DAYS = 366;

export interface ReportDay {
  date: string;
  weekday: string;
  /** A day people are expected at work: a working weekday that isn't a public holiday. */
  working: boolean;
  holidayName: string | null;
  /** Finished (in the past, or today after the closing report), so a missing clock-in counts as Absent. */
  over: boolean;
}

export interface PersonDay {
  status: DayStatus;
  arrival: 'PRESENT' | 'LATE' | null;
  clockIn: string | null;
  clockOut: string | null;
  workedMinutes: number | null;
  /** Corrected by the admin: the reason. */
  correction?: string | null;
}

export interface PersonSummary {
  /** Working days in the period so far (not counting holidays and weekends). */
  workingDays: number;
  present: number;
  late: number;
  absent: number;
  onLeave: number;
  /** Working days still in progress (today, before the closing report). */
  notRecorded: number;
  /** Days clocked in on a weekend or holiday. */
  extraDays: number;
  /** present + late on working days, divided by working days they were expected (leave and unfinished days left out). */
  attendanceRate: number | null;
  totalMinutes: number;
  totalLabel: string;
  averageArrival: string | null;
}

export interface ReportPerson {
  staffId: string;
  staffNumber: string;
  fullName: string;
  role: 'STAFF' | 'UNIT_HEAD' | 'ADMIN';
  unitName: string | null;
  days: Record<string, PersonDay>;
  summary: PersonSummary;
}

export interface Report {
  from: string;
  to: string;
  unitId: string | null;
  unitName: string | null;
  bankName: string;
  timezone: string;
  lateThreshold: string;
  generatedAt: string;
  days: ReportDay[];
  people: ReportPerson[];
  totals: { people: number; workingDays: number; present: number; late: number; absent: number; onLeave: number; attendanceRate: number | null; totalMinutes: number };
}

const ymdOf = (d: Date) => d.toISOString().slice(0, 10);
const rate = (attended: number, expected: number) => (expected > 0 ? Math.round((attended / expected) * 1000) / 10 : null);

export async function buildReport(from: string, to: string, unitId: string | null, now = new Date()): Promise<Report> {
  if (from > to) throw new HttpError(400, 'The start date must be on or before the end date.', 'INVALID_INPUT');
  const span = (dbDate(to).getTime() - dbDate(from).getTime()) / 86_400_000 + 1;
  if (span > MAX_REPORT_DAYS) throw new HttpError(400, 'A report can cover at most one year. Choose a shorter period.', 'INVALID_INPUT');

  const settings = await getSettings();
  const tz = settings.timezone;
  const local = localTime(now, tz);
  const closing = hhmmToMinutes(settings.closingReportTime);
  const workDays = settings.reportDays.split(',');

  const [staff, unit, holidays] = await Promise.all([
    prisma.staff.findMany({
      where: attendeeWhere(unitId),
      include: { unit: true },
      orderBy: [{ unit: { name: 'asc' } }, { fullName: 'asc' }],
    }),
    unitId ? prisma.unit.findUnique({ where: { id: unitId } }) : null,
    prisma.holiday.findMany({ where: { date: { gte: dbDate(from), lte: dbDate(to) } } }),
  ]);
  const ids = staff.map((s) => s.id);
  const [records, leaves] = await Promise.all([
    prisma.attendanceRecord.findMany({ where: { staffId: { in: ids }, workDate: { gte: dbDate(from), lte: dbDate(to) } } }),
    prisma.leave.findMany({ where: { staffId: { in: ids }, startDate: { lte: dbDate(to) }, endDate: { gte: dbDate(from) } } }),
  ]);

  const holidayOn = new Map(holidays.map((h) => [ymdOf(h.date), h.name]));
  const days: ReportDay[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const holidayName = holidayOn.get(d) ?? null;
    days.push({
      date: d,
      weekday: weekdayOf(d),
      working: !holidayName && workDays.includes(weekdayOf(d)),
      holidayName,
      over: d < local.date || (d === local.date && local.minutes >= closing),
    });
  }

  const recordOf = new Map(records.map((r) => [`${r.staffId}|${ymdOf(r.workDate)}`, r]));
  const leaveOf = new Map<string, { start: string; end: string }[]>();
  for (const l of leaves) {
    const list = leaveOf.get(l.staffId) ?? [];
    list.push({ start: ymdOf(l.startDate), end: ymdOf(l.endDate) });
    leaveOf.set(l.staffId, list);
  }

  const people: ReportPerson[] = staff.map((s) => {
    const sum = { workingDays: 0, present: 0, late: 0, absent: 0, onLeave: 0, notRecorded: 0, extraDays: 0, totalMinutes: 0 };
    let arrivalTotal = 0;
    let arrivals = 0;
    const personDays: Record<string, PersonDay> = {};
    const myLeave = leaveOf.get(s.id) ?? [];

    for (const day of days) {
      if (day.date > local.date) {
        // The future: nothing to report yet (leave already booked still shows).
        const leave = myLeave.some((l) => l.start <= day.date && day.date <= l.end);
        personDays[day.date] = { status: day.holidayName ? 'HOLIDAY' : leave ? 'ON_LEAVE' : 'NOT_RECORDED', arrival: null, clockIn: null, clockOut: null, workedMinutes: null };
        continue;
      }
      const r = recordOf.get(`${s.id}|${day.date}`);
      let status: DayStatus;
      let arrival: PersonDay['arrival'] = null;
      if (r?.clockInAt) {
        arrival = r.status === 'LATE' ? 'LATE' : 'PRESENT';
        status = r.clockOutAt ? 'CLOCKED_OUT' : arrival;
      } else if (day.holidayName) status = 'HOLIDAY';
      else if (myLeave.some((l) => l.start <= day.date && day.date <= l.end)) status = 'ON_LEAVE';
      else if (day.working && day.over) status = 'ABSENT';
      else status = 'NOT_RECORDED';

      const clockIn = r?.clockInAt ? localTime(r.clockInAt, tz) : null;
      personDays[day.date] = {
        status,
        arrival,
        clockIn: clockIn?.time ?? null,
        clockOut: r?.clockOutAt ? localTime(r.clockOutAt, tz).time : null,
        workedMinutes: r?.workedMinutes ?? null,
        correction: r?.correctedAt ? (r.correctionNote ?? '') : null,
      };

      if (r?.workedMinutes) sum.totalMinutes += r.workedMinutes;
      if (clockIn) {
        arrivalTotal += clockIn.minutes;
        arrivals++;
      }
      if (!day.working) {
        if (arrival) sum.extraDays++;
        continue;
      }
      sum.workingDays++;
      if (arrival === 'PRESENT') sum.present++;
      else if (arrival === 'LATE') sum.late++;
      else if (status === 'ON_LEAVE') sum.onLeave++;
      else if (status === 'ABSENT') sum.absent++;
      else sum.notRecorded++;
    }

    const avg = arrivals ? Math.round(arrivalTotal / arrivals) : null;
    return {
      staffId: s.id,
      staffNumber: s.staffNumber,
      fullName: s.fullName,
      role: s.role,
      unitName: s.unit?.name ?? null,
      days: personDays,
      summary: {
        ...sum,
        attendanceRate: rate(sum.present + sum.late, sum.present + sum.late + sum.absent),
        totalLabel: durationLabel(sum.totalMinutes),
        averageArrival: avg == null ? null : `${String(Math.floor(avg / 60)).padStart(2, '0')}:${String(avg % 60).padStart(2, '0')}`,
      },
    };
  });

  const add = (k: 'present' | 'late' | 'absent' | 'onLeave' | 'totalMinutes') => people.reduce((n, p) => n + p.summary[k], 0);
  const present = add('present');
  const late = add('late');
  const absent = add('absent');
  return {
    from,
    to,
    unitId,
    unitName: unit?.name ?? null,
    bankName: settings.bankName,
    timezone: tz,
    lateThreshold: settings.lateThreshold,
    generatedAt: `${local.date} ${local.time}`,
    days,
    people,
    totals: {
      people: people.length,
      workingDays: days.filter((d) => d.working && d.date <= local.date).length,
      present,
      late,
      absent,
      onLeave: add('onLeave'),
      attendanceRate: rate(present + late, present + late + absent),
      totalMinutes: add('totalMinutes'),
    },
  };
}
