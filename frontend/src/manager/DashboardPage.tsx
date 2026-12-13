import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { manager, type DayRow, type DayStatus, type User } from '../api';
import { StatusPill } from '../components/StatusPill';
import { longDate, to12h } from '../format';
import { AttendanceChart } from './AttendanceChart';
import { CorrectionDialog } from './CorrectionDialog';
import { Btn, Card, PageTitle, useLoad } from './ui';

const STATUS_FILTERS: { value: '' | DayStatus; label: string }[] = [
  { value: '', label: 'All statuses' },
  { value: 'PRESENT', label: 'Present' },
  { value: 'LATE', label: 'Late' },
  { value: 'CLOCKED_OUT', label: 'Clocked out' },
  { value: 'NOT_RECORDED', label: 'Not recorded' },
  { value: 'ABSENT', label: 'Absent' },
  { value: 'ON_LEAVE', label: 'On leave' },
  { value: 'HOLIDAY', label: 'Holiday' },
];

export function DashboardPage({ user }: { user: User }) {
  const isAdmin = user.role === 'ADMIN';
  const [date, setDate] = useState<string | undefined>(undefined);
  const [unitId, setUnitId] = useState<string>('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | DayStatus>('');

  const [correcting, setCorrecting] = useState<DayRow | null>(null);
  const { data, error, loading, reload } = useLoad(() => manager.dashboard(date, unitId || null), [date, unitId]);
  const units = useLoad(() => (isAdmin ? manager.units() : Promise.resolve({ units: [] })), [isAdmin]);

  const rows = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.rows.filter(
      (r) =>
        (!statusFilter || r.status === statusFilter || (statusFilter !== 'CLOCKED_OUT' && r.arrival === statusFilter && r.status === 'CLOCKED_OUT')) &&
        (!q || r.fullName.toLowerCase().includes(q) || r.staffNumber.toLowerCase().includes(q))
    );
  }, [data, search, statusFilter]);

  if (!data) {
    return <p className="py-20 text-center text-stone-600">{error || 'Loading…'}</p>;
  }

  const c = data.counts;
  const isToday = data.date === data.today;
  const scope = data.unitName ?? 'All departments';
  const dayOver = data.date < data.today;

  return (
    <>
      <PageTitle
        title={isToday ? "Today's attendance" : 'Attendance'}
        subtitle={
          <>
            {longDate(data.date)} · {scope} · Late from {to12h(data.settings.lateThreshold)}
          </>
        }
        actions={
          isAdmin && (
            <Link to="/admin/staff?add=1">
              <Btn variant="primary" tabIndex={-1}>
                + Add staff
              </Btn>
            </Link>
          )
        }
      />

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="dash-date" className="text-xs font-semibold text-stone-600 uppercase">
            Day
          </label>
          <input
            id="dash-date"
            type="date"
            value={data.date}
            max={data.today}
            onChange={(e) => e.target.value && setDate(e.target.value)}
            className="h-10 rounded-[9px] border border-stone-300 bg-white px-3 text-sm"
          />
        </div>
        {!isToday && (
          <Btn small onClick={() => setDate(data.today)}>
            Back to today
          </Btn>
        )}
        {isAdmin && (
          <div className="flex flex-col gap-1">
            <label htmlFor="dash-unit" className="text-xs font-semibold text-stone-600 uppercase">
              Department
            </label>
            <select
              id="dash-unit"
              value={unitId}
              onChange={(e) => setUnitId(e.target.value)}
              className="h-10 rounded-[9px] border border-stone-300 bg-white px-2.5 text-sm"
            >
              <option value="">All departments</option>
              {units.data?.units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>
        )}
        {loading && <span className="pb-2 text-sm text-stone-500">Updating…</span>}
      </div>

      {data.holidayName && (
        <p className="rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-900">
          <strong>Public holiday:</strong> {data.holidayName}. Nobody is marked absent today.
        </p>
      )}
      {!data.holidayName && !data.workingDay && (
        <p className="rounded-xl border border-stone-200 bg-white px-4 py-3 text-sm text-stone-700">This is not a working day, so nobody is marked absent.</p>
      )}

      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 xl:grid-cols-6">
        <Stat label="Total staff" value={c.total} />
        <Stat label="Present" value={c.present} dot="bg-green-600" tone="text-green-800" />
        <Stat label="Late" value={c.late} dot="bg-orange-600" tone="text-orange-800" />
        {dayOver || c.absent > 0 ? (
          <Stat label="Absent" value={c.absent} dot="bg-red-600" tone="text-red-800" />
        ) : (
          <Stat label="Not recorded" value={c.notRecorded} dot="bg-gray-500" tone="text-gray-700" />
        )}
        <Stat label="On leave" value={c.onLeave} dot="bg-violet-600" tone="text-violet-800" />
        <Stat label="Clocked out" value={c.clockedOut} dot="bg-blue-600" tone="text-blue-800" />
      </div>

      <div className="flex flex-wrap gap-4">
        <Card className="flex min-w-0 flex-[2_1_420px] flex-col gap-4 px-[22px] py-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Attendance – last {data.trend.length} working days</h2>
            <span className="text-[13px] text-stone-600">% of staff who clocked in</span>
          </div>
          <AttendanceChart trend={data.trend} selected={data.date} today={data.today} />
        </Card>

        <Card className="flex min-w-0 flex-[1_1_260px] flex-col gap-3.5 px-[22px] py-5">
          <h2 className="text-base font-semibold">{isToday ? 'Recent activity' : 'Activity that day'}</h2>
          {data.activity.length === 0 ? (
            <p className="text-sm text-stone-600">Nobody has clocked in{isToday ? ' yet today' : ' that day'}.</p>
          ) : (
            <ul className="flex flex-col gap-3 text-sm">
              {data.activity.map((a, i) => (
                <li key={i} className="flex justify-between gap-2">
                  <span>
                    <strong>{a.fullName}</strong> {a.action === 'CLOCK_IN' ? 'clocked in' : 'clocked out'}
                    {a.action === 'CLOCK_IN' && a.status === 'LATE' && <span className="text-orange-800"> · late</span>}
                  </span>
                  <span className="tabular text-stone-600">{a.time}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-auto rounded-[10px] bg-amber-100 px-3.5 py-3 text-[13px] text-amber-900">
            Morning report sends at <strong>{to12h(data.settings.morningReportTime)}</strong> · Closing at{' '}
            <strong>{to12h(data.settings.closingReportTime)}</strong>
          </p>
        </Card>
      </div>

      <Card className="flex flex-col">
        <div className="flex flex-wrap items-center gap-2.5 border-b border-stone-200 px-[18px] py-4">
          <h2 className="mr-auto text-base font-semibold">Staff attendance</h2>
          <label htmlFor="dash-q" className="sr-only">
            Search staff
          </label>
          <input
            id="dash-q"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or Staff ID"
            className="h-10 w-60 max-w-full rounded-[9px] border border-stone-300 px-3 text-sm"
          />
          <label htmlFor="dash-status" className="sr-only">
            Status
          </label>
          <select
            id="dash-status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as '' | DayStatus)}
            className="h-10 rounded-[9px] border border-stone-300 bg-white px-2.5 text-sm"
          >
            {STATUS_FILTERS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
        </div>
        <AttendanceTable
          rows={rows}
          showUnit={!data.unitName}
          empty={data.rows.length === 0 ? 'No staff in this department yet.' : 'Nobody matches your search.'}
          onCorrect={isAdmin ? setCorrecting : undefined}
        />
      </Card>
      {correcting && (
        <CorrectionDialog
          row={correcting}
          date={data.date}
          onClose={() => setCorrecting(null)}
          onSaved={() => {
            setCorrecting(null);
            reload();
          }}
        />
      )}
    </>
  );
}

function Stat({ label, value, dot, tone = 'text-stone-600' }: { label: string; value: number; dot?: string; tone?: string }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-[14px] border border-stone-200 bg-white px-[18px] py-4">
      <span className={`flex items-center gap-1.5 text-[13px] font-semibold ${tone}`}>
        {dot && <span className={`size-2 rounded-full ${dot}`} aria-hidden="true" />}
        {label}
      </span>
      <span className="tabular text-[30px] font-bold">{value}</span>
    </div>
  );
}

const th = 'px-4 py-3 text-left text-xs font-semibold tracking-wide text-stone-600 uppercase bg-stone-50';
const td = 'px-4 py-3 text-left text-sm border-t border-stone-100';

function AttendanceTable({ rows, showUnit, empty, onCorrect }: { rows: DayRow[]; showUnit: boolean; empty: string; onCorrect?: (r: DayRow) => void }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] border-separate border-spacing-0">
        <thead>
          <tr>
            <th scope="col" className={th}>
              Staff
            </th>
            <th scope="col" className={th}>
              Staff ID
            </th>
            {showUnit && (
              <th scope="col" className={th}>
                Department
              </th>
            )}
            <th scope="col" className={th}>
              Clock in
            </th>
            <th scope="col" className={th}>
              Clock out
            </th>
            <th scope="col" className={th}>
              Duration
            </th>
            <th scope="col" className={th}>
              Status
            </th>
            {onCorrect && (
              <th scope="col" className={th}>
                <span className="sr-only">Actions</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={8} className={`${td} py-10 text-center text-stone-600`}>
                {empty}
              </td>
            </tr>
          )}
          {rows.map((r) => (
            <tr key={r.staffId}>
              <th scope="row" className={`${td} font-semibold`}>
                {r.fullName}
                {r.role === 'UNIT_HEAD' && <span className="ml-2 text-xs font-medium text-stone-500">Unit head</span>}
              </th>
              <td className={td}>{r.staffNumber}</td>
              {showUnit && <td className={td}>{r.unitName ?? '—'}</td>}
              <td className={`${td} tabular`}>{r.clockIn ?? '—'}</td>
              <td className={`${td} tabular`}>{r.clockOut ?? '—'}</td>
              <td className={`${td} tabular`}>{r.workedLabel ?? '—'}</td>
              <td className={td}>
                <span className="flex flex-wrap gap-1.5">
                  {r.status === 'CLOCKED_OUT' && r.arrival && <StatusPill kind={r.arrival} />}
                  <StatusPill kind={r.status} />
                </span>
                {r.correction !== null && (
                  <span className="mt-1 block text-xs text-stone-600" title={r.correction}>
                    Corrected by admin{r.correction ? `: ${r.correction}` : ''}
                  </span>
                )}
              </td>
              {onCorrect && (
                <td className={`${td} py-2`}>
                  {r.status !== 'HOLIDAY' && (
                    <Btn small onClick={() => onCorrect(r)} aria-label={`Correct ${r.fullName}'s attendance`}>
                      Correct
                    </Btn>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
