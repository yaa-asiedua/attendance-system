import { useState, type FormEvent } from 'react';
import { manager, type DayRow } from '../api';
import { longDate } from '../format';
import { Btn, FormError, Modal, TextField, messageOf } from './ui';

/** The admin corrects one person's clock-in / clock-out for one day. A reason is required and goes in the activity log. */
export function CorrectionDialog({ row, date, onClose, onSaved }: { row: DayRow; date: string; onClose: () => void; onSaved: () => void }) {
  const [didNotCome, setDidNotCome] = useState(!row.clockIn);
  const [clockIn, setClockIn] = useState(row.clockIn ?? '');
  const [clockOut, setClockOut] = useState(row.clockOut ?? '');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!didNotCome && !clockIn) return setError('Enter the clock-in time, or tick "Didn\'t come in".');
    setSaving(true);
    try {
      await manager.correctRecord({
        staffId: row.staffId,
        date,
        clockIn: didNotCome ? null : clockIn,
        clockOut: didNotCome || !clockOut ? null : clockOut,
        reason,
      });
      onSaved();
    } catch (err) {
      setError(messageOf(err));
      setSaving(false);
    }
  }

  return (
    <Modal title={`Correct ${row.fullName}'s attendance`} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <p className="text-[15px] text-stone-700">
          {longDate(date)}. Now: {row.clockIn ? `in ${row.clockIn}` : 'no clock-in'}
          {row.clockOut ? `, out ${row.clockOut}` : ''}.
        </p>
        <label className="flex items-center gap-2.5 text-[15px] text-stone-700">
          <input type="checkbox" checked={didNotCome} onChange={(e) => setDidNotCome(e.target.checked)} className="size-4 accent-amber-600" />
          Didn't come in (remove the clock-in)
        </label>
        {!didNotCome && (
          <div className="grid grid-cols-2 gap-4">
            <TextField label="Clock in" id="cor-in" type="time" value={clockIn} onChange={(e) => setClockIn(e.target.value)} required />
            <TextField label="Clock out (optional)" id="cor-out" type="time" value={clockOut} onChange={(e) => setClockOut(e.target.value)} />
          </div>
        )}
        <TextField
          label="Reason"
          id="cor-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          required
          minLength={3}
          maxLength={200}
          placeholder="e.g. Forgot to clock out; confirmed by unit head"
          hint="Required. It's kept with the record and in the activity log."
        />
        <p className="text-sm text-stone-600">On time or late is worked out again from the clock-in time. The record will show it was corrected.</p>
        <FormError>{error}</FormError>
        <div className="flex justify-end gap-2.5">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn variant="primary" type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Save correction'}
          </Btn>
        </div>
      </form>
    </Modal>
  );
}
