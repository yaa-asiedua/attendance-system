// Showing dates and times the way the mockups do.

/** "08:42" -> "08:42 AM" */
export function to12h(hhmm: string | null): string {
  if (!hhmm) return '—';
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h < 12 ? 'AM' : 'PM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${suffix}`;
}

// Calendar dates ("2026-12-12") are formatted as UTC so they never shift a day.
const asDate = (ymd: string) => new Date(`${ymd}T00:00:00Z`);

/** "2026-12-12" -> "Saturday 12 December 2026" (some browsers add a comma after the weekday) */
export const longDate = (ymd: string) =>
  asDate(ymd).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

/** "2026-12-12" -> "Sat 12 Dec 2026" */
export const mediumDate = (ymd: string) =>
  asDate(ymd)
    .toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
    .replace(',', '');

/** "2026-12-11" -> "Fri 11 Dec" */
export const shortDate = (ymd: string) =>
  asDate(ymd).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');

/** The current time and date in the bank's time zone (not the phone's own setting). */
export function bankNow(timeZone: string) {
  const now = new Date();
  const time = now.toLocaleTimeString('en-US', { timeZone, hour: '2-digit', minute: '2-digit', hour12: true });
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  return { time, date: parts };
}

/** 492 -> "8h 12m" */
export function duration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h}h ${m}m` : `${m}m`;
}

/** First name, for a friendly "Thank you, Yaa". */
export const firstName = (fullName: string) => fullName.trim().split(/\s+/)[0] ?? fullName;
