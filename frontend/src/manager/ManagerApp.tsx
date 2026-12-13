import { useEffect, useState } from 'react';
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router';
import { CalendarDays, Clock3, LayoutDashboard, LogOut, Menu, QrCode, Settings as SettingsIcon, Building2, Users, Fingerprint, FileSpreadsheet, Mail, ShieldCheck } from 'lucide-react';
import { api, type User } from '../api';
import { DashboardPage } from './DashboardPage';
import { StaffPage } from './StaffPage';
import { UnitsPage } from './UnitsPage';
import { LeavePage } from './LeavePage';
import { QrPage } from './QrPage';
import { SettingsPage } from './SettingsPage';
import { ReportsPage } from './ReportsPage';
import { EmailsPage } from './EmailsPage';
import { ActivityPage } from './ActivityPage';

/** The admin / unit-head area: checks who is logged in, then shows the menu and the chosen page. */
export function ManagerApp() {
  const [user, setUser] = useState<User | null>(null);
  const navigate = useNavigate();
  const { pathname } = useLocation();

  useEffect(() => {
    api
      .me()
      .then(({ user }) => {
        // Staff, and anyone who still has to choose a PIN, belong on the normal page.
        if (user.role === 'STAFF' || user.mustChangePin) navigate('/', { replace: true });
        else setUser(user);
      })
      .catch(() => navigate(`/?next=${encodeURIComponent(pathname)}`, { replace: true }));
    // Only when the area first opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate]);

  if (!user) return <div className="flex min-h-dvh items-center justify-center text-stone-600">Loading…</div>;
  const isAdmin = user.role === 'ADMIN';

  return (
    <Layout user={user}>
      <Routes>
        <Route index element={<DashboardPage user={user} />} />
        <Route path="staff" element={<StaffPage user={user} />} />
        <Route path="reports" element={<ReportsPage user={user} />} />
        <Route path="leave" element={<LeavePage user={user} />} />
        {isAdmin && <Route path="departments" element={<UnitsPage />} />}
        {isAdmin && <Route path="emails" element={<EmailsPage />} />}
        {isAdmin && <Route path="activity" element={<ActivityPage />} />}
        {isAdmin && <Route path="qr" element={<QrPage />} />}
        {isAdmin && <Route path="settings" element={<SettingsPage />} />}
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    </Layout>
  );
}

function Layout({ user, children }: { user: User; children: React.ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => setMenuOpen(false), [location.pathname]);

  const isAdmin = user.role === 'ADMIN';
  const items = [
    { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/admin/staff', label: isAdmin ? 'Staff Members' : 'My unit', icon: Users },
    ...(isAdmin ? [{ to: '/admin/departments', label: 'Departments', icon: Building2 }] : []),
    { to: '/admin/reports', label: 'Reports', icon: FileSpreadsheet },
    { to: '/admin/leave', label: 'Leave & Holidays', icon: CalendarDays },
    ...(isAdmin
      ? [
          { to: '/admin/emails', label: 'Emails', icon: Mail },
          { to: '/admin/activity', label: 'Activity', icon: ShieldCheck },
          { to: '/admin/qr', label: 'QR Code', icon: QrCode },
          { to: '/admin/settings', label: 'Settings', icon: SettingsIcon },
        ]
      : []),
  ];

  async function logout() {
    await api.logout().catch(() => {});
    navigate('/', { replace: true });
  }

  const nav = (
    <nav aria-label="Main" className="flex flex-col gap-1">
      {items.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) =>
            `flex min-h-10 items-center gap-2.5 rounded-lg px-3 text-sm font-medium ${
              isActive ? 'bg-amber-500 font-semibold text-stone-900' : 'text-stone-300 hover:bg-stone-700 hover:text-stone-50'
            }`
          }
        >
          <Icon className="size-[18px]" aria-hidden="true" />
          {label}
        </NavLink>
      ))}
      {!isAdmin && (
        // Unit heads clock in and out like everyone else.
        <a href="/" className="mt-3 flex min-h-10 items-center gap-2.5 rounded-lg border border-stone-600 px-3 text-sm font-semibold text-amber-300 hover:bg-stone-700">
          <Fingerprint className="size-[18px]" aria-hidden="true" />
          Clock in / out
        </a>
      )}
    </nav>
  );

  const who = (
    <div className="flex flex-col gap-3 border-t border-stone-700 pt-4">
      <div className="flex flex-col px-3">
        <span className="text-sm font-semibold text-stone-100">{user.fullName}</span>
        <span className="text-xs text-stone-400">
          {isAdmin ? 'Administrator' : `Unit head · ${user.unitName ?? 'No department'}`}
        </span>
      </div>
      <button type="button" onClick={logout} className="flex min-h-10 items-center gap-2.5 rounded-lg px-3 text-sm font-medium text-stone-300 hover:bg-stone-700 hover:text-white">
        <LogOut className="size-[18px]" aria-hidden="true" />
        Log out
      </button>
    </div>
  );

  const brand = (
    <div className="flex items-center gap-2.5">
      <div className="flex size-[34px] items-center justify-center rounded-[9px] bg-amber-500">
        <Clock3 className="size-5 text-stone-900" strokeWidth={2.2} aria-hidden="true" />
      </div>
      <div className="flex flex-col">
        <span className="text-[15px] font-bold text-stone-50">Unit Attendance</span>
        <span className="text-xs text-stone-400">{isAdmin ? 'Administrator' : 'Unit head'}</span>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-stone-100 lg:flex">
      {/* Computer: fixed side menu */}
      <aside className="print:hidden sticky top-0 hidden h-dvh w-[232px] shrink-0 flex-col gap-6 bg-stone-800 px-3.5 py-6 lg:flex">
        <div className="px-2.5">{brand}</div>
        <div className="flex-1 overflow-y-auto">{nav}</div>
        {who}
      </aside>

      {/* Phone / tablet: top bar with a menu button */}
      <header className="sticky top-0 z-40 bg-stone-800 lg:hidden print:hidden">
        <div className="flex items-center justify-between px-4 py-3">
          {brand}
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            className="flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-stone-100 hover:bg-stone-700"
          >
            <Menu className="size-5" aria-hidden="true" />
            Menu
          </button>
        </div>
        {menuOpen && (
          <div id="mobile-menu" className="flex flex-col gap-4 border-t border-stone-700 px-3.5 pt-3 pb-5">
            {nav}
            {who}
          </div>
        )}
      </header>

      <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 sm:py-7">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-6">{children}</div>
      </main>
    </div>
  );
}
