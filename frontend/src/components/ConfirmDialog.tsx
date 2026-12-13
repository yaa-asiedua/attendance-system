import { useEffect, useRef, type ReactNode } from 'react';

/** A simple "Are you sure?" pop-up that slides up from the bottom of the phone screen. */
export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
}: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Focus the safe choice first.
    cancelRef.current?.focus();
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/60 sm:items-center" onClick={onCancel}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-body"
        className="flex w-full max-w-[440px] flex-col gap-5 rounded-t-3xl bg-white px-6 pt-7 pb-8 sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === 'Escape' && onCancel()}
      >
        <h2 id="confirm-title" className="text-xl font-bold text-stone-900">
          {title}
        </h2>
        <div id="confirm-body" className="text-[15px] leading-relaxed text-stone-700">
          {children}
        </div>
        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={onConfirm}
            className="flex h-14 items-center justify-center rounded-xl bg-stone-800 text-[17px] font-semibold text-stone-50 hover:bg-stone-700"
          >
            {confirmLabel}
          </button>
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            className="flex h-14 items-center justify-center rounded-xl border border-stone-300 bg-white text-[17px] font-semibold text-stone-800 hover:bg-stone-50"
          >
            {cancelLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
