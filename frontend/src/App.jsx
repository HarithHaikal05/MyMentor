import { useEffect, useState } from 'react';

import './styles/scheduling.css';

import SchedulingLayout from './components/scheduling/SchedulingLayout';
import SchedulingLogin from './pages/scheduling/SchedulingLogin';
import LecturerScheduling from './pages/scheduling/LecturerScheduling';
import StudentScheduling from './pages/scheduling/StudentScheduling';
import {
  AdminSemesterSettings,
  AdminEscalations,
} from './modules/notifications/Module4App';

import {
  getCurrentUser,
  logoutUser,
} from './services/schedulingApi';


function AdminPortal({ user }) {
  const [page, setPage] = useState(() =>
    window.location.hash === '#admin-escalations'
      ? 'escalations'
      : 'settings'
  );

  const navigation = [
    {
      label: 'Settings',
      href: '#admin-settings',
    },
    {
      label: 'Escalations',
      href: '#admin-escalations',
    },
  ];

  useEffect(() => {
    function handleHashChange() {
      setPage(
        window.location.hash === '#admin-escalations'
          ? 'escalations'
          : 'settings'
      );
    }

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  if (page === 'escalations') {
    return (
      <SchedulingLayout
        role="admin"
        userName={user.name}
        activePage="Escalations"
        title="Escalations"
        description="Review consultation cases and check the status of escalation notices."
        navigation={navigation}
      >
        <div className="m4-embedded">
          <AdminEscalations />
        </div>
      </SchedulingLayout>
    );
  }

  return (
    <SchedulingLayout
      role="admin"
      userName={user.name}
      activePage="Settings"
      title="Semester settings"
      description="Set semester dates, consultation requirements and reminder deadlines."
      navigation={navigation}
    >
      <div className="m4-embedded">
        <AdminSemesterSettings />
      </div>
    </SchedulingLayout>
  );
}


export default function App() {

  const [user, setUser] = useState(null);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState('');

  const [loggingOut, setLoggingOut] =
    useState(false);


  // =====================================
  // RESTORE EXISTING SESSION
  // =====================================

  useEffect(() => {

    async function restoreSession() {

      try {

        const currentUser =
          await getCurrentUser();

        setUser(currentUser);

      } catch (err) {

        if (
          err.status !== 401 &&
          err.status !== 403
        ) {

          setError(err.message);

        }

      } finally {

        setLoading(false);

      }

    }

    restoreSession();

  }, []);


  // =====================================
  // LOGIN
  // =====================================

  function handleLogin(authenticatedUser) {

    setUser(authenticatedUser);

    setError('');

    if (
      authenticatedUser.role === 'lecturer'
    ) {

      window.location.hash =
        '#availability';

    } else if (
      authenticatedUser.role === 'admin'
    ) {

      window.location.hash =
        '#admin-settings';

    } else {

      window.location.hash =
        '#appointments';

    }

  }


  // =====================================
  // LOGOUT
  // =====================================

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

    }

  }


  // =====================================
  // LOADING
  // =====================================

  if (loading) {

    return (
      <div className="mm-page-state">

        <div className="mm-spinner" />

        <p>Loading MyMentor...</p>

      </div>
    );

  }


  // =====================================
  // LOGIN PAGE
  // =====================================

  if (!user) {

    return (
      <>
        {error && (
          <p
            className="mm-session-error"
            role="alert"
          >
            {error}
          </p>
        )}

        <SchedulingLogin
          onLogin={handleLogin}
        />
      </>
    );

  }


  // =====================================
  // AUTHENTICATED PORTAL
  // =====================================

  return (
    <>

      <div className="mm-session-bar">

        <span>
          Signed in as {user.name}
        </span>

        <button
          type="button"
          className="mm-text-button"
          onClick={handleLogout}
          disabled={loggingOut}
        >
          {loggingOut
            ? 'Signing out...'
            : 'Sign out'}
        </button>

      </div>

      {error && (
        <p
          className="mm-session-error"
          role="alert"
        >
          {error}
        </p>
      )}

      {user.role === 'lecturer' && (

        <LecturerScheduling
          key={user.id}
          user={user}
        />

      )}

      {user.role === 'student' && (

        <StudentScheduling
          key={user.id}
          user={user}
        />

      )}

      {user.role === 'admin' && (

        <AdminPortal
          key={user.id}
          user={user}
        />

      )}

      {!['student', 'lecturer', 'admin'].includes(
        user.role
      ) && (

        <div className="mm-page-state">

          <h2>Access denied</h2>

          <p>
            This account cannot access
            the portal.
          </p>

        </div>

      )}

    </>
  );

}