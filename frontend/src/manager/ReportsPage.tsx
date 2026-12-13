import { useMemo, useState } from 'react';
import { Download, FileText } from 'lucide-react';
import { manager, type Report, type User } from '../api';
import { StatusPill } from '../components/StatusPill';
import { mediumDate, to12h } from '../format';
import { Btn, Card, FormError, Modal, PageTitle, useLoad } from './ui';

type Preset = 'thisWeek' | 'lastWeek' | 'thisMonth' | 'lastMonth' | 'custom';
const PRESETS: { key: Preset; label: string }[] = [
  { key: 'thisWeek', label: 'This week' },
  { key: 'lastWeek', label: 'Last week' },
  { key: 'thisMonth', label: 'This month' },
  { key: 'lastMonth', label: 'Last month' },
  { key: 'custom', label: 'Choose dates' },
];

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function rangeFor(p: Exclude<Preset, 'custom'>): [string, string] {
  const today = new Date();
  const monday = new Date(today);
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  switch (p) {
    case 'thisWeek':
      return [ymd(monday), ymd(today)];
    case 'lastWeek': {
      const start = new Date(monday);
      start.setDate(monday.getDate() - 7);
      const end = new Date(monday);
      end.setDate(monday.getDate() - 1);
      return [ymd(start), ymd(end)];
    }
    case 'thisMonth':
      return [ymd(new Date(today.getFullYear(), today.getMonth(), 1)), ymd(today)];
    case 'lastMonth':
      return [ymd(new Date(today.getFullYear(), today.getMonth() - 1, 1)), ymd(new Date(today.getFullYear(), today.getMonth(), 0))];
  }
}

