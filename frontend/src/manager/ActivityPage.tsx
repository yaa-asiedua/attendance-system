import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, ChevronDown, ChevronRight } from 'lucide-react';
import { manager, type AuditCategory, type AuditEntry, type AuditPage } from '../api';
import { mediumDate, to12h } from '../format';
import { Btn, Card, FormError, PageTitle, messageOf, useLoad } from './ui';

const CATEGORY: Record<AuditCategory, { label: string; cls: string }> = {
  SECURITY: { label: 'Login & PIN', cls: 'bg-red-50 text-red-800 border-red-200' },
  CLOCK: { label: 'Clock in/out', cls: 'bg-green-50 text-green-800 border-green-200' },
  ADMIN: { label: 'Admin change', cls: 'bg-amber-50 text-amber-900 border-amber-200' },
  EMAIL: { label: 'Email', cls: 'bg-blue-50 text-blue-800 border-blue-200' },
};
// Actions that deserve a second look are shown in bold red.
const WARNING_ACTIONS = new Set(['ACCOUNT_LOCKED', 'LOGIN_WHILE_LOCKED', 'EMAIL_GAVE_UP']);

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return ymd(d);
};

/** A short, readable device name from the browser's description of itself. */
function deviceName(ua: string | null) {
  if (!ua) return null;
  const os = /Android/i.test(ua) ? 'Android phone' : /iPhone|iPad/i.test(ua) ? 'iPhone/iPad' : /Windows/i.test(ua) ? 'Windows computer' : /Mac OS/i.test(ua) ? 'Mac' : /Linux/i.test(ua) ? 'Linux' : null;
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : null;
  return [os, browser].filter(Boolean).join(', ') || 'Other device';
}

