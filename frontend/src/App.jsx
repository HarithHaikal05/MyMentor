import { useEffect, useState } from 'react';
import './styles/scheduling.css';
import SchedulingLayout from './components/scheduling/SchedulingLayout';
import SchedulingLogin from './pages/scheduling/SchedulingLogin';
import LecturerScheduling from './pages/scheduling/LecturerScheduling';
import StudentScheduling from './pages/scheduling/StudentScheduling';
import SignUp from './pages/auth/SignUp';
import Account from './pages/auth/Account';
import AuthShell from './components/ui/AuthShell';
import Callout from './components/ui/Callout';
import { useHashRoute } from './lib/router';
import {
  AdminSemesterSettings,
  AdminEscalations,
} from './modules/notifications/Module4App';
import {
  AdminAnalytics,
  AdminProgramSetup,
} from './pages/admin/AdminPortalViews';
import {
  getCurrentUser,
  logoutUser,
} from './services/schedulingApi';

const ADMIN_PAGES = {
  '#admin-escalations': {
    key: 'escalations',
    activePage: 'Escalations',
    title: 'Escalations',
    description: 'Review consultation cases and check the status of escalation notices.',
  },
  '#admin-users': {
    key: 'users',
    activePage: 'Program setup',
    title: 'Program setup',
    description: 'Manage mentor assignments and monitor student and advisor activity.',
  },
  '#admin-analytics': {
    key: 'analytics',
    activePage: 'Analytics',
    title: 'Program analytics',
    description: 'Review school-wide consultation activity and recent student feedback.',
  },
  '#admin-settings': {
    key: 'settings',
    activePage: 'Settings',
    title: 'Semester settings',
    description: 'Set semester dates, consultation requirements and reminder deadlines.',
  },
};

function getAdminPageKey() {
  return ADMIN_PAGES[window.location.hash]?.key || 'settings';
}

function AdminPortal({ user }) {
  const [page, setPage] = useState(getAdminPageKey);

  const navigation = [
    {
      label: 'Settings',
      href: '#admin-settings',
    },
    {
      label: 'Program setup',
      href: '#admin-users',
    },
    {
      label: 'Analytics',
      href: '#admin-analytics',
    },
    {
      label: 'Escalations',
      href: '#admin-escalations',
    },
  ];

  useEffect(() => {
    function handleHashChange() {
      setPage(getAdminPageKey());
    }

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const currentMeta =
    Object.values(ADMIN_PAGES).find((item) => item.key === page) ||
    ADMIN_PAGES['#admin-settings'];

  return (
    <SchedulingLayout
      role="admin"
      userName={user.name}
      activePage={currentMeta.activePage}
      title={currentMeta.title}
      description={currentMeta.description}
      navigation={navigation}
    >
      {page === 'users' && <AdminProgramSetup />}
      {page === 'analytics' && <AdminAnalytics />}
      {page === 'escalations' && (
        <div className="m4-embedded">
          <AdminEscalations />
        </div>
      )}
      {page === 'settings' && (
        <div className="m4-embedded">
          <AdminSemesterSettings />
        </div>
      )}
    </SchedulingLayout>
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const { path } = useHashRoute();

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
  // LOGIN
  // ==========================================
  function handleLogin(authenticatedUser) {
    setUser(authenticatedUser);
    setError('');

    if (authenticatedUser.role === 'lecturer') {
      window.location.hash = '#availability';
    } else if (authenticatedUser.role === 'admin') {
      window.location.hash = '#admin-settings';
    } else {
      window.location.hash = '#appointments';
    }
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

    if (path === 'signup') {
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
      screen = <SchedulingLogin onLogin={handleLogin} />;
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
          {user.role === 'lecturer' && (
            <LecturerScheduling key={user.id} user={user} />
          )}

          {user.role === 'student' && (
            <StudentScheduling key={user.id} user={user} />
          )}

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