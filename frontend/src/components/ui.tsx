// Small shared building blocks, styled like the approved mockups.
import type { ButtonHTMLAttributes, ComponentPropsWithRef, ReactNode } from 'react';
import { AlertCircle, Info } from 'lucide-react';

/** Full-height phone-width column. On a computer it sits in the middle of the screen. */
export function Screen({ children }: { children: ReactNode }) {
  return <div className="mx-auto flex min-h-dvh w-full max-w-[440px] flex-col bg-stone-100">{children}</div>;
}

export function Field({ label, id, ...input }: { label: string; id: string } & ComponentPropsWithRef<'input'>) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-semibold text-stone-700">
        {label}
      </label>
      <input
        id={id}
        className="h-[52px] rounded-xl border border-stone-300 bg-white px-4 text-[17px] font-medium text-stone-900 placeholder:font-normal placeholder:text-stone-400"
        {...input}
      />
    </div>
  );
}

export function PrimaryButton({ children, busy, ...rest }: { children: ReactNode; busy?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...rest}
      disabled={busy || rest.disabled}
      className="flex h-14 items-center justify-center rounded-xl bg-amber-500 text-[17px] font-bold text-stone-900 transition hover:bg-amber-400 active:bg-amber-600 disabled:opacity-60"
    >
      {busy ? 'Please wait…' : children}
    </button>
  );
}

export function DarkButton({ children, ...rest }: { children: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...rest}
      className="flex h-14 items-center justify-center rounded-xl bg-stone-800 text-[17px] font-semibold text-stone-50 transition hover:bg-stone-700 disabled:opacity-60"
    >
      {children}
    </button>
  );
}

/** Red box for problems. Read out by screen readers when it appears. */
export function ErrorBox({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <div role="alert" className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3.5">
      <AlertCircle className="mt-0.5 size-5 shrink-0 text-red-700" aria-hidden="true" />
      <p className="text-sm leading-relaxed text-red-800">{children}</p>
    </div>
  );
}

/** Amber box for helpful notes, as in the mockups. */
export function NoteBox({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-100 px-4 py-3.5">
      <Info className="mt-0.5 size-5 shrink-0 text-amber-800" aria-hidden="true" />
      <p className="text-sm leading-relaxed text-amber-900">{children}</p>
    </div>
  );
}

export function Avatar({ initials }: { initials: string }) {
  return (
    <div
      className="flex size-[60px] shrink-0 items-center justify-center rounded-full bg-amber-500 text-[22px] font-bold text-stone-900"
      aria-hidden="true"
    >
      {initials}
    </div>
  );
}
