// The clock-in / clock-out rules. `now` is a parameter so the rules can be tested at any time of day.
import { Prisma, type AttendanceRecord, type AttendanceStatus } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { getSettings } from '../settings.js';
import { HttpError } from '../http/errors.js';
import { dbDate, durationLabel, hhmmToMinutes, localTime } from '../time.js';

/**
 * What the person can do next. The system decides; the screen just shows the matching button.
 * CLOCK_OUT_CLOSED = clocked in but missed the clock-out cut-off (11:59 PM by default).
 */
export type NextAction = 'CLOCK_IN' | 'CLOCK_OUT' | 'DONE' | 'CLOCK_OUT_CLOSED';
export type ClockAction = 'CLOCK_IN' | 'CLOCK_OUT';

export interface ClockState {
  date: string;
  now: string;
  /** The bank's time zone, so the screen's live clock shows bank time whatever the phone is set to. */
  timezone: string;
  nextAction: NextAction;
  /** Minutes since clocking in (while clocked in), so the screen can ask "Are you sure?" on a very early clock-out. */
  minutesSinceClockIn: number | null;
  /** The clock-out cut-off ("23:59"), for the "clock-out closed" message. */
  clockOutCutoff: string;
  clockIn: string | null;
  clockOut: string | null;
  status: AttendanceStatus | null;
  workedMinutes: number | null;
  workedLabel: string | null;
  /** Something to point out, e.g. "Today is a public holiday". Doesn't stop anyone clocking in. */
  notice: string | null;
}

async function loadDay(staffId: string, now: Date) {
  const settings = await getSettings();
  const local = localTime(now, settings.timezone);
  const workDate = dbDate(local.date);
  const [record, holiday, leave] = await Promise.all([
    prisma.attendanceRecord.findUnique({ where: { staffId_workDate: { staffId, workDate } } }),
    prisma.holiday.findUnique({ where: { date: workDate } }),
    prisma.leave.findFirst({ where: { staffId, startDate: { lte: workDate }, endDate: { gte: workDate } } }),
  ]);
  return { now, settings, local, workDate, record, holiday, leave };
}

function nextActionFor(record: AttendanceRecord | null, nowMinutes: number, cutoff: string): NextAction {
  if (!record?.clockInAt) return 'CLOCK_IN';
  if (record.clockOutAt) return 'DONE';
  return nowMinutes > hhmmToMinutes(cutoff) ? 'CLOCK_OUT_CLOSED' : 'CLOCK_OUT';
}

export async function getClockState(staffId: string, now = new Date()): Promise<ClockState> {
  return stateFor(await loadDay(staffId, now));
}

function stateFor({ now, settings, local, record, holiday, leave }: Awaited<ReturnType<typeof loadDay>>): ClockState {
  const tz = settings.timezone;
  const nextAction = nextActionFor(record, local.minutes, settings.clockOutCutoff);
  const notice = holiday
    ? `Today is a public holiday (${holiday.name}).`
    : leave
      ? 'You are on approved leave today.'
      : !settings.reportDays.split(',').includes(local.weekday)
        ? 'Today is not a working day.'
        : null;
  return {
    date: local.date,
    now: local.time,
    timezone: tz,
    nextAction,
    minutesSinceClockIn:
      nextAction === 'CLOCK_OUT' && record?.clockInAt
        ? Math.max(0, Math.floor((now.getTime() - record.clockInAt.getTime()) / 60_000))
        : null,
    clockOutCutoff: settings.clockOutCutoff,
    clockIn: record?.clockInAt ? localTime(record.clockInAt, tz).time : null,
    clockOut: record?.clockOutAt ? localTime(record.clockOutAt, tz).time : null,
    status: record?.clockInAt ? record.status : null,
    workedMinutes: record?.workedMinutes ?? null,
    workedLabel: record?.workedMinutes != null ? durationLabel(record.workedMinutes) : null,
    notice,
  };
}

/** Friendly explanation when the button the person pressed no longer matches what they can do. */
function mismatchMessage(expected: ClockAction, state: ClockState, cutoff: string): string {
  if (state.nextAction === 'CLOCK_OUT_CLOSED') return `Clock-out closed at ${cutoff}. Please speak to your unit head.`;
  if (state.nextAction === 'DONE') return `You have already clocked in (${state.clockIn}) and out (${state.clockOut}) today.`;
  if (expected === 'CLOCK_IN') return `You already clocked in today at ${state.clockIn}.`;
  return "You haven't clocked in today yet.";
}

