// Talking to the server. Everything goes to /api on the same website, and the login cookie is sent automatically.

export type Role = 'STAFF' | 'UNIT_HEAD' | 'ADMIN';
export type AttendanceStatus = 'PRESENT' | 'LATE' | 'ABSENT' | 'ON_LEAVE' | 'HOLIDAY';
export type NextAction = 'CLOCK_IN' | 'CLOCK_OUT' | 'DONE' | 'CLOCK_OUT_CLOSED';

export interface User {
  id: string;
  staffNumber: string;
  fullName: string;
  initials: string;
  role: Role;
  unitId: string | null;
  unitName: string | null;
  mustChangePin: boolean;
}

export interface Person {
  fullName: string;
  initials: string;
  staffNumber: string;
  unitName: string | null;
}

export interface RecentDay {
  date: string;
  status: AttendanceStatus;
  clockIn: string | null;
  clockOut: string | null;
  workedLabel: string | null;
}

export interface ClockState {
  person: Person;
  date: string;
  now: string;
  timezone: string;
  nextAction: NextAction;
  minutesSinceClockIn: number | null;
  clockOutCutoff: string;
  clockIn: string | null;
  clockOut: string | null;
  status: AttendanceStatus | null;
  workedMinutes: number | null;
  workedLabel: string | null;
  notice: string | null;
  recent: RecentDay[];
}

export interface ClockResult {
  person: Person;
  action: 'CLOCKED_IN' | 'CLOCKED_OUT';
  date: string;
  time: string;
  clockIn: string;
  status: AttendanceStatus;
  workedMinutes: number | null;
  workedLabel: string | null;
  message: string;
  loggedOut: boolean;
  autoLogoutSeconds: number;
}

/** An error from the server, with a message that is safe to show. */
export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the attendance system. Check your Wi-Fi or data connection and try again.', 'OFFLINE');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error || 'Something went wrong. Please try again.', data.code);
  return data as T;
}

export const api = {
  info: () => request<{ bankName: string }>('GET', '/public/info'),
  me: () => request<{ user: User }>('GET', '/auth/me'),
  login: (staffNumber: string, pin: string) => request<{ user: User }>('POST', '/auth/login', { staffNumber, pin }),
  logout: () => request<{ ok: true }>('POST', '/auth/logout'),
  changePin: (currentPin: string, newPin: string) => request<{ ok: true }>('POST', '/auth/change-pin', { currentPin, newPin }),
  clockState: () => request<ClockState>('GET', '/clock'),
  clock: (expected: 'CLOCK_IN' | 'CLOCK_OUT') => request<ClockResult>('POST', '/clock', { expected }),
};

// ---------- Dashboards (admin and unit heads) ----------

export type DayStatus = 'PRESENT' | 'LATE' | 'CLOCKED_OUT' | 'NOT_RECORDED' | 'ABSENT' | 'ON_LEAVE' | 'HOLIDAY';

export interface DayRow {
  staffId: string;
  staffNumber: string;
  fullName: string;
  initials: string;
  role: Role;
  unitId: string | null;
  unitName: string | null;
  status: DayStatus;
  arrival: 'PRESENT' | 'LATE' | null;
  clockIn: string | null;
  clockOut: string | null;
  workedMinutes: number | null;
  workedLabel: string | null;
  /** Corrected by the admin: the reason given. */
  correction: string | null;
}

export interface Dashboard {
  date: string;
  today: string;
  unitId: string | null;
  unitName: string | null;
  workingDay: boolean;
  holidayName: string | null;
  counts: { total: number; present: number; late: number; clockedOut: number; notRecorded: number; absent: number; onLeave: number; holiday: number };
  rows: DayRow[];
  trend: { date: string; clockedIn: number; total: number; percent: number }[];
  activity: { fullName: string; action: 'CLOCK_IN' | 'CLOCK_OUT'; time: string; status: AttendanceStatus }[];
  settings: { lateThreshold: string; morningReportTime: string; closingReportTime: string; timezone: string };
}

export interface Unit {
  id: string;
  name: string;
  activeStaff: number;
  heads: string[];
}

export interface StaffMember {
  id: string;
  staffNumber: string;
  fullName: string;
  email: string | null;
  role: Role;
  unitId: string | null;
  unitName: string | null;
  isActive: boolean;
  mustChangePin: boolean;
  locked: boolean;
  lastLoginAt: string | null;
  initials: string;
}

export interface StaffInput {
  staffNumber: string;
  fullName: string;
  email: string;
  role: Role;
  unitId: string | null;
  isActive?: boolean;
}

export interface LeaveEntry {
  id: string;
  staffId: string;
  fullName: string;
  staffNumber: string;
  unitName: string | null;
  startDate: string;
  endDate: string;
  reason: string | null;
  approvedBy: string | null;
}

export interface Holiday {
  id: string;
  date: string;
  name: string;
}

export interface Settings {
  bankName: string;
  timezone: string;
  lateThreshold: string;
  referenceStart: string;
  referenceEnd: string;
  clockOutCutoff: string;
  morningReportTime: string;
  closingReportTime: string;
  reportDays: string[];
  autoLogoutSeconds: number;
}

export interface ReportPersonDay {
  status: DayStatus;
  arrival: 'PRESENT' | 'LATE' | null;
  clockIn: string | null;
  clockOut: string | null;
  workedMinutes: number | null;
  correction?: string | null;
}

export type AuditCategory = 'SECURITY' | 'CLOCK' | 'ADMIN' | 'EMAIL';
export interface AuditEntry {
  id: string;
  date: string;
  time: string;
  category: AuditCategory;
  action: string;
  actorName: string;
  targetName: string | null;
  summary: string;
  details: { changes?: { field: string; from: string | null; to: string | null }[]; reason?: string } | null;
  ip: string | null;
  device: string | null;
}
export interface AuditPage {
  from: string;
  to: string;
  entries: AuditEntry[];
  nextBefore: string | null;
  warnings: { failedLoginsToday: number; unknownIdsToday: number; locksThisWeek: number; lockedNow: { id: string; name: string; until: string }[] };
}

