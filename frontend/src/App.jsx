import { useEffect, useState } from 'react';

const IDLE_TIMEOUT_MS = 10 * 60 * 1000; // 10 minutes of inactivity
const ACTIVITY_THROTTLE_MS = 15 * 1000;
import './styles/scheduling.css';
import SchedulingLogin from './pages/scheduling/SchedulingLogin';
import Portal from './portal/Portal';
import PublicSite from './portal/PublicSite';
import SignUp from './pages/auth/SignUp';
import Account from './pages/auth/Account';
import AdminPortal from './pages/admin/AdminPortal';
import AuthShell from './components/ui/AuthShell';
import Callout from './components/ui/Callout';
import { useHashRoute } from './lib/router';
import {
  getCurrentUser,
  logoutUser,
} from './services/schedulingApi';

export default function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const { path, params, hash } = useHashRoute();
  useEffect(() => { window.scrollTo(0, 0); }, [hash]);

  // ==========================================
  // RESTORE EXISTING SESSION
  // ==========================================
  useEffect(() => {
    async function restoreSession() {
      try {
        const currentUser = await getCurrentUser();
        setUser(currentUser);
      } catch (err) {
        if (err.status !== 401 && err.status !== 403) {
          setError(err.message);
        }
      } finally {
        setLoading(false);
      }
    }

    restoreSession();
  }, []);

  // ==========================================
  // AUTO-LOGOUT AFTER 10 MINUTES OF INACTIVITY
  // ==========================================
  useEffect(() => {
    if (!user) return undefined;

    let timerId = null;
    let lastActivityAt = Date.now();
    let timedOut = false;

    function triggerIdleLogout() {
      if (timedOut) return;
      timedOut = true;
      try {
        window.sessionStorage.removeItem(`mymentor-portal-notice-seen:${user.id}`);
      } catch {
        // Ignore storage errors.
      }
      logoutUser().catch(() => {});
      setUser(null);
      setShowLogoutConfirm(false);
      setError('You were signed out after 10 minutes of inactivity.');
      window.location.hash = '#login';
    }

    function scheduleTimer(delayMs) {
      if (timerId) window.clearTimeout(timerId);
      timerId = window.setTimeout(triggerIdleLogout, Math.max(0, delayMs));
    }

    function recordActivity() {
      const now = Date.now();
      if (now - lastActivityAt < ACTIVITY_THROTTLE_MS) return;
      lastActivityAt = now;
      scheduleTimer(IDLE_TIMEOUT_MS);
    }

    function handleVisibilityChange() {
      if (document.visibilityState !== 'visible') return;
      const elapsed = Date.now() - lastActivityAt;
      if (elapsed >= IDLE_TIMEOUT_MS) {
        triggerIdleLogout();
      } else {
        scheduleTimer(IDLE_TIMEOUT_MS - elapsed);
      }
    }

    scheduleTimer(IDLE_TIMEOUT_MS);
    const events = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'click'];
    events.forEach((evt) => window.addEventListener(evt, recordActivity, { passive: true }));
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      if (timerId) window.clearTimeout(timerId);
      events.forEach((evt) => window.removeEventListener(evt, recordActivity));
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [user]);

  // ==========================================
  // LOGIN
  // ==========================================
  function handleLogin(authenticatedUser) {
    setUser(authenticatedUser);
    setError('');

    window.location.hash = authenticatedUser.role === 'admin' ? '#admin-settings' : '#dashboard';
  }

  // ==========================================
  // LOGOUT
  // ==========================================
  async function handleLogout() {
    setLoggingOut(true);
    setError('');

    try {
      await logoutUser();
      setUser(null);
      window.location.hash = '';
    } catch (err) {
      setError(err.message);
    } finally {
      setLoggingOut(false);
      setShowLogoutConfirm(false);
    }
  }

  // ==========================================
  // LOADING
  // ==========================================
  if (loading) {
    return (
      <div className="mm-page-state">
        <div className="mm-spinner" />
        <p>Loading MyMentor...</p>
      </div>
    );
  }

  // ==========================================
  // PUBLIC AUTH SCREENS
  // ==========================================
  if (!user) {
    let screen;

    if (['', 'about', 'services'].includes(path)) {
      screen = <PublicSite path={path} />;
    } else if (path === 'signup') {
      screen = <SignUp />;
    } else if (path === 'verify-email') {
      screen = (
        <AuthShell
          title="No email verification needed"
          subtitle="New student accounts are reviewed by a programme administrator."
          footer={
            <a className="mm-button mm-button-secondary mm-auth-submit" href="#login">
              Back to sign in
            </a>
          }
        >
          <Callout tone="info" title="What happens next">
            After you register, an administrator will approve your account. Once approved, you
            can sign in with your username or USM email.
          </Callout>
        </AuthShell>
      );
    } else if (path === 'forgot-password' || path === 'reset-password') {
      screen = (
        <AuthShell
          title="Password help"
          subtitle="Password resets are handled by your programme administrator for now."
          footer={
            <a className="mm-button mm-button-secondary mm-auth-submit" href="#login">
              Back to sign in
            </a>
          }
        >
          <Callout tone="info" title="Contact your administrator">
            If you have forgotten your password or cannot sign in, please contact your
            programme administrator to reset your account access.
          </Callout>
        </AuthShell>
      );
    } else {
      screen = (
        <SchedulingLogin
          key={path === 'lecturer-login' ? 'lecturer' : 'student'}
          lecturer={path === 'lecturer-login'}
          onLogin={handleLogin}
        />
      );
    }

    return (
      <>
        {error && (
          <p className="mm-session-error" role="alert">
            {error}
          </p>
        )}

        {screen}
      </>
    );
  }

  // ==========================================
  // AUTHENTICATED PORTAL
  if (['student', 'lecturer'].includes(user.role)) {
    return <Portal key={user.id} {...{user,path,params,hash,error,loggingOut,handleLogout}} />;
  }
  // ==========================================
  return (
    <>
      <div className="mm-session-bar">
        <span>Signed in as {user.name}</span>

        <div className="mm-session-actions">
          <a className="mm-text-button" href="#account">
            Account
          </a>

          <button
            type="button"
            className="mm-text-button"
            onClick={() => setShowLogoutConfirm(true)}
            disabled={loggingOut}
          >
            Sign out
          </button>
        </div>
      </div>

      {showLogoutConfirm && (
        <div
          className="mm-logout-backdrop"
          onClick={() => !loggingOut && setShowLogoutConfirm(false)}
        >
          <div
            className="mm-logout-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="logout-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="logout-modal-title" className="mm-logout-title">
              Sign out
            </h3>
            <p className="mm-logout-text">
              Are you sure you want to sign out of MyMentor?
            </p>
            <div className="mm-logout-actions">
              <button
                type="button"
                className="mm-btn-no"
                onClick={() => setShowLogoutConfirm(false)}
                disabled={loggingOut}
              >
                No
              </button>
              <button
                type="button"
                className="mm-btn-yes"
                onClick={handleLogout}
                disabled={loggingOut}
              >
                {loggingOut ? 'Signing out...' : 'Yes, sign out'}
              </button>
            </div>
          </div>
        </div>
      )}

      {error && (
        <p className="mm-session-error" role="alert">
          {error}
        </p>
      )}

      {path === 'account' ? (
        <Account user={user} />
      ) : (
        <>
          {user.role === 'admin' && (
            <AdminPortal key={user.id} user={user} />
          )}

          {!['student', 'lecturer', 'admin'].includes(user.role) && (
            <div className="mm-page-state">
              <h2>Access denied</h2>
              <p>This account cannot access the portal.</p>
            </div>
          )}
        </>
      )}
    </>
  );
}