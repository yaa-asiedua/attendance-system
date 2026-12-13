import { useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { manager, type Role, type StaffMember, type User } from '../api';
import { Btn, Card, FormError, Modal, PageTitle, ROLE_LABEL, SelectField, TempPinNotice, TextField, messageOf, useLoad } from './ui';

type Dialog =
  | { kind: 'add' }
  | { kind: 'edit'; person: StaffMember }
  | { kind: 'pin'; name: string; staffNumber: string; pin: string }
  | { kind: 'confirmReset'; person: StaffMember }
  | null;

export function StaffPage({ user }: { user: User }) {
  const isAdmin = user.role === 'ADMIN';
  const [params, setParams] = useSearchParams();
  const [dialog, setDialog] = useState<Dialog>(isAdmin && params.get('add') === '1' ? { kind: 'add' } : null);
  const [search, setSearch] = useState('');
  const [unitFilter, setUnitFilter] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [rowError, setRowError] = useState('');

  const staff = useLoad(() => manager.staff(), []);
  const units = useLoad(() => manager.units(), []);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (staff.data?.staff ?? []).filter(
      (s) =>
        (showInactive || s.isActive) &&
        (!unitFilter || s.unitId === unitFilter) &&
        (!q || s.fullName.toLowerCase().includes(q) || s.staffNumber.toLowerCase().includes(q))
    );
  }, [staff.data, search, unitFilter, showInactive]);

  function closeDialog() {
    setDialog(null);
    if (params.has('add')) setParams({}, { replace: true });
  }

  async function resetPin(person: StaffMember) {
    setRowError('');
    try {
      const r = await manager.resetPin(person.id);
      setDialog({ kind: 'pin', name: r.fullName, staffNumber: r.staffNumber, pin: r.tempPin });
      staff.reload();
    } catch (e) {
      setDialog(null);
      setRowError(messageOf(e));
    }
  }

  async function unlock(person: StaffMember) {
    setRowError('');
    try {
      await manager.unlock(person.id);
      staff.reload();
    } catch (e) {
      setRowError(messageOf(e));
    }
  }

  return (
    <>
      <PageTitle
        title={isAdmin ? 'Staff members' : 'My unit'}
        subtitle={isAdmin ? 'Add people, change their department or role, and give out temporary PINs.' : `The people in ${user.unitName ?? 'your unit'}. Ask the admin to make changes.`}
        actions={
          isAdmin && (
            <Btn variant="primary" onClick={() => setDialog({ kind: 'add' })}>
              + Add staff
            </Btn>
          )
        }
      />

      <Card className="flex flex-col">
        <div className="flex flex-wrap items-center gap-2.5 border-b border-stone-200 px-[18px] py-4">
          <label htmlFor="staff-q" className="sr-only">
            Search staff
          </label>
          <input
            id="staff-q"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or Staff ID"
            className="h-10 w-60 max-w-full rounded-[9px] border border-stone-300 px-3 text-sm"
          />
          {isAdmin && (
            <>
              <label htmlFor="staff-unit" className="sr-only">
                Filter by department
              </label>
              <select
                id="staff-unit"
                value={unitFilter}
                onChange={(e) => setUnitFilter(e.target.value)}
                className="h-10 rounded-[9px] border border-stone-300 bg-white px-2.5 text-sm"
              >
                <option value="">All departments</option>
                {units.data?.units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </>
          )}
          <label className="flex min-h-10 items-center gap-2 text-sm text-stone-700">
            <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} className="size-4 accent-amber-600" />
            Show switched-off accounts
          </label>
          <span className="ml-auto text-sm text-stone-600">{rows.length} shown</span>
        </div>
        {(rowError || staff.error) && (
          <div className="px-[18px] pt-4">
            <FormError>{rowError || staff.error}</FormError>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-separate border-spacing-0">
            <thead>
              <tr>
                {['Name', 'Staff ID', 'Department', 'Role', 'Account', ...(isAdmin ? ['Actions'] : [])].map((h) => (
                  <th key={h} scope="col" className="bg-stone-50 px-4 py-3 text-left text-xs font-semibold tracking-wide text-stone-600 uppercase">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {staff.data && rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="border-t border-stone-100 px-4 py-10 text-center text-sm text-stone-600">
                    Nobody matches.
                  </td>
                </tr>
              )}
              {rows.map((s) => (
                <tr key={s.id} className={s.isActive ? '' : 'text-stone-500'}>
                  <th scope="row" className="border-t border-stone-100 px-4 py-3 text-left text-sm font-semibold">
                    {s.fullName}
                    {s.email && <span className="block text-xs font-normal text-stone-500">{s.email}</span>}
                  </th>
                  <td className="border-t border-stone-100 px-4 py-3 text-sm">{s.staffNumber}</td>
                  <td className="border-t border-stone-100 px-4 py-3 text-sm">{s.unitName ?? '—'}</td>
                  <td className="border-t border-stone-100 px-4 py-3 text-sm">{ROLE_LABEL[s.role]}</td>
                  <td className="border-t border-stone-100 px-4 py-3 text-sm">
                    <AccountState s={s} />
                  </td>
                  {isAdmin && (
                    <td className="border-t border-stone-100 px-4 py-2 text-sm">
                      <div className="flex flex-wrap gap-1.5">
                        <Btn small onClick={() => setDialog({ kind: 'edit', person: s })} aria-label={`Edit ${s.fullName}`}>
                          Edit
                        </Btn>
                        {s.isActive && (
                          <Btn small onClick={() => setDialog({ kind: 'confirmReset', person: s })} aria-label={`Reset PIN for ${s.fullName}`}>
                            Reset PIN
                          </Btn>
                        )}
                        {s.locked && (
                          <Btn small onClick={() => unlock(s)} aria-label={`Unlock ${s.fullName}`}>
                            Unlock
                          </Btn>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {dialog?.kind === 'add' && (
        <StaffForm
          title="Add a staff member"
          units={units.data?.units ?? []}
          onClose={closeDialog}
          onSave={async (input) => {
            const r = await manager.addStaff(input);
            staff.reload();
            units.reload();
            setDialog({ kind: 'pin', name: r.staff.fullName, staffNumber: r.staff.staffNumber, pin: r.tempPin });
          }}
        />
      )}
      {dialog?.kind === 'edit' && (
        <StaffForm
          title={`Edit ${dialog.person.fullName}`}
          person={dialog.person}
          isSelf={dialog.person.id === user.id}
          units={units.data?.units ?? []}
          onClose={closeDialog}
          onSave={async (input) => {
            await manager.updateStaff(dialog.person.id, input);
            await Promise.all([staff.reload(), units.reload()]);
            closeDialog();
          }}
        />
      )}
      {dialog?.kind === 'confirmReset' && (
        <Modal title="Reset PIN?" onClose={closeDialog}>
          <p className="text-[15px] text-stone-700">
            <strong>{dialog.person.fullName}</strong> will get a new temporary PIN. Their old PIN stops working straight away, and they will be logged out everywhere.
          </p>
          <div className="flex justify-end gap-2.5">
            <Btn onClick={closeDialog}>Cancel</Btn>
            <Btn variant="primary" onClick={() => resetPin(dialog.person)}>
              Reset PIN
            </Btn>
          </div>
        </Modal>
      )}
      {dialog?.kind === 'pin' && (
        <Modal title="Temporary PIN" onClose={closeDialog}>
          <TempPinNotice name={dialog.name} staffNumber={dialog.staffNumber} pin={dialog.pin} />
          <div className="flex justify-end">
            <Btn variant="primary" onClick={closeDialog}>
              Done
            </Btn>
          </div>
        </Modal>
      )}
    </>
  );
}

function AccountState({ s }: { s: StaffMember }) {
  if (!s.isActive) return <span className="font-medium text-stone-500">Switched off</span>;
  if (s.locked) return <span className="font-semibold text-red-700">Locked (wrong PINs)</span>;
  if (s.mustChangePin) return <span className="font-medium text-amber-800">Waiting for first login</span>;
  return <span className="font-medium text-green-800">Active</span>;
}

interface FormValues {
  staffNumber: string;
  fullName: string;
  email: string;
  role: Role;
  unitId: string;
  isActive: boolean;
}

function StaffForm({
  title,
  person,
  isSelf,
  units,
  onClose,
  onSave,
}: {
  title: string;
  person?: StaffMember;
  isSelf?: boolean;
  units: { id: string; name: string }[];
  onClose: () => void;
  onSave: (input: { staffNumber: string; fullName: string; email: string; role: Role; unitId: string | null; isActive?: boolean }) => Promise<void>;
}) {
  const [v, setV] = useState<FormValues>({
    staffNumber: person?.staffNumber ?? '',
    fullName: person?.fullName ?? '',
    email: person?.email ?? '',
    role: person?.role ?? 'STAFF',
    unitId: person?.unitId ?? units[0]?.id ?? '',
    isActive: person?.isActive ?? true,
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof FormValues>(k: K, value: FormValues[K]) => setV((old) => ({ ...old, [k]: value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (v.role !== 'ADMIN' && !v.unitId) return setError('Choose a department.');
    setSaving(true);
    try {
      await onSave({
        staffNumber: v.staffNumber,
        fullName: v.fullName,
        email: v.email,
        role: v.role,
        unitId: v.role === 'ADMIN' ? null : v.unitId,
        ...(person ? { isActive: v.isActive } : {}),
      });
    } catch (err) {
      setError(messageOf(err));
      setSaving(false);
    }
  }

  return (
    <Modal title={title} onClose={onClose} wide>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Staff ID" id="sf-id" value={v.staffNumber} onChange={(e) => set('staffNumber', e.target.value)} required autoComplete="off" placeholder="e.g. STF006" />
          <TextField label="Full name" id="sf-name" value={v.fullName} onChange={(e) => set('fullName', e.target.value)} required autoComplete="off" />
        </div>
        <TextField label="Email (optional)" id="sf-email" type="email" value={v.email} onChange={(e) => set('email', e.target.value)} autoComplete="off" />
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label="Role" id="sf-role" value={v.role} onChange={(e) => set('role', e.target.value as Role)} disabled={isSelf}>
            <option value="STAFF">Staff</option>
            <option value="UNIT_HEAD">Unit head</option>
            <option value="ADMIN">Admin</option>
          </SelectField>
          {v.role !== 'ADMIN' && (
            <SelectField label="Department" id="sf-unit" value={v.unitId} onChange={(e) => set('unitId', e.target.value)}>
              {units.length === 0 && <option value="">Add a department first</option>}
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </SelectField>
          )}
        </div>
        {v.role === 'ADMIN' && <p className="text-sm text-stone-600">Admin accounts manage the system and don't belong to a department, so they don't clock in.</p>}
        {person && !isSelf && (
          <label className="flex items-start gap-2.5 text-[15px] text-stone-700">
            <input type="checkbox" checked={v.isActive} onChange={(e) => set('isActive', e.target.checked)} className="mt-1 size-4 accent-amber-600" />
            <span>
              Account switched on
              <span className="block text-sm text-stone-600">Switch off for someone who has left. Their past attendance is kept.</span>
            </span>
          </label>
        )}
        {isSelf && <p className="text-sm text-stone-600">You can't change your own role or switch off your own account.</p>}
        {!person && <p className="text-sm text-stone-600">After saving you'll see a temporary PIN to give them.</p>}
        <FormError>{error}</FormError>
        <div className="flex justify-end gap-2.5">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn variant="primary" type="submit" disabled={saving}>
            {saving ? 'Saving…' : person ? 'Save changes' : 'Add staff member'}
          </Btn>
        </div>
      </form>
    </Modal>
  );
}