export interface Report {
  from: string;
  to: string;
  unitId: string | null;
  unitName: string | null;
  generatedAt: string;
  days: { date: string; weekday: string; working: boolean; holidayName: string | null; over: boolean }[];
  people: {
    staffId: string;
    staffNumber: string;
    fullName: string;
    role: Role;
    unitName: string | null;
    days: Record<string, ReportPersonDay>;
    summary: {
      workingDays: number;
      present: number;
      late: number;
      absent: number;
      onLeave: number;
      notRecorded: number;
      extraDays: number;
      attendanceRate: number | null;
      totalMinutes: number;
      totalLabel: string;
      averageArrival: string | null;
    };
  }[];
  totals: { people: number; workingDays: number; present: number; late: number; absent: number; onLeave: number; attendanceRate: number | null; totalMinutes: number };
}

export type EmailStatus = 'SENDING' | 'SENT' | 'SAVED' | 'FAILED' | 'SKIPPED';
export interface EmailLogEntry {
  id: string;
  kind: 'MORNING' | 'CLOSING';
  date: string;
  unitName: string;
  status: EmailStatus;
  recipients: string[];
  subject: string;
  attempts: number;
  lastError: string | null;
  nextAttemptAt: string | null;
  sentAt: string | null;
  resent: boolean;
  canView: boolean;
}
export interface EmailOverview {
  mode: 'smtp' | 'preview';
  from: string;
  retries: number;
  retryMinutes: number;
  morningReportTime: string;
  closingReportTime: string;
  reportDays: string[];
  log: EmailLogEntry[];
}
export interface Recipients {
  recipients: { id: string; name: string; email: string; unitId: string | null; unitName: string | null }[];
  perUnit: { unitId: string; unitName: string; heads: { fullName: string; email: string | null }[]; sendTo: string[] }[];
}

const qs = (params: Record<string, string | undefined | null>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : '';
};

export const manager = {
  dashboard: (date?: string, unitId?: string | null) => request<Dashboard>('GET', `/dashboard${qs({ date, unitId })}`),

  units: () => request<{ units: Unit[] }>('GET', '/units'),
  addUnit: (name: string) => request<unknown>('POST', '/units', { name }),
  renameUnit: (id: string, name: string) => request<unknown>('PATCH', `/units/${id}`, { name }),
  deleteUnit: (id: string) => request<unknown>('DELETE', `/units/${id}`),

  staff: (unitId?: string) => request<{ staff: StaffMember[] }>('GET', `/staff${qs({ unitId })}`),
  addStaff: (s: StaffInput) => request<{ staff: StaffMember; tempPin: string }>('POST', '/staff', s),
  updateStaff: (id: string, s: Partial<StaffInput>) => request<{ staff: StaffMember }>('PATCH', `/staff/${id}`, s),
  resetPin: (id: string) => request<{ staffNumber: string; fullName: string; tempPin: string }>('POST', `/staff/${id}/reset-pin`),
  unlock: (id: string) => request<unknown>('POST', `/staff/${id}/unlock`),

  leave: (from?: string, to?: string) => request<{ leave: LeaveEntry[] }>('GET', `/leave${qs({ from, to })}`),
  addLeave: (l: { staffId: string; startDate: string; endDate: string; reason: string }) => request<unknown>('POST', '/leave', l),
  deleteLeave: (id: string) => request<unknown>('DELETE', `/leave/${id}`),

  holidays: (year: number) => request<{ holidays: Holiday[] }>('GET', `/holidays?year=${year}`),
  addHoliday: (date: string, name: string) => request<unknown>('POST', '/holidays', { date, name }),
  deleteHoliday: (id: string) => request<unknown>('DELETE', `/holidays/${id}`),

  report: (from: string, to: string, unitId?: string | null) => request<Report>('GET', `/reports${qs({ from, to, unitId })}`),
  /** A link that downloads the report file (the login cookie goes with it). */
  reportFileUrl: (kind: 'excel' | 'pdf', from: string, to: string, unitId?: string | null) => `/api/reports/${kind}${qs({ from, to, unitId })}`,

  emails: () => request<EmailOverview>('GET', '/emails'),
  resendEmail: (id: string) => request<{ status: EmailStatus; lastError: string | null }>('POST', `/emails/${id}/resend`),
  emailViewUrl: (id: string) => `/api/emails/${id}/view`,
  emailSampleUrl: (kind: 'MORNING' | 'CLOSING', unitId: string) => `/api/emails/sample${qs({ kind, unitId })}`,
  recipients: () => request<Recipients>('GET', '/emails/recipients'),
  addRecipient: (r: { name: string; email: string; unitId: string | null }) => request<unknown>('POST', '/emails/recipients', r),
  deleteRecipient: (id: string) => request<unknown>('DELETE', `/emails/recipients/${id}`),

  correctRecord: (c: { staffId: string; date: string; clockIn: string | null; clockOut: string | null; reason: string }) =>
    request<{ record: { status: AttendanceStatus; clockIn: string | null; clockOut: string | null; workedLabel: string | null } | null }>('PUT', '/attendance', c),
  audit: (p: { from?: string; to?: string; category?: string; q?: string; before?: string }) => request<AuditPage>('GET', `/audit${qs(p)}`),

  settings: () => request<{ settings: Settings }>('GET', '/settings'),
  saveSettings: (s: Partial<Settings>) => request<{ settings: Settings }>('PATCH', '/settings', s),
};
