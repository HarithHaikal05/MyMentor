import { useEffect, useRef, useState } from 'react';
import {
  Search,
  House,
  CalendarDays,
  BookOpen,
  UserRound,
  Bell,
  ChevronDown,
  LogOut,
  Users,
  Clock,
  ChartColumn,
  X,
} from 'lucide-react';
import { initials } from '../lib/format';
import logo from '../assets/mymentor-logo.png';
import { notificationsApi } from '../modules/notifications/api';
import { loadPortal } from './data';
import Pages from './Pages';
import NotificationDetailModal, { formatFriendlyRelative } from './NotificationModal';
import './campus.css';

const home = ['dashboard', 'Home', House];
const dates = ['appointments', 'Appointments', CalendarDays];
const faculty = [
  home,
  ['students', 'My students', Users],
  dates,
  ['availability', 'Consultation hours', Clock],
  ['records', 'Session records', BookOpen],
  ['feedback', 'Feedback', ChartColumn],
  ['notifications', 'Inbox', Bell],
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
  request: 'appointments',
  proposal: 'appointments',
  hours: 'availability',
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
  const [query, setQuery] = useState('');
  const [data, setData] = useState(null);
  const [failure, setFailure] = useState('');
  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState(null);
  const [toast, setToast] = useState(null);
  const [bellOpen, setBellOpen] = useState(false);
  const [selectedAlert, setSelectedAlert] = useState(null);
  const bellMenuRef = useRef(null);
  const seenAlertIdsRef = useRef(null);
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
          if (seenAlertIdsRef.current === null) {
            seenAlertIdsRef.current = new Set((value.alerts || []).map((a) => a.id));
          } else {
            (value.alerts || []).forEach((a) => seenAlertIdsRef.current.add(a.id));
          }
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
    const role = user.role.toUpperCase();
    const timer = window.setInterval(async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const latest = await notificationsApi.getAlerts(role);
        if (!Array.isArray(latest)) return;
        if (seenAlertIdsRef.current === null) {
          seenAlertIdsRef.current = new Set(latest.map((a) => a.id));
          return;
        }
        const incoming = latest.find(
          (a) => !a.is_read && !seenAlertIdsRef.current.has(a.id)
        );
        latest.forEach((a) => seenAlertIdsRef.current.add(a.id));
        if (incoming) {
          setToast(incoming);
          setVersion((v) => v + 1);
        }
      } catch {
        // Ignore transient polling failures.
      }
    }, 10000);
    return () => window.clearInterval(timer);
  }, [user.role]);
  useEffect(() => {
    if (!toast) return undefined;
    const hide = window.setTimeout(() => setToast(null), 8000);
    return () => window.clearTimeout(hide);
  }, [toast]);
  useEffect(() => {
    const update = () => setVersion((v) => v + 1);
    window.addEventListener('focus', update);
    return () => window.removeEventListener('focus', update);
  }, []);
  useEffect(() => {
    const clear = () => {
      setNotice((n) => (n?.route === location.hash.slice(1) ? n : null));
      setBellOpen(false);
    };
    window.addEventListener('hashchange', clear);
    return () => window.removeEventListener('hashchange', clear);
  }, []);
  useEffect(() => {
    if (!bellOpen) return undefined;
    function onPointerDown(event) {
      if (bellMenuRef.current && !bellMenuRef.current.contains(event.target)) {
        setBellOpen(false);
      }
    }
    function onKeyDown(event) {
      if (event.key === 'Escape') setBellOpen(false);
    }
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [bellOpen]);

  async function openDropdownAlert(item) {
    setBellOpen(false);
    setSelectedAlert(item.is_read ? item : { ...item, is_read: true });
    if (!item.is_read) {
      try {
        await notificationsApi.markAlertRead(item.id);
        refresh();
      } catch {
        // Ignore transient mark-read failure.
      }
    }
  }

  const latestAlerts = (data?.alerts || []).slice(0, 5);
  const unread = (data?.alerts || []).some((a) => !a.is_read);
  const bell = (
    <div className="bell-menu-wrap" ref={bellMenuRef}>
      <button
        type="button"
        className={'inbox-link bell-trigger' + (bellOpen ? ' open' : '')}
        aria-expanded={bellOpen}
        aria-haspopup="menu"
        aria-label={unread ? 'Notifications, unread messages' : 'Notifications'}
        onClick={() => setBellOpen((open) => !open)}
      >
        <span className={unread ? 'bell' : undefined}>
          <Bell size={20} />
        </span>
        {!lecturer && 'Inbox'}
        <ChevronDown
          size={15}
          className={'bell-arrow' + (bellOpen ? ' open' : '')}
          aria-hidden="true"
        />
      </button>

      {bellOpen && (
        <div className="bell-dropdown" role="menu" aria-label="Latest notifications">
          <div className="bell-dropdown-head">
            <strong>Recent notifications</strong>
            <span>Latest {latestAlerts.length}</span>
          </div>
          {latestAlerts.length === 0 ? (
            <div className="bell-dropdown-empty">No notifications yet.</div>
          ) : (
            <div className="bell-dropdown-list">
              {latestAlerts.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  role="menuitem"
                  className={'bell-dropdown-item' + (item.is_read ? '' : ' is-unread')}
                  onClick={() => openDropdownAlert(item)}
                >
                  <span
                    className={'bell-item-dot' + (item.is_read ? ' read' : '')}
                    aria-hidden="true"
                  />
                  <span className="bell-item-text">
                    <span className="bell-item-subject">{item.title}</span>
                    <small>{formatFriendlyRelative(item.created_at)}</small>
                  </span>
                </button>
              ))}
            </div>
          )}
          <a
            href="#notifications"
            className="bell-dropdown-footer"
            onClick={() => setBellOpen(false)}
          >
            Read all notifications
          </a>
        </div>
      )}
    </div>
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
              <div className="school">
                <strong>School of Computer Sciences</strong>
                <small>{data?.semester?.semester_name || 'Universiti Sains Malaysia'}</small>
              </div>
              <form className="student-search" role="search" onSubmit={(event) => {
                event.preventDefault();
                window.location.hash = 'students';
              }}>
                <button aria-label="Search my students"><Search size={17} /></button>
                <input type="search" placeholder="Search my students" aria-label="Search my students"
                  value={query} onChange={(event) => setQuery(event.target.value)} />
              </form>
              {bell}
              {account}
            </div>
          </header>
          <aside>
            <div className="cap">Lecturer portal</div>
            {links}
          </aside>
        </>
      ) : (
        <header>
          <div>
            <a className="brand" href="#dashboard">
              <img src={logo} alt="MyMentor" />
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
              <a href="#dashboard">Back to Home</a>
            </div>
          </section>
        ) : data ? (
          <>
            {data.warnings.length > 0 && (
              <div role="alert" className="note amber">
                Unavailable: {data.warnings.join(', ')} {retry}
              </div>
            )}
            <Pages key={hash} {...{ ...data, query, setQuery, user, page, params, finish, refresh }} />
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
      {toast && (
        <div className="inbox-toast" role="status" aria-live="polite">
          <div className="inbox-toast-icon">
            <Bell size={18} />
          </div>
          <div className="inbox-toast-body">
            <strong>{toast.title}</strong>
            <p>{toast.message}</p>
            <button
              type="button"
              className="inbox-toast-link"
              onClick={() => {
                const current = toast;
                setToast(null);
                openDropdownAlert(current);
              }}
            >
              Read details
            </button>
          </div>
          <button
            type="button"
            className="inbox-toast-close"
            aria-label="Dismiss notification"
            onClick={() => setToast(null)}
          >
            <X size={16} />
          </button>
        </div>
      )}
      <NotificationDetailModal
        alert={selectedAlert}
        lecturer={lecturer}
        sessions={data?.sessions || []}
        onClose={() => setSelectedAlert(null)}
      />
    </div>
  );
}
