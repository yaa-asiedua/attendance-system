import type { AttendanceStatus } from '../api';

// Agreed status colours: green = Present, orange = Late, red = Absent, gray = Not Recorded,
// blue = Clocked Out, purple = On Leave / Holiday.
export type PillKind = AttendanceStatus | 'NOT_RECORDED' | 'CLOCKED_OUT';

const STYLES: Record<PillKind, { label: string; pill: string; dot: string }> = {
  PRESENT: { label: 'Present', pill: 'bg-green-100 text-green-800', dot: 'bg-green-600' },
  LATE: { label: 'Late', pill: 'bg-orange-100 text-orange-800', dot: 'bg-orange-600' },
  ABSENT: { label: 'Absent', pill: 'bg-red-100 text-red-800', dot: 'bg-red-600' },
  NOT_RECORDED: { label: 'Not recorded', pill: 'bg-gray-100 text-gray-700', dot: 'bg-gray-500' },
  CLOCKED_OUT: { label: 'Clocked out', pill: 'bg-blue-100 text-blue-800', dot: 'bg-blue-600' },
  ON_LEAVE: { label: 'On Leave', pill: 'bg-violet-100 text-violet-800', dot: 'bg-violet-600' },
  HOLIDAY: { label: 'Holiday', pill: 'bg-violet-100 text-violet-800', dot: 'bg-violet-600' },
};

export const statusLabel = (kind: PillKind) => STYLES[kind].label;

export function StatusPill({ kind, label, dot = false, size = 'sm' }: { kind: PillKind; label?: string; dot?: boolean; size?: 'sm' | 'md' }) {
  const s = STYLES[kind];
  const sizing = size === 'md' ? 'px-3 py-1.5 text-[13px]' : 'px-2.5 py-1 text-xs';
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full font-semibold ${sizing} ${s.pill}`}>
      {dot && <span className={`size-2 rounded-full ${s.dot}`} aria-hidden="true" />}
      {label ?? s.label}
    </span>
  );
}
