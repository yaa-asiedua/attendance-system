// Time helpers. All attendance rules use the bank's local time (Settings.timezone), not the server's clock zone.

export interface LocalTime {
  /** Local calendar date, "YYYY-MM-DD". */
  date: string;
  /** Local time, "HH:MM" (24-hour). */
  time: string;
  /** Minutes since local midnight (0-1439). */
  minutes: number;
  /** "MON", "TUE", ... */
  weekday: string;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

export function localTime(d: Date, timeZone: string): LocalTime {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      weekday: 'short',
    });
    formatters.set(timeZone, f);
  }
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  const hh = Number(p.hour);
  const mm = Number(p.minute);
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    time: `${p.hour}:${p.minute}`,
    minutes: hh * 60 + mm,
    weekday: String(p.weekday).slice(0, 3).toUpperCase(),
  };
}

/** A "YYYY-MM-DD" calendar date as stored in date-only database columns. */
export const dbDate = (ymd: string) => new Date(`${ymd}T00:00:00Z`);

/** "HH:MM" -> minutes since midnight. */
export function hhmmToMinutes(s: string): number {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(s);
  if (!m) throw new Error(`Invalid time "${s}" (expected HH:MM)`);
  return Number(m[1]) * 60 + Number(m[2]);
}

/** 492 -> "8h 12m" */
export function durationLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h}h ${m}m` : `${m}m`;
}

/** The moment when the bank's clock shows `hhmm` on `ymd` (turns a local time into a real point in time). */
export function localToUtc(ymd: string, hhmm: string, timeZone: string): Date {
  const want = Date.parse(`${ymd}T${hhmm}:00Z`); // the wanted local time, written as if it were UTC
  let t = want;
  for (let i = 0; i < 3; i++) {
    const l = localTime(new Date(t), timeZone);
    const shown = Date.parse(`${l.date}T${l.time}:00Z`);
    if (shown === want) break;
    t += want - shown;
  }
  return new Date(t);
}
