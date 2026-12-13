import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { ExternalLink, RotateCw, Trash2 } from 'lucide-react';
import { manager, type EmailLogEntry, type EmailStatus } from '../api';
import { mediumDate, to12h } from '../format';
import { Btn, Card, FormError, Modal, PageTitle, SelectField, TextField, messageOf, useLoad } from './ui';

const DAY_NAMES: Record<string, string> = { MON: 'Mon', TUE: 'Tue', WED: 'Wed', THU: 'Thu', FRI: 'Fri', SAT: 'Sat', SUN: 'Sun' };

const STATUS: Record<EmailStatus, { label: string; cls: string }> = {
  SENT: { label: 'Sent', cls: 'bg-green-100 text-green-800' },
  SAVED: { label: 'Saved (preview)', cls: 'bg-blue-100 text-blue-800' },
  SENDING: { label: 'Sending…', cls: 'bg-amber-100 text-amber-900' },
  FAILED: { label: 'Failed', cls: 'bg-red-100 text-red-800' },
  SKIPPED: { label: 'Not sent', cls: 'bg-stone-200 text-stone-700' },
};

export function EmailsPage() {
  const overview = useLoad(() => manager.emails(), []);
  const recipients = useLoad(() => manager.recipients(), []);
  const units = useLoad(() => manager.units(), []);
  const [adding, setAdding] = useState(false);
  const [resending, setResending] = useState<EmailLogEntry | null>(null);
  const [sampleUnit, setSampleUnit] = useState('');
  const [error, setError] = useState('');
  const o = overview.data;

  async function removeRecipient(id: string) {
    setError('');
    try {
      await manager.deleteRecipient(id);
      recipients.reload();
    } catch (e) {
      setError(messageOf(e));
    }
  }

  const unitForSample = sampleUnit || units.data?.units[0]?.id || '';

  return (
    <>
      <PageTitle title="Emails" subtitle="The morning and closing reports each department's unit head and the bosses receive." />

      {o?.mode === 'preview' && (
        <p className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-950">
          <strong>Preview mode.</strong> The bank's email settings haven't been added yet, so reports are <strong>saved, not sent</strong>. You can read each one
          below with <em>View</em>. They are also saved as files in the <code className="rounded bg-white px-1">backend/.email-preview</code> folder. Once the
          bank's IT team provides the email (SMTP) details, they go in the server's settings file and the reports start going out for real.
        </p>
      )}
      <FormError>{overview.error || recipients.error || error}</FormError>

      <div className="flex flex-wrap gap-4">
        <Card className="flex min-w-0 flex-[1_1_300px] flex-col gap-3 px-[22px] py-5">
          <h2 className="text-base font-semibold">When they go out</h2>
          {o && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 text-sm">
              <dt className="text-stone-600">Morning report</dt>
              <dd className="font-semibold">{to12h(o.morningReportTime)}</dd>
              <dt className="text-stone-600">Closing report</dt>
              <dd className="font-semibold">{to12h(o.closingReportTime)} · with Excel and PDF</dd>
              <dt className="text-stone-600">Days</dt>
              <dd className="font-semibold">{o.reportDays.map((d) => DAY_NAMES[d] ?? d).join(', ')} · not on public holidays</dd>
              <dt className="text-stone-600">If sending fails</dt>
              <dd>
                Tried again every {o.retryMinutes} minutes, {o.retries} more times
              </dd>
              <dt className="text-stone-600">Sent from</dt>
              <dd className="break-all">{o.from}</dd>
            </dl>
          )}
          <p className="text-sm text-stone-600">
            Change the times and days in{' '}
            <Link to="/admin/settings" className="font-semibold text-stone-900 underline underline-offset-4">
              Settings
            </Link>
            . If the server was off at sending time, the report goes out as soon as it's back on, the same day.
          </p>
        </Card>

        <Card className="flex min-w-0 flex-[1_1_300px] flex-col gap-3 px-[22px] py-5">
          <h2 className="text-base font-semibold">See what a report looks like</h2>
          <p className="text-sm text-stone-600">Shows today's report for one department as it would look right now. Nothing is sent.</p>
          <SelectField label="Department" id="sample-unit" value={unitForSample} onChange={(e) => setSampleUnit(e.target.value)}>
            {units.data?.units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </SelectField>
          <div className="flex flex-wrap gap-2">
            {(['MORNING', 'CLOSING'] as const).map((k) => (
              <a
                key={k}
                href={unitForSample ? manager.emailSampleUrl(k, unitForSample) : undefined}
                target="_blank"
                rel="noopener"
                className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-stone-300 bg-white px-4 text-sm font-semibold text-stone-700 hover:bg-stone-50"
              >
                {k === 'MORNING' ? 'Morning report' : 'Closing report'}
                <ExternalLink className="size-4" aria-hidden="true" />
              </a>
            ))}
          </div>
        </Card>
      </div>

      <Card className="flex flex-col">
        <div className="flex flex-wrap items-center gap-3 border-b border-stone-200 px-[18px] py-4">
          <div className="mr-auto flex flex-col gap-0.5">
            <h2 className="text-base font-semibold">Who receives them</h2>
            <p className="text-sm text-stone-600">Each department's unit head gets their own department's reports automatically. Add the bosses here.</p>
          </div>
          <Btn variant="primary" small onClick={() => setAdding(true)}>
            + Add a boss
          </Btn>
        </div>
        <div className="grid gap-0 md:grid-cols-2">
          <div className="flex flex-col gap-2 px-[18px] py-4 md:border-r md:border-stone-100">
            <h3 className="text-xs font-semibold tracking-wide text-stone-600 uppercase">Bosses and others</h3>
            {recipients.data?.recipients.length === 0 && <p className="text-sm text-stone-600">Nobody added yet.</p>}
            <ul className="flex flex-col">
              {recipients.data?.recipients.map((r) => (
                <li key={r.id} className="flex items-center gap-3 border-t border-stone-100 py-2.5 first:border-t-0">
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="text-sm font-semibold">{r.name}</span>
                    <span className="truncate text-sm text-stone-600">
                      {r.email} · {r.unitName ?? 'all departments'}
                    </span>
                  </div>
                  <Btn small variant="ghost" onClick={() => removeRecipient(r.id)} aria-label={`Remove ${r.name}`}>
                    <Trash2 className="size-4" aria-hidden="true" />
                  </Btn>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-col gap-2 border-t border-stone-100 px-[18px] py-4 md:border-t-0">
            <h3 className="text-xs font-semibold tracking-wide text-stone-600 uppercase">Each department's report goes to</h3>
            <ul className="flex flex-col gap-3">
              {recipients.data?.perUnit.map((u) => {
                const missing = u.heads.filter((h) => !h.email);
                return (
                  <li key={u.unitId} className="text-sm">
                    <span className="font-semibold">{u.unitName}:</span>{' '}
                    {u.sendTo.length ? <span className="break-words text-stone-700">{u.sendTo.join(', ')}</span> : <span className="font-semibold text-red-800">nobody, so its reports won't be sent</span>}
                    {u.heads.length === 0 && <span className="block text-amber-800">No unit head yet.</span>}
                    {missing.length > 0 && <span className="block text-amber-800">{missing.map((h) => h.fullName).join(', ')} has no email address (add one in Staff Members).</span>}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </Card>

      <Card className="flex flex-col">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-stone-200 px-[18px] py-4">
          <h2 className="text-base font-semibold">Delivery log</h2>
          <span className="text-sm text-stone-600">Last 14 days</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] border-separate border-spacing-0">
            <thead>
              <tr>
                {['Day', 'Report', 'Department', 'Sent to', 'Result', 'Time', ''].map((h, i) => (
                  <th key={i} scope="col" className="bg-stone-50 px-4 py-3 text-left text-xs font-semibold tracking-wide text-stone-600 uppercase">
                    {h || <span className="sr-only">Actions</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {o?.log.length === 0 && (
                <tr>
                  <td colSpan={7} className="border-t border-stone-100 px-4 py-10 text-center text-sm text-stone-600">
                    No reports yet. The first goes out at {to12h(o.morningReportTime)} on the next working day.
                  </td>
                </tr>
              )}
              {o?.log.map((e) => {
                const st = STATUS[e.status];
                const cell = 'border-t border-stone-100 px-4 py-3 text-sm align-top';
                return (
                  <tr key={e.id}>
                    <td className={`${cell} whitespace-nowrap`}>{mediumDate(e.date)}</td>
                    <td className={cell}>{e.kind === 'MORNING' ? 'Morning' : 'Closing'}</td>
                    <td className={cell}>{e.unitName}</td>
                    <td className={`${cell} max-w-[260px] break-words text-stone-700`}>{e.recipients.length ? e.recipients.join(', ') : '—'}</td>
                    <td className={cell}>
                      <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.cls}`}>{st.label}</span>
                      {e.resent && <span className="ml-1.5 text-xs text-stone-500">resent</span>}
                      {e.attempts > 1 && <span className="block pt-1 text-xs text-stone-600">{e.attempts} tries</span>}
                      {e.lastError && <span className="block max-w-[280px] pt-1 text-xs text-red-800">{e.lastError}</span>}
                      {e.status === 'FAILED' && (
                        <span className="block pt-1 text-xs text-stone-600">{e.nextAttemptAt ? 'Will try again shortly.' : 'Gave up. Press Resend once the problem is fixed.'}</span>
                      )}
                    </td>
                    <td className={`${cell} tabular whitespace-nowrap`}>{e.sentAt ? to12h(e.sentAt) : '—'}</td>
                    <td className={`${cell} whitespace-nowrap`}>
                      <div className="flex gap-1.5">
                        {e.canView && (
                          <a
                            href={manager.emailViewUrl(e.id)}
                            target="_blank"
                            rel="noopener"
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-[10px] border border-stone-300 bg-white px-3 text-sm font-semibold text-stone-700 hover:bg-stone-50"
                            aria-label={`View the ${e.kind === 'MORNING' ? 'morning' : 'closing'} report for ${e.unitName}, ${mediumDate(e.date)}`}
                          >
                            View
                          </a>
                        )}
                        {e.status !== 'SENDING' && (
                          <Btn small onClick={() => setResending(e)} aria-label={`Resend the ${e.kind === 'MORNING' ? 'morning' : 'closing'} report for ${e.unitName}, ${mediumDate(e.date)}`}>
                            <RotateCw className="size-3.5" aria-hidden="true" />
                            Resend
                          </Btn>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {adding && (
        <AddRecipient
          units={units.data?.units ?? []}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            recipients.reload();
          }}
        />
      )}
      {resending && (
        <ResendDialog
          entry={resending}
          onClose={() => setResending(null)}
          onDone={() => {
            setResending(null);
            overview.reload();
          }}
        />
      )}
    </>
  );
}

function AddRecipient({ units, onClose, onSaved }: { units: { id: string; name: string }[]; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [unitId, setUnitId] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await manager.addRecipient({ name, email, unitId: unitId || null });
      onSaved();
    } catch (err) {
      setError(messageOf(err));
      setSaving(false);
    }
  }
  return (
    <Modal title="Add someone who gets the reports" onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <TextField label="Name" id="rc-name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} autoComplete="off" placeholder="e.g. Head of Operations" />
        <TextField label="Email address" id="rc-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="off" />
        <SelectField label="Which reports" id="rc-unit" value={unitId} onChange={(e) => setUnitId(e.target.value)}>
          <option value="">Every department's reports</option>
          {units.map((u) => (
            <option key={u.id} value={u.id}>
              Only {u.name}
            </option>
          ))}
        </SelectField>
        <FormError>{error}</FormError>
        <div className="flex justify-end gap-2.5">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn variant="primary" type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Add'}
          </Btn>
        </div>
      </form>
    </Modal>
  );
}

function ResendDialog({ entry, onClose, onDone }: { entry: EmailLogEntry; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function go() {
    setBusy(true);
    setError('');
    try {
      const r = await manager.resendEmail(entry.id);
      if (r.status === 'FAILED') {
        setError(`It failed again: ${r.lastError ?? 'unknown problem'}`);
        setBusy(false);
      } else onDone();
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  }
  return (
    <Modal title="Send this report again?" onClose={onClose}>
      <p className="text-[15px] text-stone-700">
        The {entry.kind === 'MORNING' ? 'morning' : 'closing'} report for <strong>{entry.unitName}</strong>, {mediumDate(entry.date)}, goes out again now to everyone
        who should get it. It shows the attendance as it is now, so it can include clock-ins and clock-outs made since it was first sent.
      </p>
      <FormError>{error}</FormError>
      <div className="flex justify-end gap-2.5">
        <Btn onClick={onClose}>Cancel</Btn>
        <Btn variant="primary" onClick={go} disabled={busy}>
          {busy ? 'Sending…' : 'Send again'}
        </Btn>
      </div>
    </Modal>
  );
}
