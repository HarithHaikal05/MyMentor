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
import LecturerSummaryForm from './consultation/LecturerSummaryForm';
import StudentReflectionForm from './consultation/StudentReflectionForm';
import ConsultationHistory from './consultation/ConsultationHistory';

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
  const [loggingOut, setLoggingOut] = useState(false);

  // Module 2 navigation & appointment selection state
  const [activeView, setActiveView] = useState('scheduling');
  const [appointmentId, setAppointmentId] = useState(1);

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
    setActiveView('scheduling');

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
      setActiveView('scheduling');
      window.location.hash = '';
    } catch (err) {
      setError(err.message);
    } finally {
      setLoggingOut(false);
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
  // LOGIN PAGE
  // ==========================================
  if (!user) {
    return (
      <>
        {error && (
          <p className="mm-session-error" role="alert">
            {error}
          </p>
        )}

        <SchedulingLogin onLogin={handleLogin} />
      </>
    );
  }

  // ==========================================
  // AUTHENTICATED PORTAL
  // ==========================================
  return (
    <>
      <div className="mm-session-bar">
        <span>
          Signed in as {user.name}
        </span>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveView('scheduling')}
            className={`px-3 py-1 rounded-md text-xs font-semibold transition ${
              activeView === 'scheduling'
                ? 'bg-[#4A1D7A] text-white'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            {user.role === 'admin' ? 'Admin Portal' : 'Scheduling'}
          </button>

          {user.role === 'lecturer' && (
            <button
              type="button"
              onClick={() => setActiveView('lecturer-summary')}
              className={`px-3 py-1 rounded-md text-xs font-semibold transition ${
                activeView === 'lecturer-summary'
                  ? 'bg-[#4A1D7A] text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              Consultation Summary
            </button>
          )}

          {user.role === 'student' && (
            <>
              <button
                type="button"
                onClick={() => setActiveView('history')}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition ${
                  activeView === 'history'
                    ? 'bg-[#4A1D7A] text-white'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                Consultation History
              </button>
              <button
                type="button"
                onClick={() => setActiveView('student-reflection')}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition ${
                  activeView === 'student-reflection'
                    ? 'bg-[#4A1D7A] text-white'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                Submit Reflection
              </button>
            </>
          )}
        </div>

        <button
          type="button"
          className="mm-text-button"
          onClick={handleLogout}
          disabled={loggingOut}
        >
          {loggingOut ? 'Signing out...' : 'Sign out'}
        </button>
      </div>

      {error && (
        <p className="mm-session-error" role="alert">
          {error}
        </p>
      )}

      {/* Module 1 & Module 4: Scheduling & Admin Views */}
      {activeView === 'scheduling' && user.role === 'lecturer' && (
        <LecturerScheduling
          key={user.id}
          user={user}
        />
      )}

      {activeView === 'scheduling' && user.role === 'student' && (
        <StudentScheduling
          key={user.id}
          user={user}
        />
      )}

      {activeView === 'scheduling' && user.role === 'admin' && (
        <AdminPortal
          key={user.id}
          user={user}
        />
      )}

      {activeView === 'scheduling' && !['student', 'lecturer', 'admin'].includes(user.role) && (
        <div className="mm-page-state">
          <h2>Access denied</h2>
          <p>
            This account cannot access the portal.
          </p>
        </div>
      )}

      {/* Module 2: Post-Consultation Views */}
      {activeView !== 'scheduling' && (
        <div className="min-h-screen bg-[#F7F6FA] py-8 px-4">
          <div className="max-w-4xl mx-auto mb-4 flex items-center justify-end gap-2 text-sm">
            <label htmlFor="appointmentIdInput" className="text-gray-600 font-medium">
              Appointment ID:
            </label>
            <input
              id="appointmentIdInput"
              type="number"
              min={1}
              value={appointmentId}
              onChange={(e) => setAppointmentId(Number(e.target.value))}
              className="w-20 bg-white border border-gray-300 rounded-lg px-2.5 py-1"
            />
          </div>

          {activeView === 'lecturer-summary' && user.role === 'lecturer' && (
            <LecturerSummaryForm
              appointmentId={appointmentId}
              onSubmitted={() => setActiveView('scheduling')}
            />
          )}

          {activeView === 'history' && user.role === 'student' && (
            <ConsultationHistory
              onSelectRecord={(id) => {
                setAppointmentId(id);
                setActiveView('student-reflection');
              }}
            />
          )}

          {activeView === 'student-reflection' && user.role === 'student' && (
            <StudentReflectionForm
              appointmentId={appointmentId}
              onSubmitted={() => setActiveView('history')}
            />
          )}
        </div>
      )}
    </>
  );
}