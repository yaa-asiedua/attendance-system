import { useState, type FormEvent } from 'react';
import { manager, type Unit } from '../api';
import { Btn, Card, FormError, Modal, PageTitle, TextField, messageOf, useLoad } from './ui';

type Dialog = { kind: 'add' } | { kind: 'rename'; unit: Unit } | { kind: 'delete'; unit: Unit } | null;

export function UnitsPage() {
  const units = useLoad(() => manager.units(), []);
  const [dialog, setDialog] = useState<Dialog>(null);

  return (
    <>
      <PageTitle
        title="Departments"
        subtitle="Each department gets its own morning and closing report. Unit heads see only their own department."
        actions={
          <Btn variant="primary" onClick={() => setDialog({ kind: 'add' })}>
            + Add department
          </Btn>
        }
      />
      <FormError>{units.error}</FormError>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {units.data?.units.map((u) => (
          <Card key={u.id} className="flex flex-col gap-3 px-5 py-5">
            <h2 className="text-lg font-bold">{u.name}</h2>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-stone-600">Staff</dt>
              <dd className="font-semibold">{u.activeStaff}</dd>
              <dt className="text-stone-600">Unit head</dt>
              <dd className="font-semibold">{u.heads.length ? u.heads.join(', ') : <span className="font-normal text-amber-800">None yet</span>}</dd>
            </dl>
            <div className="mt-auto flex gap-2 pt-2">
              <Btn small onClick={() => setDialog({ kind: 'rename', unit: u })}>
                Rename
              </Btn>
              <Btn small variant="danger" onClick={() => setDialog({ kind: 'delete', unit: u })}>
                Delete
              </Btn>
            </div>
          </Card>
        ))}
        {units.data?.units.length === 0 && <p className="text-stone-600">No departments yet. Add the first one.</p>}
      </div>

      {(dialog?.kind === 'add' || dialog?.kind === 'rename') && (
        <NameDialog
          title={dialog.kind === 'add' ? 'Add a department' : `Rename ${dialog.unit.name}`}
          initial={dialog.kind === 'rename' ? dialog.unit.name : ''}
          onClose={() => setDialog(null)}
          onSave={async (name) => {
            if (dialog.kind === 'add') await manager.addUnit(name);
            else await manager.renameUnit(dialog.unit.id, name);
            setDialog(null);
            units.reload();
          }}
        />
      )}
      {dialog?.kind === 'delete' && (
        <DeleteDialog
          unit={dialog.unit}
          onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null);
            units.reload();
          }}
        />
      )}
    </>
  );
}

function NameDialog({ title, initial, onClose, onSave }: { title: string; initial: string; onClose: () => void; onSave: (name: string) => Promise<void> }) {
  const [name, setName] = useState(initial);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onSave(name);
    } catch (err) {
      setError(messageOf(err));
      setSaving(false);
    }
  }
  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <TextField label="Department name" id="unit-name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} autoComplete="off" />
        <FormError>{error}</FormError>
        <div className="flex justify-end gap-2.5">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn variant="primary" type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </Btn>
        </div>
      </form>
    </Modal>
  );
}

function DeleteDialog({ unit, onClose, onDone }: { unit: Unit; onClose: () => void; onDone: () => void }) {
  const [error, setError] = useState('');
  const hasStaff = unit.activeStaff > 0;
  async function remove() {
    try {
      await manager.deleteUnit(unit.id);
      onDone();
    } catch (e) {
      setError(messageOf(e));
    }
  }
  return (
    <Modal title={`Delete ${unit.name}?`} onClose={onClose}>
      {hasStaff ? (
        <p className="text-[15px] text-stone-700">
          {unit.name} still has {unit.activeStaff} staff. Move them to another department first, then delete it.
        </p>
      ) : (
        <p className="text-[15px] text-stone-700">This removes the department. It can't be undone.</p>
      )}
      <FormError>{error}</FormError>
      <div className="flex justify-end gap-2.5">
        <Btn onClick={onClose}>{hasStaff ? 'OK' : 'Cancel'}</Btn>
        {!hasStaff && (
          <Btn variant="danger" onClick={remove}>
            Delete
          </Btn>
        )}
      </div>
    </Modal>
  );
}