export function ReportsPage({ user }: { user: User }) {
  const isAdmin = user.role === 'ADMIN';
  const [preset, setPreset] = useState<Preset>('thisMonth');
  const [[from, to], setRange] = useState<[string, string]>(rangeFor('thisMonth'));
  const [unitId, setUnitId] = useState('');
  const [person, setPerson] = useState<Report['people'][number] | null>(null);
  const [downloading, setDownloading] = useState<'' | 'excel' | 'pdf'>('');
  const [downloadError, setDownloadError] = useState('');

  const valid = from && to && from <= to;
  const report = useLoad(() => (valid ? manager.report(from, to, unitId || null) : Promise.resolve(null)), [from, to, unitId, valid]);
  const units = useLoad(() => (isAdmin ? manager.units() : Promise.resolve({ units: [] })), [isAdmin]);
  const r = report.data;

  function choose(p: Preset) {
    setPreset(p);
    if (p !== 'custom') setRange(rangeFor(p));
  }

  async function download(kind: 'excel' | 'pdf') {
    setDownloading(kind);
    setDownloadError('');
    try {
      const res = await fetch(manager.reportFileUrl(kind, from, to, unitId || null), { credentials: 'same-origin' });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(res.status === 401 ? 'Your login has run out. Please log in again.' : body.error || 'The file could not be made. Please try again.');
      }
      const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? `attendance.${kind === 'excel' ? 'xlsx' : 'pdf'}`;
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      setDownloadError(e instanceof Error ? e.message : 'The file could not be made. Please try again.');
    } finally {
      setDownloading('');
    }
  }

  const sorted = useMemo(() => r?.people ?? [], [r]);

  return (
    <>
      <PageTitle
        title="Reports"
        subtitle={isAdmin ? 'Attendance for any period, for everyone or one department.' : `Attendance for ${user.unitName ?? 'your unit'} over any period.`}
        actions={
          <>
            <Btn onClick={() => download('excel')} disabled={!r || !!downloading}>
              <Download className="size-4" aria-hidden="true" />
              {downloading === 'excel' ? 'Preparing…' : 'Excel'}
            </Btn>
            <Btn onClick={() => download('pdf')} disabled={!r || !!downloading}>
              <FileText className="size-4" aria-hidden="true" />
              {downloading === 'pdf' ? 'Preparing…' : 'PDF'}
            </Btn>
          </>
        }
      />

      <Card className="flex flex-col gap-4 px-5 py-4">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Period">
          {PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              aria-pressed={preset === p.key}
              onClick={() => choose(p.key)}
              className={`min-h-10 rounded-full border px-4 text-sm font-semibold ${
                preset === p.key ? 'border-amber-500 bg-amber-100 text-stone-900' : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <DateBox id="rep-from" label="From" value={from} max={to} onChange={(v) => (setPreset('custom'), setRange([v, to]))} />
          <DateBox id="rep-to" label="To" value={to} min={from} onChange={(v) => (setPreset('custom'), setRange([from, v]))} />
          {isAdmin && (
            <div className="flex flex-col gap-1">
              <label htmlFor="rep-unit" className="text-xs font-semibold text-stone-600 uppercase">
                Department
              </label>
              <select id="rep-unit" value={unitId} onChange={(e) => setUnitId(e.target.value)} className="h-10 rounded-[9px] border border-stone-300 bg-white px-2.5 text-sm">
                <option value="">All departments</option>
                {units.data?.units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          {report.loading && <span className="pb-2 text-sm text-stone-500">Updating…</span>}
        </div>
        {!valid && <FormError>The start date must be on or before the end date.</FormError>}
        <FormError>{report.error || downloadError}</FormError>
      </Card>

      {r && (
        <>
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 xl:grid-cols-6">
            <Stat label="Staff" value={r.totals.people} />
            <Stat label="Working days" value={r.totals.workingDays} />
            <Stat label="Days present" value={r.totals.present} dot="bg-green-600" tone="text-green-800" />
            <Stat label="Days late" value={r.totals.late} dot="bg-orange-600" tone="text-orange-800" />
            <Stat label="Days absent" value={r.totals.absent} dot="bg-red-600" tone="text-red-800" />
            <Stat label="Attendance" value={r.totals.attendanceRate == null ? '–' : `${r.totals.attendanceRate}%`} />
          </div>

          <Card className="flex flex-col">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-stone-200 px-[18px] py-4">
              <h2 className="text-base font-semibold">
                {mediumDate(r.from)} – {mediumDate(r.to)} · {r.unitName ?? 'All departments'}
              </h2>
              <span className="text-sm text-stone-600">Select a name to see each day.</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] border-separate border-spacing-0">
                <thead>
                  <tr>
                    {['Staff', 'Department', 'Days', 'Present', 'Late', 'Absent', 'On leave', 'Attendance', 'Hours', 'Avg arrival'].map((h, i) => (
                      <th key={h} scope="col" className={`bg-stone-50 px-4 py-3 text-xs font-semibold tracking-wide text-stone-600 uppercase ${i < 2 ? 'text-left' : 'text-right'}`}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sorted.length === 0 && (
                    <tr>
                      <td colSpan={10} className="border-t border-stone-100 px-4 py-10 text-center text-sm text-stone-600">
                        No staff in this department.
                      </td>
                    </tr>
                  )}
                  {sorted.map((p) => {
                    const m = p.summary;
                    const cell = 'border-t border-stone-100 px-4 py-3 text-right text-sm tabular';
                    return (
                      <tr key={p.staffId}>
                        <th scope="row" className="border-t border-stone-100 px-4 py-2 text-left text-sm">
                          <button type="button" onClick={() => setPerson(p)} className="rounded font-semibold text-stone-900 underline decoration-stone-300 underline-offset-4 hover:decoration-amber-500">
                            {p.fullName}
                          </button>
                          <span className="block text-xs text-stone-500">{p.staffNumber}</span>
                        </th>
                        <td className="border-t border-stone-100 px-4 py-3 text-sm">{p.unitName ?? '—'}</td>
                        <td className={cell}>{m.workingDays}</td>
                        <td className={cell}>{m.present}</td>
                        <td className={`${cell} ${m.late ? 'font-semibold text-orange-800' : ''}`}>{m.late}</td>
                        <td className={`${cell} ${m.absent ? 'font-semibold text-red-800' : ''}`}>{m.absent}</td>
                        <td className={cell}>{m.onLeave}</td>
                        <td className={`${cell} font-bold`}>{m.attendanceRate == null ? '–' : `${m.attendanceRate}%`}</td>
                        <td className={cell}>{m.totalLabel}</td>
                        <td className={cell}>{m.averageArrival ? to12h(m.averageArrival) : '–'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="border-t border-stone-100 px-[18px] py-3 text-[13px] text-stone-600">
              Attendance = days present or late ÷ working days the person was expected. Leave, public holidays and weekends don't count against anyone. Days still in
              progress aren't counted yet.
            </p>
          </Card>
        </>
      )}

      {person && r && <PersonDays person={person} report={r} onClose={() => setPerson(null)} />}
    </>
  );
}

function DateBox({ id, label, value, min, max, onChange }: { id: string; label: string; value: string; min?: string; max?: string; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs font-semibold text-stone-600 uppercase">
        {label}
      </label>
      <input
        id={id}
        type="date"
        value={value}
        min={min}
        max={max}
        onChange={(e) => e.target.value && onChange(e.target.value)}
        className="h-10 rounded-[9px] border border-stone-300 bg-white px-3 text-sm"
      />
    </div>
  );
}

function Stat({ label, value, dot, tone = 'text-stone-600' }: { label: string; value: number | string; dot?: string; tone?: string }) {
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

function PersonDays({ person, report, onClose }: { person: Report['people'][number]; report: Report; onClose: () => void }) {
  // Weekends with nothing on them are left out, like in the Excel file.
  const days = report.days.filter((d) => d.working || d.holidayName || person.days[d.date]?.arrival || person.days[d.date]?.status === 'ON_LEAVE');
  return (
    <Modal title={`${person.fullName} · ${person.staffNumber}`} onClose={onClose} wide>
      <p className="text-sm text-stone-600">
        {mediumDate(report.from)} – {mediumDate(report.to)}
      </p>
      <ul className="flex flex-col">
        {days.map((d) => {
          const pd = person.days[d.date];
          return (
            <li key={d.date} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-stone-100 py-2.5 first:border-t-0">
              <span className="w-36 text-sm font-semibold">{mediumDate(d.date)}</span>
              <span className="flex flex-wrap gap-1.5">
                {pd.status === 'CLOCKED_OUT' && pd.arrival && <StatusPill kind={pd.arrival} />}
                <StatusPill kind={pd.status} />
              </span>
              {pd.correction != null && <span className="text-xs text-stone-600">Corrected: {pd.correction}</span>}
              <span className="tabular ml-auto text-sm text-stone-600">
                {pd.clockIn ? `${to12h(pd.clockIn)} – ${pd.clockOut ? to12h(pd.clockOut) : '…'}` : d.holidayName ?? (d.working ? '' : 'Weekend')}
              </span>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}
