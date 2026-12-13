import { useCallback, useEffect, useRef, useState } from 'react';
import { LogIn, LogOut, CheckCircle2, Ban, LayoutDashboard } from 'lucide-react';
import { Link } from 'react-router';
import { api, ApiError, type ClockResult, type ClockState, type RecentDay } from '../api';
import { Avatar, ErrorBox, NoteBox, Screen } from '../components/ui';
import { StatusPill, statusLabel } from '../components/StatusPill';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { bankNow, duration, longDate, shortDate, to12h } from '../format';

/** Clocking out this soon after clocking in asks "Are you sure?" first (a likely mistake). */
const EARLY_CLOCK_OUT_MINUTES = 10;

export function Clock({
  dashboardLink,
  onClocked,
  onSessionEnded,
  onLogout,
}: {
  /** Unit heads get a link to their unit's dashboard. */
  dashboardLink?: boolean;
  onClocked: (result: ClockResult) => void;
  onSessionEnded: (message: string) => void;
  onLogout: () => void;
}) {
  const [data, setData] = useState<ClockState | null>(null);
  const [loadedAt, setLoadedAt] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmEarly, setConfirmEarly] = useState(false);
  const [, setTick] = useState(0);
  const reloading = useRef(false);

  const handleError = useCallback(
    (err: unknown) => {
      if (err instanceof ApiError && err.status === 401) {
        onSessionEnded('For your security you were logged out. Please log in again.');
        return true;
      }
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
      return false;
    },
    [onSessionEnded]
  );

  const load = useCallback(async () => {
    if (reloading.current) return;
    reloading.current = true;
    try {
      const d = await api.clockState();
      setData(d);
      setLoadedAt(Date.now());
    } catch (err) {
      handleError(err);
    } finally {
      reloading.current = false;
    }
  }, [handleError]);

  useEffect(() => {
    load();
    const timer = setInterval(() => setTick((t) => t + 1), 1000);
    // Coming back to the page after a while: check again (the day or the pass may have changed).
    const onVisible = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  // Just went past midnight in the bank's time zone: it's a new day, so fetch the new state.
  const liveDate = data ? bankNow(data.timezone).date : null;
  useEffect(() => {
    if (data && liveDate && liveDate !== data.date) load();
  }, [liveDate, data, load]);

  if (!data) {
    return (
      <Screen>
        <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8">
          {error ? <ErrorBox>{error}</ErrorBox> : <p className="text-stone-600">Loading…</p>}
        </div>
      </Screen>
    );
  }

  const live = bankNow(data.timezone);

  const minutesIn = data.minutesSinceClockIn === null ? null : data.minutesSinceClockIn + Math.floor((Date.now() - loadedAt) / 60_000);

  async function doClock(expected: 'CLOCK_IN' | 'CLOCK_OUT') {
    setConfirmEarly(false);
    setBusy(true);
    setError('');
    try {
      onClocked(await api.clock(expected));
    } catch (err) {
      if (!handleError(err)) {
        setBusy(false);
        load(); // show what the server says is true now
      }
    }
  }

  function pressClockOut() {
    if (minutesIn !== null && minutesIn < EARLY_CLOCK_OUT_MINUTES) setConfirmEarly(true);
    else doClock('CLOCK_OUT');
  }

  const p = data.person;
  const status = data.status;
  let pill = <StatusPill kind="NOT_RECORDED" label="Not recorded yet today" dot size="md" />;
  if (status && data.nextAction === 'DONE') pill = <StatusPill kind="CLOCKED_OUT" label={`Clocked out · ${statusLabel(status)}`} dot size="md" />;
  else if (status) pill = <StatusPill kind={status} label={`Clocked in · ${statusLabel(status)}`} dot size="md" />;

  return (
    <Screen>
      <header className="flex flex-col gap-5 bg-stone-800 px-5 pt-5 pb-6">
        <div className="flex items-center justify-between">
          {dashboardLink ? (
            <Link to="/admin" className="flex min-h-11 items-center gap-1.5 text-sm font-semibold text-amber-300 underline-offset-4 hover:underline">
              <LayoutDashboard className="size-[18px]" aria-hidden="true" />
              My unit's dashboard
            </Link>
          ) : (
            <span className="text-sm font-semibold text-amber-300">Unit Attendance</span>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="flex min-h-11 items-center gap-1.5 px-3 text-sm font-medium text-stone-200 hover:text-white"
          >
            <LogOut className="size-[18px]" aria-hidden="true" />
            Log out
          </button>
        </div>
        <div className="flex items-center gap-3.5">
          <Avatar initials={p.initials} />
          <div className="flex min-w-0 flex-col gap-0.5">
            <h1 className="truncate text-xl font-bold text-stone-50">{p.fullName}</h1>
            <span className="text-sm text-stone-300">
              {p.staffNumber}
              {p.unitName ? ` · ${p.unitName}` : ''}
            </span>
          </div>
        </div>
      </header>

      <main className="flex flex-1 flex-col gap-[18px] px-5 py-6">
        <section className="flex flex-col items-center gap-1.5 rounded-2xl border border-stone-200 bg-white px-5 py-[22px]" aria-label="Today">
          <span className="text-sm text-stone-600">{longDate(data.date)}</span>
          <span className="tabular text-[44px] font-bold tracking-tight">{live.time}</span>
          <span className="mt-1">{pill}</span>
        </section>

        {data.notice && <NoteBox>{data.notice}</NoteBox>}
        <ErrorBox>{error}</ErrorBox>

        {data.nextAction === 'CLOCK_IN' && (
          <button
            type="button"
            disabled={busy}
            onClick={() => doClock('CLOCK_IN')}
            className="flex h-[76px] items-center justify-center gap-3 rounded-2xl bg-amber-500 text-[21px] font-bold text-stone-900 transition hover:bg-amber-400 active:bg-amber-600 disabled:opacity-60"
          >
            <LogIn className="size-[26px]" strokeWidth={2.2} aria-hidden="true" />
            {busy ? 'Recording…' : 'Clock In'}
          </button>
        )}

        {data.nextAction === 'CLOCK_OUT' && (
          <button
            type="button"
            disabled={busy}
            onClick={pressClockOut}
            className="flex h-[76px] items-center justify-center gap-3 rounded-2xl bg-stone-800 text-[21px] font-bold text-stone-50 transition hover:bg-stone-700 disabled:opacity-60"
          >
            <LogOut className="size-[26px] text-amber-300" strokeWidth={2.2} aria-hidden="true" />
            {busy ? 'Recording…' : 'Clock Out'}
          </button>
        )}

        {data.nextAction === 'DONE' && (
          <div className="flex items-center gap-3 rounded-2xl border border-blue-200 bg-blue-50 px-5 py-5">
            <CheckCircle2 className="size-7 shrink-0 text-blue-700" aria-hidden="true" />
            <p className="text-[15px] leading-relaxed text-blue-900">
              <strong>You're done for today.</strong>
              {data.workedLabel ? ` You worked ${data.workedLabel}.` : ''} See you next time.
            </p>
          </div>
        )}

        {data.nextAction === 'CLOCK_OUT_CLOSED' && (
          <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 px-5 py-5">
            <Ban className="mt-0.5 size-6 shrink-0 text-red-700" aria-hidden="true" />
            <p className="text-[15px] leading-relaxed text-red-900">
              <strong>Clock-out closed at {to12h(data.clockOutCutoff)}.</strong> Please speak to your unit head.
            </p>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Tile label="Clock in" value={data.clockIn ? to12h(data.clockIn) : null} />
          {data.nextAction === 'CLOCK_OUT' && minutesIn !== null ? (
            <Tile label="Time at work" value={duration(minutesIn)} />
          ) : data.nextAction === 'DONE' ? (
            <Tile label="Clock out" value={to12h(data.clockOut)} />
          ) : (
            <Tile label="Clock out" value={null} />
          )}
        </div>

        {data.nextAction === 'CLOCK_OUT' && (
          <NoteBox>
            You can clock out only once a day. Tap <strong>Clock Out</strong> when you are leaving the office.
          </NoteBox>
        )}

        <RecentDays days={data.recent} />
      </main>

      {confirmEarly && (
        <ConfirmDialog
          title="Clock out already?"
          confirmLabel="Yes, clock out now"
          cancelLabel="No, go back"
          onConfirm={() => doClock('CLOCK_OUT')}
          onCancel={() => setConfirmEarly(false)}
        >
          You clocked in{' '}
          <strong>{!minutesIn ? 'just now' : minutesIn === 1 ? 'only 1 minute ago' : `only ${minutesIn} minutes ago`}</strong>. You can clock
          out only once a day, so do this only if you are leaving the office now.
        </ConfirmDialog>
      )}
    </Screen>
  );
}

function Tile({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-stone-200 bg-white px-4 py-3.5">
      <span className="text-xs font-semibold tracking-wide text-stone-600 uppercase">{label}</span>
      <span className={`tabular text-lg font-semibold ${value ? 'text-stone-900' : 'text-stone-500'}`}>{value ?? '—'}</span>
    </div>
  );
}

function recentDetail(d: RecentDay): string {
  if (d.status === 'ON_LEAVE') return 'Approved leave';
  if (d.status === 'HOLIDAY') return 'Public holiday';
  if (d.status === 'ABSENT' || !d.clockIn) return 'No clock-in';
  if (!d.clockOut) return `${d.clockIn} – no clock-out`;
  return `${d.clockIn} – ${d.clockOut}${d.workedLabel ? ` · ${d.workedLabel}` : ''}`;
}

function RecentDays({ days }: { days: RecentDay[] }) {
  return (
    <section className="flex flex-col gap-2.5" aria-labelledby="recent-title">
      <h2 id="recent-title" className="text-[15px] font-semibold">
        Recent days
      </h2>
      {days.length === 0 ? (
        <p className="rounded-xl border border-stone-200 bg-white px-4 py-3.5 text-sm text-stone-600">No earlier days recorded yet.</p>
      ) : (
        <ul className="flex flex-col rounded-xl border border-stone-200 bg-white">
          {days.map((d, i) => (
            <li key={d.date} className={`flex items-center justify-between gap-3 px-4 py-3 ${i < days.length - 1 ? 'border-b border-stone-100' : ''}`}>
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="text-sm font-semibold">{shortDate(d.date)}</span>
                <span className="tabular text-[13px] text-stone-600">{recentDetail(d)}</span>
              </div>
              <StatusPill kind={d.status} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
