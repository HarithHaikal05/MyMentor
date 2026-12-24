import { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  CalendarDays,
  BookOpen,
  UserRound,
  Bell,
  LogOut,
  Users,
  Clock,
  ChartColumn,
} from 'lucide-react';
import { initials } from '../lib/format';
import logo from '../assets/mymentor-logo.png';
import { loadPortal } from './data';
import Pages from './Pages';
import './campus.css';

const home = ['dashboard', 'Dashboard', LayoutDashboard];
const dates = ['appointments', 'Appointments', CalendarDays];
const faculty = [
  home,
  ['students', 'My students', Users],
  dates,
  ['availability', 'Availability', Clock],
  ['records', 'Session records', BookOpen],
  ['feedback', 'Feedback', ChartColumn],
  ['notifications', 'Notifications', Bell],
];
const student = [
  home,
  dates,
  ['records', 'My learning', BookOpen],
  ['advisor', 'My advisor', UserRound],
];
const aliases = {
  'lecturer-appointments': 'appointments',
  'lecturer-history': 'records',
  'consultation-history': 'records',
  'lecturer-mentees': 'students',
  'lecturer-sentiment': 'feedback',
  'lecturer-notifications': 'notifications',
  'student-notifications': 'notifications',
};
const groups = {
  appointment: 'appointments',
  cancel: 'appointments',
  book: 'appointments',
  profile: 'students',
  cases: 'students',
  slot: 'availability',
  remove: 'availability',
  record: 'records',
  'student-reflection': 'records',
  'lecturer-summary': 'records',
};

export default function Portal({ user, path, params, hash, error, handleLogout, loggingOut }) {
  const [data, setData] = useState(null);
  const [failure, setFailure] = useState('');
  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState(null);
  const lecturer = user.role === 'lecturer';
  const page = aliases[path] || path || 'dashboard';
  function refresh() {
    setVersion((v) => v + 1);
  }
  function finish(route, message) {
    setNotice({ route, message });
    setData(null);
    refresh();
    window.location.hash = route;
  }
  useEffect(() => {
    let alive = true;
    loadPortal(user)
      .then((value) => {
        if (alive) {
          setData(value);
          setFailure('');
        }
      })
      .catch((e) => {
        if (alive) setFailure(e.message);
      });
    return () => {
      alive = false;
    };
  }, [user, version]);
  useEffect(() => {
    const update = () => setVersion((v) => v + 1);
    window.addEventListener('focus', update);
    return () => window.removeEventListener('focus', update);
  }, []);
  useEffect(() => {
    const clear = () => setNotice((n) => (n?.route === location.hash.slice(1) ? n : null));
    window.addEventListener('hashchange', clear);
    return () => window.removeEventListener('hashchange', clear);
  }, []);
  const unread = data?.alerts.some((a) => !a.is_read);
  const bell = (
    <a
      href="#notifications"
      className={unread ? 'bell' : ''}
      aria-label={unread ? 'Unread notifications' : 'Notifications'}
    >
      <Bell size={20} />
    </a>
  );
  const account = (
    <div className="user">
      <a className="profile flex" href="#account" aria-label="My account">
        <span className="avatar">{initials(user.name)}</span>
        <div>
          <strong>{user.name}</strong>
          <small>{lecturer ? 'My account' : 'Student portal'}</small>
        </div>
      </a>
      <a href="#sign-out" aria-label="Sign out">
        <LogOut size={20} />
        {lecturer && 'Sign out'}
      </a>
    </div>
  );
  const links = (
    <nav className="nav">
      {(lecturer ? faculty : student).map(([route, label, Icon]) => (
        <a
          key={route}
          href={'#' + route}
          aria-current={(groups[page] || page) === route ? 'page' : undefined}
          className={(groups[page] || page) === route ? 'active' : ''}
        >
          <Icon size={18} />
          {label}
        </a>
      ))}
    </nav>
  );
  const retry = (
    <button className="action" onClick={refresh}>
      Retry
    </button>
  );
  return (
    <div className={'campus ' + (lecturer ? 'faculty' : 'learner')}>
      {lecturer ? (
        <>
          <header>
            <div>
              <a href="#dashboard">
                <img width="155" src={logo} alt="MyMentor" />
              </a>
              <strong>School of Computer Sciences</strong>
              <span>{data?.semester?.semester_name}</span>
              {bell}
            </div>
          </header>
          <aside>
            <div className="cap">Lecturer portal</div>
            {links}
            {account}
          </aside>
        </>
      ) : (
        <header>
          <div>
            <a className="brand" href="#dashboard">
              <svg width="42" height="42" viewBox="0 0 52 48">
                <path
                  d="M9 3H43Q49 3 49 10V30Q49 36 43 36H21L9 45V36Q3 36 3 30V10Q3 3 9 3Z"
                  stroke="white"
                  fill="none"
                  strokeWidth="3"
                />
                <path d="M12 11L26 18L40 11V28H33V21L26 25L19 21V28H12Z" fill="#ffb54d" />
              </svg>
              MyMentor
            </a>
            {links}
            <div className="flex">
              {bell}
              {account}
            </div>
          </div>
        </header>
      )}
      <main>
        {error && <p role="alert">{error}</p>}
        {failure && (
          <div role="alert" className="note">
            {failure}
            {retry}
          </div>
        )}
        {notice?.route === hash && (
          <div className="note green" role="status">
            {notice.message}
          </div>
        )}
        {page === 'sign-out' ? (
          <section className="panel stack">
            <h1>Sign out of MyMentor?</h1>
            <div className="flex">
              <button disabled={loggingOut} className="btn" onClick={handleLogout}>
                Yes, sign out
              </button>
              <a href="#dashboard">Back to dashboard</a>
            </div>
          </section>
        ) : data ? (
          <>
            {data.warnings.length > 0 && (
              <div role="alert" className="note amber">
                Unavailable: {data.warnings.join(', ')} {retry}
              </div>
            )}
            <Pages key={hash} {...{ ...data, user, page, params, finish, refresh }} />
          </>
        ) : (
          !failure && <p role="status">Loading your portal…</p>
        )}
      </main>
      <footer>
        Universiti Sains Malaysia · School of Computer Sciences{' '}
        <span className="foot">
          <Clock /> Malaysia time (MYT)
        </span>
      </footer>
    </div>
  );
}
