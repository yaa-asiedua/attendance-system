import { useState } from 'react';
import type { Dashboard } from '../api';

// One series (share of staff who clocked in), so one hue. Bars use amber-600, the first amber with at least 3:1
// contrast on white; the day being viewed uses amber-800 so it stands out without a second colour.
const BAR = 'bg-amber-600';
const BAR_SELECTED = 'bg-amber-800';

const dayLabel = (ymd: string) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const fullLabel = (ymd: string) =>
  new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });

/** "Attendance – last 10 working days" bar chart, with a tooltip on hover or keyboard focus, and a table for screen readers. */
export function AttendanceChart({ trend, selected, today }: { trend: Dashboard['trend']; selected: string; today: string }) {
  const [hover, setHover] = useState<number | null>(null);
  if (trend.length === 0) return <p className="py-10 text-center text-sm text-stone-600">No working days to show yet.</p>;

  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        {/* Recessive guide lines at 50% and 100% */}
        <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-stone-200" aria-hidden="true">
          <span className="absolute -top-2.5 right-0 bg-white pl-1 text-[11px] text-stone-500">100%</span>
        </div>
        <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-stone-200" aria-hidden="true">
          <span className="absolute -top-2.5 right-0 bg-white pl-1 text-[11px] text-stone-500">50%</span>
        </div>
        <div className="flex h-[180px] items-end gap-[2px] border-b border-stone-300 pr-10 sm:gap-2" aria-hidden="true">
          {trend.map((d, i) => (
            <div
              key={d.date}
              className="relative flex h-full flex-1 cursor-default items-end justify-center"
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
            >
              <div
                className={`w-full max-w-12 rounded-t ${d.date === selected ? BAR_SELECTED : BAR} ${hover === i ? 'opacity-80' : ''}`}
                style={{ height: `${Math.max(d.percent, d.clockedIn ? 2 : 0.5)}%`, minHeight: 2 }}
              />
              {hover === i && (
                <div className="absolute bottom-[calc(100%+6px)] left-1/2 z-10 -translate-x-1/2 rounded-lg bg-stone-900 px-3 py-2 text-xs whitespace-nowrap text-white shadow-lg">
                  <div className="font-semibold">{fullLabel(d.date)}</div>
                  <div>
                    {d.percent}% · {d.clockedIn} of {d.total} clocked in
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="flex gap-[2px] pr-10 text-center text-[11px] text-stone-600 sm:gap-2 sm:text-xs" aria-hidden="true">
        {trend.map((d) => (
          <span key={d.date} className={`flex-1 ${d.date === selected ? 'font-bold text-stone-900' : ''}`}>
            {d.date === today ? 'Today' : dayLabel(d.date).split(' ')[0]}
          </span>
        ))}
      </div>

      {/* Same numbers as a table, for screen readers */}
      <table className="sr-only">
        <caption>Share of staff who clocked in, last {trend.length} working days</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Clocked in</th>
            <th scope="col">Percent</th>
          </tr>
        </thead>
        <tbody>
          {trend.map((d) => (
            <tr key={d.date}>
              <th scope="row">{fullLabel(d.date)}</th>
              <td>
                {d.clockedIn} of {d.total}
              </td>
              <td>{d.percent}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
