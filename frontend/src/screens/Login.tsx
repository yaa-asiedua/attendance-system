import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Clock3, Lock } from 'lucide-react';
import { api, ApiError, type User } from '../api';
import { ErrorBox, Field, NoteBox, PrimaryButton, Screen } from '../components/ui';

// Remembered once loaded, so the login page doesn't flicker each time someone finishes clocking.
let cachedBankName = '';

export function Login({ notice, onLoggedIn }: { notice?: string; onLoggedIn: (user: User) => void }) {
  const [bankName, setBankName] = useState(cachedBankName);
  const [staffNumber, setStaffNumber] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const idRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api
      .info()
      .then((i) => {
        cachedBankName = i.bankName;
        setBankName(i.bankName);
      })
      .catch(() => {});
    idRef.current?.focus();
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!staffNumber.trim() || !pin) {
      setError('Enter your Staff ID and PIN.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { user } = await api.login(staffNumber.trim(), pin);
      onLoggedIn(user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
      setPin('');
      setBusy(false);
    }
  }

  return (
    <Screen>
      <header className="flex flex-col gap-[18px] bg-stone-800 px-7 pt-14 pb-10">
        <div className="flex size-[52px] items-center justify-center rounded-[14px] bg-amber-500">
          <Clock3 className="size-7 text-stone-900" strokeWidth={2} aria-hidden="true" />
        </div>
        <div className="flex flex-col gap-1.5">
          <h1 className="text-[26px] font-bold tracking-tight text-stone-50">Unit Attendance</h1>
          <p className="text-[15px] text-stone-300">{bankName || ' '}</p>
        </div>
      </header>

      <form onSubmit={submit} noValidate className="flex flex-1 flex-col gap-[22px] px-7 py-8">
        <div className="flex flex-col gap-1">
          <h2 className="text-xl font-semibold">Sign in to record attendance</h2>
          <p className="text-sm text-stone-600">Use your own Staff ID and PIN.</p>
        </div>

        {notice && <NoteBox>{notice}</NoteBox>}

        <Field
          ref={idRef}
          id="staff-id"
          label="Staff ID"
          value={staffNumber}
          onChange={(e) => setStaffNumber(e.target.value)}
          autoComplete="username"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          placeholder="e.g. STF001"
        />
        <Field
          id="pin"
          label="PIN"
          type="password"
          inputMode="numeric"
          autoComplete="current-password"
          maxLength={6}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          style={{ letterSpacing: pin ? '0.3em' : undefined }}
          placeholder="6 digits"
        />

        <ErrorBox>{error}</ErrorBox>

        <div className="mt-1.5 flex flex-col">
          <PrimaryButton type="submit" busy={busy}>
            Log in
          </PrimaryButton>
        </div>
        <p className="text-center text-[13px] leading-normal text-stone-600">Forgot your PIN? Ask the system administrator to reset it.</p>
      </form>

      <footer className="flex items-center gap-2.5 border-t border-stone-200 px-7 pt-[18px] pb-7">
        <Lock className="size-[18px] shrink-0 text-stone-500" aria-hidden="true" />
        <p className="text-xs leading-snug text-stone-600">Your PIN is personal. Never share it. Time is recorded by the server.</p>
      </footer>
    </Screen>
  );
}
