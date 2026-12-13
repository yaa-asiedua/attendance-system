// Building blocks for the admin and unit-head pages, styled like the approved Admin mockup.
import { useCallback, useEffect, useRef, useState, type ButtonHTMLAttributes, type ComponentPropsWithRef, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { X } from 'lucide-react';
import { ApiError } from '../api';

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-amber-500 text-stone-900 font-bold hover:bg-amber-400 border-transparent',
  secondary: 'bg-white text-stone-700 font-semibold border-stone-300 hover:bg-stone-50',
  danger: 'bg-white text-red-700 font-semibold border-red-200 hover:bg-red-50',
  ghost: 'bg-transparent text-stone-700 font-semibold border-transparent hover:bg-stone-100',
};

export function Btn({ variant = 'secondary', small, className = '', ...rest }: { variant?: Variant; small?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...rest}
      className={`inline-flex items-center justify-center gap-2 rounded-[10px] border text-sm transition disabled:cursor-not-allowed disabled:opacity-50 ${
        small ? 'min-h-9 px-3' : 'min-h-11 px-4'
      } ${VARIANTS[variant]} ${className}`}
    />
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-[14px] border border-stone-200 bg-white ${className}`}>{children}</section>;
}

export function PageTitle({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-[26px] font-bold">{title}</h1>
        {subtitle && <p className="text-sm text-stone-600">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2.5">{actions}</div>}
    </div>
  );
}

/** Label + input stacked, used in forms and pop-ups. */
export function TextField({ label, id, hint, ...input }: { label: string; id: string; hint?: string } & ComponentPropsWithRef<'input'>) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-stone-700">
        {label}
      </label>
      <input id={id} className="h-11 rounded-[9px] border border-stone-300 bg-white px-3 text-[15px] disabled:bg-stone-100" {...input} />
      {hint && <p className="text-xs text-stone-600">{hint}</p>}
    </div>
  );
}

export function SelectField({ label, id, children, ...select }: { label: string; id: string; children: ReactNode } & ComponentPropsWithRef<'select'>) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-stone-700">
        {label}
      </label>
      <select id={id} className="h-11 rounded-[9px] border border-stone-300 bg-white px-2.5 text-[15px]" {...select}>
        {children}
      </select>
    </div>
  );
}

/** Small inline problem message, read out by screen readers. */
export function FormError({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-[9px] border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800">
      {children}
    </p>
  );
}

/** A pop-up window in the middle of the screen. Escape or the X closes it. */
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Put the cursor in the first box; if there is none, on the close button.
    const first = ref.current?.querySelector<HTMLElement>('input, select, textarea, button:not([data-close])') ?? ref.current?.querySelector<HTMLElement>('[data-close]');
    first?.focus();
  }, []);
  // Escape closes the pop-up wherever the focus is.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/60 p-0 sm:items-center sm:p-6" onMouseDown={onClose}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        onMouseDown={(e) => e.stopPropagation()}
        className={`flex max-h-[92dvh] w-full flex-col overflow-y-auto rounded-t-2xl bg-white sm:rounded-2xl ${wide ? 'sm:max-w-xl' : 'sm:max-w-md'}`}
      >
        <div className="flex items-center justify-between gap-4 border-b border-stone-200 px-6 py-4">
          <h2 id="modal-title" className="text-lg font-bold">
            {title}
          </h2>
          <button type="button" data-close onClick={onClose} aria-label="Close" className="rounded-lg p-2 text-stone-600 hover:bg-stone-100">
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        <div className="flex flex-col gap-4 px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

/** Shows a temporary PIN once, big and clear, for the admin to pass on. */
export function TempPinNotice({ name, staffNumber, pin }: { name: string; staffNumber: string; pin: string }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-[15px] text-stone-700">
        Give this temporary PIN to <strong>{name}</strong> ({staffNumber}) in person. They will choose their own PIN the first time they log in.
      </p>
      <p className="tabular rounded-xl border-2 border-dashed border-amber-400 bg-amber-50 py-4 text-center text-[34px] font-bold tracking-[0.3em] text-stone-900">
        {pin}
      </p>
      <p className="text-sm text-stone-600">For safety this PIN is shown only once. If it gets lost, reset the PIN again.</p>
    </div>
  );
}

/**
 * Loads data for a page, with loading and error states.
 * If the login has run out, sends the person back to the login page.
 */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(load, deps);
  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setData(await run());
      setError('');
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) navigate('/?expired=1', { replace: true });
      else setError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [run, navigate]);
  useEffect(() => {
    reload();
  }, [reload]);
  return { data, error, loading, reload, setData };
}

/** Turns any error into a message for the screen. */
export const messageOf = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Please try again.');

export const ROLE_LABEL = { STAFF: 'Staff', UNIT_HEAD: 'Unit head', ADMIN: 'Admin' } as const;

