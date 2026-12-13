import { useState, type FormEvent } from 'react';
import { KeyRound } from 'lucide-react';
import { api, ApiError, type User } from '../api';
import { DarkButton, ErrorBox, Field, PrimaryButton, Screen } from '../components/ui';

/** Shown when someone logs in with a temporary PIN from the admin: they must choose their own first. */
export function ChangePin({ user, onDone, onLogout }: { user: User; onDone: () => void; onLogout: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const digits = (v: string) => v.replace(/\D/g, '').slice(0, 6);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!current || !next || !again) return setError('Please fill in all three boxes.');
    if (next !== again) return setError('The two new PINs are not the same. Please type them again.');
    setBusy(true);
    setError('');
    try {
      await api.changePin(current, next);
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
      setBusy(false);
    }
  }

  return (
    <Screen>
      <header className="flex flex-col gap-4 bg-stone-800 px-7 pt-12 pb-8">
        <div className="flex size-[52px] items-center justify-center rounded-[14px] bg-amber-500">
          <KeyRound className="size-7 text-stone-900" aria-hidden="true" />
        </div>
        <div className="flex flex-col gap-1.5">
          <h1 className="text-[24px] font-bold text-stone-50">Choose your own PIN</h1>
          <p className="text-[15px] text-stone-300">
            Welcome, {user.fullName}. You logged in with a temporary PIN. Please choose a new one that only you know.
          </p>
        </div>
      </header>

      <form onSubmit={submit} noValidate className="flex flex-1 flex-col gap-5 px-7 py-8">
        <Field
          id="current-pin"
          label="Temporary PIN (from the admin)"
          type="password"
          inputMode="numeric"
          autoComplete="current-password"
          value={current}
          onChange={(e) => setCurrent(digits(e.target.value))}
        />
        <Field
          id="new-pin"
          label="New PIN (6 digits)"
          type="password"
          inputMode="numeric"
          autoComplete="new-password"
          value={next}
          onChange={(e) => setNext(digits(e.target.value))}
        />
        <Field
          id="new-pin-again"
          label="Type the new PIN again"
          type="password"
          inputMode="numeric"
          autoComplete="new-password"
          value={again}
          onChange={(e) => setAgain(digits(e.target.value))}
        />
        <p className="text-[13px] leading-relaxed text-stone-600">
          Avoid easy PINs like 111111 or 123456. Don't use your birthday or phone number.
        </p>

        <ErrorBox>{error}</ErrorBox>

        <div className="flex flex-col gap-3">
          <PrimaryButton type="submit" busy={busy}>
            Save my new PIN
          </PrimaryButton>
          <DarkButton type="button" onClick={onLogout}>
            Log out
          </DarkButton>
        </div>
      </form>
    </Screen>
  );
}
