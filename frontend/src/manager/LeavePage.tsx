import { useState, type FormEvent } from 'react';
import { manager, type Holiday, type LeaveEntry, type User } from '../api';
import { mediumDate } from '../format';
import { Btn, Card, FormError, Modal, PageTitle, SelectField, TextField, messageOf, useLoad } from './ui';

/** The date `days` from today, as YYYY-MM-DD in the browser's calendar (close enough for a list filter). */
function dayOffset(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function LeavePage({ user }: { user: User }) {
  const isAdmin = user.role === 'ADMIN';
  return (
    <>
      <PageTitle
        title="Leave & holidays"
        subtitle={
          isAdmin
            ? 'People on approved leave show as "On leave" and public holidays show as "Holiday". Neither counts as absent.'
            : 'Approved leave for your unit and the public holidays. Ask the admin to add or change these.'
        }
      />
      <LeaveSection isAdmin={isAdmin} />
      <HolidaySection isAdmin={isAdmin} />
    </>
  );
}

function LeaveSection({ isAdmin }: { isAdmin: boolean }) {
  const [showPast, setShowPast] = useState(false);
  const leave = useLoad(() => manager.leave(dayOffset(showPast ? -365 : 0)), [showPast]);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<LeaveEntry | null>(null);

  return (
    <Card className="flex flex-col">
      <div className="flex flex-wrap items-center gap-3 border-b border-stone-200 px-[18px] py-4">
        <h2 className="mr-auto text-base font-semibold">Leave</h2>
        <label className="flex min-h-10 items-center gap-2 text-sm text-stone-700">
          <input type="checkbox" checked={showPast} onChange={(e) => setShowPast(e.target.checked)} className="size-4 accent-amber-600" />
          Include the past year
        </label>
        {isAdmin && (
          <Btn variant="primary" small onClick={() => setAdding(true)}>
            + Add leave
          </Btn>
        )}
      </div>
      {leave.error && (
        <div className="px-[18px] pt-4">
          <FormError>{leave.error}</FormError>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-separate border-spacing-0">
          <thead>
            <tr>
              {['Staff', 'Department', 'From', 'To', 'Reason', ...(isAdmin ? [''] : [])].map((h, i) => (
                <th key={i} scope="col" className="bg-stone-50 px-4 py-3 text-left text-xs font-semibold tracking-wide text-stone-600 uppercase">
                  {h || <span className="sr-only">Actions</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {leave.data?.leave.length === 0 && (
              <tr>
                <td colSpan={6} className="border-t border-stone-100 px-4 py-10 text-center text-sm text-stone-600">
                  {showPast ? 'No leave in the past year or coming up.' : 'Nobody has leave coming up.'}
                </td>
              </tr>
            )}
            {leave.data?.leave.map((l) => (
              <tr key={l.id}>
                <th scope="row" className="border-t border-stone-100 px-4 py-3 text-left text-sm font-semibold">
                  {l.fullName} <span className="font-normal text-stone-500">· {l.staffNumber}</span>
                </th>
                <td className="border-t border-stone-100 px-4 py-3 text-sm">{l.unitName ?? '—'}</td>
                <td className="border-t border-stone-100 px-4 py-3 text-sm">{mediumDate(l.startDate)}</td>
                <td className="border-t border-stone-100 px-4 py-3 text-sm">{mediumDate(l.endDate)}</td>
                <td className="border-t border-stone-100 px-4 py-3 text-sm text-stone-700">{l.reason ?? '—'}</td>
                {isAdmin && (
                  <td className="border-t border-stone-100 px-4 py-2 text-right text-sm">
                    <Btn small variant="danger" onClick={() => setRemoving(l)} aria-label={`Remove leave for ${l.fullName}`}>
                      Remove
                    </Btn>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {adding && (
        <AddLeaveDialog
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            leave.reload();
          }}
        />
      )}
      {removing && (
        <ConfirmRemove
          title="Remove this leave?"
          text={`${removing.fullName}, ${mediumDate(removing.startDate)} to ${mediumDate(removing.endDate)}. Any of those days that have already passed will count as absent if they didn't clock in.`}
          onClose={() => setRemoving(null)}
          onConfirm={async () => {
            await manager.deleteLeave(removing.id);
            setRemoving(null);
            leave.reload();
          }}
        />
      )}
    </Card>
  );
}

function AddLeaveDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const staff = useLoad(() => manager.staff(), []);
  const people = (staff.data?.staff ?? []).filter((s) => s.isActive && s.role !== 'ADMIN');
  const [staffId, setStaffId] = useState('');
  const [startDate, setStart] = useState(dayOffset(0));
  const [endDate, setEnd] = useState(dayOffset(0));
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!staffId) return setError('Choose who the leave is for.');
    setSaving(true);
    setError('');
    try {
      await manager.addLeave({ staffId, startDate, endDate, reason });
      onSaved();
    } catch (err) {
      setError(messageOf(err));
      setSaving(false);
    }
  }

  return (
    <Modal title="Add approved leave" onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <SelectField label="Staff member" id="lv-staff" value={staffId} onChange={(e) => setStaffId(e.target.value)} required>
          <option value="">Choose…</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.fullName} ({p.staffNumber}) – {p.unitName}
            </option>
          ))}
        </SelectField>
        <div className="grid grid-cols-2 gap-4">
          <TextField label="First day" id="lv-from" type="date" value={startDate} onChange={(e) => setStart(e.target.value)} required />
          <TextField label="Last day" id="lv-to" type="date" value={endDate} min={startDate} onChange={(e) => setEnd(e.target.value)} required />
        </div>
        <TextField label="Reason (optional)" id="lv-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="e.g. Annual leave" />
        <FormError>{error}</FormError>
        <div className="flex justify-end gap-2.5">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn variant="primary" type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Add leave'}
          </Btn>
        </div>
      </form>
    </Modal>
  );
}

function HolidaySection({ isAdmin }: { isAdmin: boolean }) {
  const [year, setYear] = useState(new Date().getFullYear());
  const holidays = useLoad(() => manager.holidays(year), [year]);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Holiday | null>(null);

  return (
    <Card className="flex flex-col">
      <div className="flex flex-wrap items-center gap-3 border-b border-stone-200 px-[18px] py-4">
        <h2 className="mr-auto text-base font-semibold">Public holidays</h2>
        <div className="flex items-center gap-1" role="group" aria-label="Year">
          <Btn small variant="ghost" onClick={() => setYear(year - 1)} aria-label="Previous year">
            ‹
          </Btn>
          <span className="tabular w-14 text-center font-semibold" aria-live="polite">
            {year}
          </span>
          <Btn small variant="ghost" onClick={() => setYear(year + 1)} aria-label="Next year">
            ›
          </Btn>
        </div>
        {isAdmin && (
          <Btn variant="primary" small onClick={() => setAdding(true)}>
            + Add holiday
          </Btn>
        )}
      </div>
      {holidays.error && (
        <div className="px-[18px] pt-4">
          <FormError>{holidays.error}</FormError>
        </div>
      )}
      <ul className="flex flex-col">
        {holidays.data?.holidays.length === 0 && <li className="px-[18px] py-8 text-center text-sm text-stone-600">No holidays added for {year}.</li>}
        {holidays.data?.holidays.map((h) => (
          <li key={h.id} className="flex items-center gap-4 border-t border-stone-100 px-[18px] py-3 first:border-t-0">
            <span className="tabular w-32 shrink-0 text-sm text-stone-600">{mediumDate(h.date)}</span>
            <span className="flex-1 text-sm font-semibold">{h.name}</span>
            {isAdmin && (
              <Btn small variant="danger" onClick={() => setRemoving(h)} aria-label={`Remove ${h.name}`}>
                Remove
              </Btn>
            )}
          </li>
        ))}
      </ul>

      {adding && (
        <AddHolidayDialog
          year={year}
          onClose={() => setAdding(false)}
          onSaved={(savedYear) => {
            setAdding(false);
            if (savedYear !== year) setYear(savedYear);
            else holidays.reload();
          }}
        />
      )}
      {removing && (
        <ConfirmRemove
          title={`Remove ${removing.name}?`}
          text={`${mediumDate(removing.date)} will become a normal working day.`}
          onClose={() => setRemoving(null)}
          onConfirm={async () => {
            await manager.deleteHoliday(removing.id);
            setRemoving(null);
            holidays.reload();
          }}
        />
      )}
    </Card>
  );
}

function AddHolidayDialog({ year, onClose, onSaved }: { year: number; onClose: () => void; onSaved: (year: number) => void }) {
  const thisYear = new Date().getFullYear();
  const [date, setDate] = useState(year === thisYear ? dayOffset(0) : `${year}-01-01`);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await manager.addHoliday(date, name);
      onSaved(Number(date.slice(0, 4)));
    } catch (err) {
      setError(messageOf(err));
      setSaving(false);
    }
  }
  return (
    <Modal title="Add a public holiday" onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <TextField label="Date" id="hol-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        <TextField label="Name" id="hol-name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} placeholder="e.g. Independence Day" />
        <FormError>{error}</FormError>
        <div className="flex justify-end gap-2.5">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn variant="primary" type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Add holiday'}
          </Btn>
        </div>
      </form>
    </Modal>
  );
}

function ConfirmRemove({ title, text, onClose, onConfirm }: { title: string; text: string; onClose: () => void; onConfirm: () => Promise<void> }) {
  const [error, setError] = useState('');
  return (
    <Modal title={title} onClose={onClose}>
      <p className="text-[15px] text-stone-700">{text}</p>
      <FormError>{error}</FormError>
      <div className="flex justify-end gap-2.5">
        <Btn onClick={onClose}>Cancel</Btn>
        <Btn variant="danger" onClick={() => onConfirm().catch((e) => setError(messageOf(e)))}>
          Remove
        </Btn>
      </div>
    </Modal>
  );
}