export interface ClockResult {
  action: 'CLOCKED_IN' | 'CLOCKED_OUT';
  date: string;
  /** The time just recorded. */
  time: string;
  clockIn: string;
  status: AttendanceStatus;
  workedMinutes: number | null;
  workedLabel: string | null;
  message: string;
}

const STATUS_WORD: Partial<Record<AttendanceStatus, string>> = { PRESENT: 'Present', LATE: 'Late' };

/**
 * Clock in or out. `expected` is the button the person saw; if it no longer matches
 * (e.g. a double tap, or a second phone), nothing changes and they get an explanation.
 */
export async function clock(staffId: string, expected: ClockAction, now = new Date()): Promise<ClockResult> {
  const day = await loadDay(staffId, now);
  const { settings, local, workDate, record } = day;
  const state = stateFor(day);
  if (state.nextAction !== expected) {
    throw new HttpError(409, mismatchMessage(expected, state, settings.clockOutCutoff), 'CLOCK_CONFLICT');
  }

  if (expected === 'CLOCK_IN') {
    const status: AttendanceStatus = local.minutes >= hhmmToMinutes(settings.lateThreshold) ? 'LATE' : 'PRESENT';
    if (record) {
      // A day already marked (e.g. Absent by the closing report, or On Leave): they turned up after all.
      const { count } = await prisma.attendanceRecord.updateMany({
        where: { id: record.id, clockInAt: null },
        data: { clockInAt: now, status, clockOutAt: null, workedMinutes: null },
      });
      if (count === 0) throw new HttpError(409, 'You already clocked in today.', 'CLOCK_CONFLICT');
    } else {
      try {
        await prisma.attendanceRecord.create({ data: { staffId, workDate, clockInAt: now, status } });
      } catch (e) {
        // Two taps at the same moment: the database only allows one record per person per day.
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
          throw new HttpError(409, 'You already clocked in today.', 'CLOCK_CONFLICT');
        }
        throw e;
      }
    }
    return {
      action: 'CLOCKED_IN',
      date: local.date,
      time: local.time,
      clockIn: local.time,
      status,
      workedMinutes: null,
      workedLabel: null,
      message: `Clocked in at ${local.time}: ${STATUS_WORD[status]}.`,
    };
  }

  // CLOCK_OUT
  const clockInAt = record!.clockInAt!;
  const workedMinutes = Math.max(0, Math.floor((now.getTime() - clockInAt.getTime()) / 60_000));
  const { count } = await prisma.attendanceRecord.updateMany({
    where: { id: record!.id, clockOutAt: null },
    data: { clockOutAt: now, workedMinutes },
  });
  if (count === 0) throw new HttpError(409, 'You already clocked out today.', 'CLOCK_CONFLICT');
  return {
    action: 'CLOCKED_OUT',
    date: local.date,
    time: local.time,
    clockIn: localTime(clockInAt, settings.timezone).time,
    status: record!.status,
    workedMinutes,
    workedLabel: durationLabel(workedMinutes),
    message: `Clocked out at ${local.time}. You worked ${durationLabel(workedMinutes)} today.`,
  };
}

export interface RecentDay {
  date: string;
  status: AttendanceStatus;
  clockIn: string | null;
  clockOut: string | null;
  workedLabel: string | null;
}

/** The person's own last few days before today, newest first (the "Recent days" list on the clock screen). */
export async function getRecentDays(staffId: string, limit = 5, now = new Date()): Promise<RecentDay[]> {
  const settings = await getSettings();
  const tz = settings.timezone;
  const today = dbDate(localTime(now, tz).date);
  const rows = await prisma.attendanceRecord.findMany({
    where: { staffId, workDate: { lt: today } },
    orderBy: { workDate: 'desc' },
    take: limit,
  });
  return rows.map((r) => ({
    date: r.workDate.toISOString().slice(0, 10),
    status: r.status,
    clockIn: r.clockInAt ? localTime(r.clockInAt, tz).time : null,
    clockOut: r.clockOutAt ? localTime(r.clockOutAt, tz).time : null,
    workedLabel: r.workedMinutes != null ? durationLabel(r.workedMinutes) : null,
  }));
}
