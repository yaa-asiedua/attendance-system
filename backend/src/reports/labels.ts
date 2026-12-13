// Words and colours shared by the Excel and PDF files, matching the screens.
import type { DayStatus } from '../attendance/day.js';
import type { PersonDay, Report } from './range.js';

export const STATUS_LABEL: Record<DayStatus, string> = {
  PRESENT: 'Present',
  LATE: 'Late',
  CLOCKED_OUT: 'Clocked out',
  NOT_RECORDED: 'Not recorded',
  ABSENT: 'Absent',
  ON_LEAVE: 'On leave',
  HOLIDAY: 'Holiday',
};

/** Text colour and soft background for each status (hex without '#'). */
export const STATUS_COLOUR: Record<DayStatus, { text: string; fill: string }> = {
  PRESENT: { text: '166534', fill: 'DCFCE7' },
  LATE: { text: '9A3412', fill: 'FFEDD5' },
  CLOCKED_OUT: { text: '1E40AF', fill: 'DBEAFE' },
  NOT_RECORDED: { text: '374151', fill: 'F3F4F6' },
  ABSENT: { text: '991B1B', fill: 'FEE2E2' },
  ON_LEAVE: { text: '5B21B6', fill: 'EDE9FE' },
  HOLIDAY: { text: '5B21B6', fill: 'EDE9FE' },
};

/** What to show for a day: someone who has gone home still shows whether they arrived on time. */
export function dayLabel(d: PersonDay): string {
  if (d.status === 'CLOCKED_OUT' && d.arrival) return `${STATUS_LABEL[d.arrival]}, clocked out`;
  return STATUS_LABEL[d.status];
}
/** The colour follows arrival (on time / late) once clocked in. */
export const dayColourKey = (d: PersonDay): DayStatus => d.arrival ?? d.status;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS: Record<string, string> = { MON: 'Mon', TUE: 'Tue', WED: 'Wed', THU: 'Thu', FRI: 'Fri', SAT: 'Sat', SUN: 'Sun' };
/** "2026-12-14" -> "14 Dec 2026" */
export const niceDate = (ymd: string) => `${Number(ymd.slice(8, 10))} ${MONTHS[Number(ymd.slice(5, 7)) - 1]} ${ymd.slice(0, 4)}`;
export const niceDay = (ymd: string, weekday: string) => `${DAYS[weekday] ?? weekday} ${niceDate(ymd)}`;
/** "13:05" -> "1:05 PM" */
export function time12(hhmm: string | null): string {
  if (!hhmm) return '';
  const h = Number(hhmm.slice(0, 2));
  return `${h % 12 || 12}:${hhmm.slice(3)} ${h < 12 ? 'AM' : 'PM'}`;
}
export const hours = (minutes: number | null) => (minutes == null ? '' : Math.round((minutes / 60) * 100) / 100);

export function periodLabel(r: Report) {
  return r.from === r.to ? niceDate(r.from) : `${niceDate(r.from)} to ${niceDate(r.to)}`;
}
export function reportTitle(r: Report) {
  return r.from === r.to ? 'Daily attendance report' : 'Attendance report';
}
/** A safe file name, e.g. "attendance-operations-2026-12-01-to-2026-12-31". */
export function fileBase(r: Report) {
  const unit = (r.unitName ?? 'all-departments').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'unit';
  return r.from === r.to ? `attendance-${unit}-${r.from}` : `attendance-${unit}-${r.from}-to-${r.to}`;
}