export function ActivityPage() {
  const [from, setFrom] = useState(daysAgo(6));
  const [to, setTo] = useState(daysAgo(0));
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [extra, setExtra] = useState<AuditEntry[]>([]);
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [moreError, setMoreError] = useState('');
  const [open, setOpen] = useState<Set<string>>(new Set());

  // Wait until typing stops before searching.
  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);

  const page = useLoad(() => manager.audit({ from, to, category, q }), [from, to, category, q]);
  useEffect(() => {
    setExtra([]);
    setNextBefore(page.data?.nextBefore ?? null);
  }, [page.data]);

  async function loadMore() {
    if (!nextBefore) return;
    setMoreError('');
    try {
      const more: AuditPage = await manager.audit({ from, to, category, q, before: nextBefore });
      setExtra((e) => [...e, ...more.entries]);
      setNextBefore(more.nextBefore);
    } catch (e) {
      setMoreError(messageOf(e));
    }
  }

  const toggle = (id: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const w = page.data?.warnings;
  const entries = [...(page.data?.entries ?? []), ...extra];

  return (
    <>
      <PageTitle title="Activity" subtitle="Everything important that happens in the system: logins, wrong PINs, clock-ins, changes made by the admin, and emails." />

      {w && (
        <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          <Warn label="Failed logins today" value={w.failedLoginsToday} alert={w.failedLoginsToday >= 10} />
          <Warn label="Unknown Staff IDs tried today" value={w.unknownIdsToday} alert={w.unknownIdsToday >= 5} />
          <Warn label="Accounts locked this week" value={w.locksThisWeek} alert={w.locksThisWeek > 0} />
          <div className={`flex flex-col gap-1.5 rounded-[14px] border bg-white px-[18px] py-4 ${w.lockedNow.length ? 'border-red-300' : 'border-stone-200'}`}>
            <span className="text-[13px] font-semibold text-stone-600">Locked right now</span>
            {w.lockedNow.length === 0 ? (
              <span className="text-[30px] font-bold">0</span>
            ) : (
              <ul className="flex flex-col gap-1 text-sm">
                {w.lockedNow.map((p) => (
                  <li key={p.id}>
                    <strong>{p.name}</strong> until {to12h(p.until)}
                  </li>
                ))}
                <li>
                  <Link to="/admin/staff" className="font-semibold text-stone-900 underline underline-offset-4">
                    Unlock in Staff Members
                  </Link>
                </li>
              </ul>
            )}
          </div>
        </div>
      )}

      <Card className="flex flex-col">
        <div className="flex flex-wrap items-end gap-3 border-b border-stone-200 px-[18px] py-4">
          <Field label="From" id="act-from">
            <input id="act-from" type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} className="h-10 rounded-[9px] border border-stone-300 bg-white px-3 text-sm" />
          </Field>
          <Field label="To" id="act-to">
            <input id="act-to" type="date" value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} className="h-10 rounded-[9px] border border-stone-300 bg-white px-3 text-sm" />
          </Field>
          <Field label="Kind" id="act-cat">
            <select id="act-cat" value={category} onChange={(e) => setCategory(e.target.value)} className="h-10 rounded-[9px] border border-stone-300 bg-white px-2.5 text-sm">
              <option value="">Everything</option>
              <option value="SECURITY">Logins & PINs</option>
              <option value="CLOCK">Clock in / out</option>
              <option value="ADMIN">Changes by the admin</option>
              <option value="EMAIL">Emails</option>
            </select>
          </Field>
          <Field label="Search" id="act-q">
            <input
              id="act-q"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Name, Staff ID or network address"
              className="h-10 w-64 max-w-full rounded-[9px] border border-stone-300 px-3 text-sm"
            />
          </Field>
          {page.loading && <span className="pb-2 text-sm text-stone-500">Updating…</span>}
        </div>
        {page.error && (
          <div className="px-[18px] pt-4">
            <FormError>{page.error}</FormError>
          </div>
        )}
        <ul className="flex flex-col">
          {page.data && entries.length === 0 && <li className="px-[18px] py-10 text-center text-sm text-stone-600">Nothing found for these dates and filters.</li>}
          {entries.map((e, i) => {
            const showDay = i === 0 || entries[i - 1].date !== e.date;
            const hasMore = !!(e.details?.changes?.length || e.ip || e.device);
            const isOpen = open.has(e.id);
            return (
              <li key={e.id} className="border-t border-stone-100 first:border-t-0">
                {showDay && <div className="bg-stone-50 px-[18px] py-2 text-xs font-semibold tracking-wide text-stone-600 uppercase">{mediumDate(e.date)}</div>}
                <div className="flex flex-wrap items-start gap-x-4 gap-y-1.5 px-[18px] py-3">
                  <span className="tabular w-[72px] shrink-0 pt-0.5 text-sm text-stone-600">{to12h(e.time)}</span>
                  <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${CATEGORY[e.category].cls}`}>{CATEGORY[e.category].label}</span>
                  <div className="flex min-w-[240px] flex-1 flex-col gap-0.5">
                    <span className={`text-sm ${WARNING_ACTIONS.has(e.action) ? 'font-semibold text-red-800' : 'text-stone-900'}`}>
                      {WARNING_ACTIONS.has(e.action) && <AlertTriangle className="mr-1 inline size-4 align-[-3px]" aria-label="Warning" />}
                      {e.summary}
                    </span>
                    {e.actorName && !e.summary.startsWith(e.actorName.split(' (')[0]) && <span className="text-xs text-stone-600">{/^(Someone|Unknown|System)/.test(e.actorName) ? e.actorName : `By ${e.actorName}`}</span>}
                  </div>
                  {hasMore && (
                    <button
                      type="button"
                      onClick={() => toggle(e.id)}
                      aria-expanded={isOpen}
                      className="flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-stone-600 hover:bg-stone-100"
                    >
                      {isOpen ? <ChevronDown className="size-4" aria-hidden="true" /> : <ChevronRight className="size-4" aria-hidden="true" />}
                      Details
                    </button>
                  )}
                </div>
                {isOpen && (
                  <div className="mx-[18px] mb-3 ml-[110px] flex flex-col gap-1.5 rounded-lg bg-stone-50 px-4 py-3 text-sm">
                    {e.details?.changes?.map((c, k) => (
                      <span key={k}>
                        <strong>{c.field}:</strong> <span className="text-stone-600 line-through decoration-stone-400">{c.from ?? 'none'}</span> → <span className="font-semibold">{c.to ?? 'none'}</span>
                      </span>
                    ))}
                    {e.ip && (
                      <span className="text-stone-600">
                        Network address: <span className="tabular">{e.ip}</span>
                      </span>
                    )}
                    {e.device && <span className="text-stone-600">Device: {deviceName(e.device)}</span>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {(nextBefore || moreError) && (
          <div className="flex flex-col items-center gap-2 border-t border-stone-100 px-[18px] py-4">
            <FormError>{moreError}</FormError>
            {nextBefore && <Btn onClick={loadMore}>Show older</Btn>}
          </div>
        )}
      </Card>
      <p className="text-sm text-stone-600">Entries can't be changed or deleted. PINs are never recorded.</p>
    </>
  );
}

function Field({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs font-semibold text-stone-600 uppercase">
        {label}
      </label>
      {children}
    </div>
  );
}

function Warn({ label, value, alert }: { label: string; value: number; alert: boolean }) {
  return (
    <div className={`flex flex-col gap-1.5 rounded-[14px] border bg-white px-[18px] py-4 ${alert ? 'border-red-300' : 'border-stone-200'}`}>
      <span className={`flex items-center gap-1.5 text-[13px] font-semibold ${alert ? 'text-red-800' : 'text-stone-600'}`}>
        {alert && <AlertTriangle className="size-4" aria-hidden="true" />}
        {label}
      </span>
      <span className="tabular text-[30px] font-bold">{value}</span>
    </div>
  );
}
