import { useEffect, useState, type FormEvent } from 'react';
import { manager, type Settings } from '../api';
import { Btn, Card, FormError, PageTitle, TextField, messageOf, useLoad } from './ui';

const DAYS = [
  ['MON', 'Mon'],
  ['TUE', 'Tue'],
  ['WED', 'Wed'],
  ['THU', 'Thu'],
  ['FRI', 'Fri'],
  ['SAT', 'Sat'],
  ['SUN', 'Sun'],
] as const;

export function SettingsPage() {
  const loaded = useLoad(() => manager.settings(), []);
  const [v, setV] = useState<Settings | null>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (loaded.data) setV(loaded.data.settings);
  }, [loaded.data]);

  if (!v) return <p className="py-20 text-center text-stone-600">{loaded.error || 'Loading…'}</p>;

  const set = <K extends keyof Settings>(k: K, value: Settings[K]) => {
    setSaved(false);
    setV({ ...v, [k]: value });
  };
  const toggleDay = (d: string) =>
    set(
      'reportDays',
      v.reportDays.includes(d) ? v.reportDays.filter((x) => x !== d) : DAYS.map(([k]) => k).filter((k) => k === d || v.reportDays.includes(k))
    );

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!v) return;
    setError('');
    setSaving(true);
    try {
      const r = await manager.saveSettings(v);
      setV(r.settings);
      setSaved(true);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageTitle title="Settings" subtitle="Changes apply straight away for everyone." />
      <form onSubmit={submit} className="flex flex-col gap-5">
        <Card className="flex flex-col gap-4 px-6 py-5">
          <h2 className="text-base font-semibold">The bank</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Bank name" id="st-bank" value={v.bankName} onChange={(e) => set('bankName', e.target.value)} required maxLength={100} hint="Shown on the login page and in reports." />
            <TextField label="Time zone" id="st-tz" value={v.timezone} onChange={(e) => set('timezone', e.target.value)} required hint="For Ghana this is Africa/Accra." />
          </div>
        </Card>

        <Card className="flex flex-col gap-4 px-6 py-5">
          <h2 className="text-base font-semibold">Working day</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <TextField label="Late from" id="st-late" type="time" value={v.lateThreshold} onChange={(e) => set('lateThreshold', e.target.value)} required hint="Clocking in at this time or later is Late." />
            <TextField label="Office opens" id="st-open" type="time" value={v.referenceStart} onChange={(e) => set('referenceStart', e.target.value)} required hint="For reference only." />
            <TextField label="Office closes" id="st-close" type="time" value={v.referenceEnd} onChange={(e) => set('referenceEnd', e.target.value)} required hint="For reference only." />
            <TextField label="Last clock-out" id="st-cutoff" type="time" value={v.clockOutCutoff} onChange={(e) => set('clockOutCutoff', e.target.value)} required hint="No clocking out after this." />
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 text-sm font-semibold text-stone-700">Working days (reports are sent on these days)</legend>
            <div className="flex flex-wrap gap-2">
              {DAYS.map(([key, label]) => {
                const on = v.reportDays.includes(key);
                return (
                  <label
                    key={key}
                    className={`flex min-h-11 min-w-14 cursor-pointer items-center justify-center rounded-[10px] border px-3 text-sm font-semibold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-amber-300 ${
                      on ? 'border-amber-500 bg-amber-100 text-stone-900' : 'border-stone-300 bg-white text-stone-600'
                    }`}
                  >
                    <input type="checkbox" className="sr-only" checked={on} onChange={() => toggleDay(key)} />
                    {label}
                  </label>
                );
              })}
            </div>
          </fieldset>
        </Card>

        <Card className="flex flex-col gap-4 px-6 py-5">
          <h2 className="text-base font-semibold">Reports and screens</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <TextField label="Morning report" id="st-morning" type="time" value={v.morningReportTime} onChange={(e) => set('morningReportTime', e.target.value)} required hint="Who is in, who is late." />
            <TextField label="Closing report" id="st-closing" type="time" value={v.closingReportTime} onChange={(e) => set('closingReportTime', e.target.value)} required hint="The full day, with Excel and PDF." />
            <TextField
              label="Confirmation screen (seconds)"
              id="st-auto"
              type="number"
              min={3}
              max={30}
              value={v.autoLogoutSeconds}
              onChange={(e) => set('autoLogoutSeconds', Number(e.target.value))}
              required
              hint="How long “You're clocked in” stays up."
            />
          </div>
          <p className="text-sm text-stone-600">Who receives the emails is set up in a later step.</p>
        </Card>

        <FormError>{error}</FormError>
        <div className="flex items-center justify-end gap-3">
          {saved && (
            <span role="status" className="text-sm font-semibold text-green-800">
              Saved.
            </span>
          )}
          <Btn variant="primary" type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Save settings'}
          </Btn>
        </div>
      </form>
    </>
  );
}
