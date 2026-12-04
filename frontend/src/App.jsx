
import { useEffect, useState } from 'react';

import './styles/scheduling.css';

import SchedulingLogin from './pages/scheduling/SchedulingLogin';

import LecturerScheduling from './pages/scheduling/LecturerScheduling';

import {
  getCurrentUser,
  logoutUser,
} from './services/schedulingApi';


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

        <div className="mm-page-state">

          <h2>Student portal</h2>

          <p>
            Welcome, {user.name}.
          </p>

          <p>
            Student scheduling integration
            will be available in Phase 11F.
          </p>

        </div>

      )}

      {!['student', 'lecturer'].includes(
        user.role
      ) && (

        <div className="mm-page-state">

          <h2>Access denied</h2>

          <p>
            This account cannot access
            the scheduling portal.
          </p>

        </div>

      )}

    </>
  );

}
