import { useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useNavigate, useSearchParams } from 'react-router';
import { api, type ClockResult, type User } from './api';
import { Login } from './screens/Login';
import { ChangePin } from './screens/ChangePin';
import { Clock } from './screens/Clock';
import { Confirmation } from './screens/Confirmation';
import { ManagerApp } from './manager/ManagerApp';
import { Screen } from './components/ui';

/** Which page is showing. The staff flow: login → (choose PIN) → clock → confirmation → back to login. */
type View =
  | { name: 'loading' }
  | { name: 'login'; notice?: string }
  | { name: 'changePin'; user: User }
  | { name: 'clock' }
  | { name: 'confirmation'; result: ClockResult }
  | { name: 'toAdmin' };

const EXPIRED = 'For your security you were logged out. Please log in again.';

/** Two areas: /admin for the admin and unit heads' dashboards, and everything else for clocking in and out. */
export function App() {
  return (
    <Routes>
      <Route path="/admin/*" element={<ManagerApp />} />
      <Route path="*" element={<StaffFlow />} />
    </Routes>
  );
}

function StaffFlow() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  // Where to go after logging in: someone sent here from a dashboard page goes back to that page.
  const next = params.get('next');
  const adminPath = next && /^\/admin(\/[a-z-]*)?$/.test(next) ? next : '/admin';
  const wantsAdmin = !!next && adminPath === next;
  const viewFor = useCallback(
    (user: User): View =>
      user.mustChangePin
        ? { name: 'changePin', user }
        : user.role === 'ADMIN' || (user.role === 'UNIT_HEAD' && wantsAdmin)
          ? { name: 'toAdmin' }
          : { name: 'clock' },
    [wantsAdmin]
  );
  const [view, setView] = useState<View>({ name: 'loading' });
  const [isUnitHead, setIsUnitHead] = useState(false);

  // Opening the page: if still logged in (e.g. page refreshed), carry on; otherwise show login.
  useEffect(() => {
    api
      .me()
      .then(({ user }) => {
        setIsUnitHead(user.role === 'UNIT_HEAD');
        setView(viewFor(user));
      })
      .catch(() => setView({ name: 'login', notice: params.get('expired') ? EXPIRED : undefined }));
    // Only when the page first opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Clear ?expired / ?next from the address once used, so a refresh doesn't repeat them.
  useEffect(() => {
    if (view.name === 'clock' && params.toString()) navigate('/', { replace: true });
  }, [view.name, params, navigate]);

  const toLogin = useCallback((notice?: string) => setView({ name: 'login', notice }), []);
  const logout = useCallback(async () => {
    await api.logout().catch(() => {});
    toLogin();
  }, [toLogin]);
  const afterPinChange = useCallback(async () => {
    try {
      const { user } = await api.me();
      setView(viewFor(user));
    } catch {
      toLogin('Your new PIN is saved. Please log in with it.');
    }
  }, [toLogin]);

  switch (view.name) {
    case 'loading':
      return (
        <Screen>
          <div className="flex flex-1 items-center justify-center text-stone-600">Loading…</div>
        </Screen>
      );
    case 'login':
      return (
        <Login
          key={view.notice ?? ''}
          notice={view.notice}
          onLoggedIn={(user) => {
            setIsUnitHead(user.role === 'UNIT_HEAD');
            setView(viewFor(user));
          }}
        />
      );
    case 'changePin':
      return <ChangePin user={view.user} onDone={afterPinChange} onLogout={logout} />;
    case 'clock':
      return <Clock dashboardLink={isUnitHead} onClocked={(result) => setView({ name: 'confirmation', result })} onSessionEnded={toLogin} onLogout={logout} />;
    case 'confirmation':
      return <Confirmation result={view.result} onFinish={() => toLogin()} />;
    case 'toAdmin':
      return <Navigate to={adminPath} replace />;
  }
}
