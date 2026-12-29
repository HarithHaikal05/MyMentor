import { useEffect, useRef, useState } from 'react';
import {
  House,
  CalendarDays,
  BookOpen,
  UserRound,
  Bell,
  Users,
  Clock,
  ChartColumn,
  X,
} from 'lucide-react';
import { initials } from '../lib/format';
import { useNavBehavior } from '../lib/navBehavior';
import logo from '../assets/mymentor-logo.png';
import { notificationsApi } from '../modules/notifications/api';
import { loadPortal } from './data';
import Pages from './Pages';
import NotificationDetailModal from './NotificationModal';
import NotificationBell from './NotificationBell';
import SignOutMenu from './SignOutMenu';
import MobileNavMenu from './MobileNavMenu';
import StudentNoticeModal from './StudentNoticeModal';
import './campus.css';
import './portal-theme.css';

const home = ['dashboard', 'Home', House];
const dates = ['appointments', 'Appointments', CalendarDays];
const faculty = [
  home,
  ['students', 'Students', Users],
  dates,
  ['availability', 'Availability', Clock],
  ['records', 'Records', BookOpen],
  ['feedback', 'Feedback', ChartColumn],
];
const student = [
  home,
  dates,
  ['records', 'Academic', BookOpen],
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
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedAlert, setSelectedAlert] = useState(null);
  const [headerHidden, setHeaderHidden] = useState(false);
  const [compactViewport, setCompactViewport] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(hover: none), (max-width: 900px)').matches
      : false,
  );
  const { mode: navBehavior } = useNavBehavior();
  const seenAlertIdsRef = useRef(null);
  const headerHoveredRef = useRef(false);
  const headerFocusedRef = useRef(false);
  const bellOpenRef = useRef(false);
  const idleTimerRef = useRef(null);
  const lastScrollYRef = useRef(0);
  const lecturer = user.role === 'lecturer';
  const portalNoticeKey = `mymentor-portal-notice-seen:${user.id}`;
  const [showPortalNotice, setShowPortalNotice] = useState(() => {
    if (!['student', 'lecturer'].includes(user.role)) return false;
    try {
      return !window.sessionStorage.getItem(`mymentor-portal-notice-seen:${user.id}`);
    } catch {
      return true;
    }
  });
  const page = aliases[path] || path || 'dashboard';
  useEffect(() => {
    bellOpenRef.current = bellOpen || signOutOpen;
  }, [bellOpen, signOutOpen]);
  function dismissPortalNotice() {
    try {
      window.sessionStorage.setItem(portalNoticeKey, '1');
    } catch {
      // Ignore storage errors in private browsing.
    }
    setShowPortalNotice(false);
  }

  function handleConfirmLogout() {
    try {
      window.sessionStorage.removeItem(portalNoticeKey);
    } catch {
      // Ignore storage errors.
    }
    handleLogout();
  }

  function refresh() {
    setVersion((v) => v + 1);
  }
  function finish(route, message) {
    setNotice(message ? { route, message } : null);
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
      setSignOutOpen(false);
      setHeaderHidden(false);
    };
    window.addEventListener('hashchange', clear);
    return () => window.removeEventListener('hashchange', clear);
  }, []);
  useEffect(() => {
    const mq = window.matchMedia('(hover: none), (max-width: 900px)');
    const onChange = (e) => setCompactViewport(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const allowAutoHide = navBehavior === 'auto-hide' && !compactViewport;

  useEffect(() => {
    function clearIdleTimer() {
      if (idleTimerRef.current) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
    }
    if (!allowAutoHide) {
      clearIdleTimer();
      return undefined;
    }

    function scheduleIdleHide() {
      clearIdleTimer();
      idleTimerRef.current = window.setTimeout(() => {
        if (
          window.scrollY >= 48 &&
          !headerHoveredRef.current &&
          !headerFocusedRef.current &&
          !bellOpenRef.current
        ) {
          setHeaderHidden(true);
        }
      }, 2800);
    }

    function onScroll() {
      const y = window.scrollY;
      const delta = y - lastScrollYRef.current;
      lastScrollYRef.current = y;

      if (y < 48) {
        clearIdleTimer();
        setHeaderHidden(false);
        return;
      }
      if (delta > 8 && !headerHoveredRef.current && !headerFocusedRef.current && !bellOpenRef.current) {
        clearIdleTimer();
        setHeaderHidden(true);
      } else if (delta < -6) {
        setHeaderHidden(false);
        scheduleIdleHide();
      }
    }

    lastScrollYRef.current = window.scrollY;
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      clearIdleTimer();
      window.removeEventListener('scroll', onScroll);
    };
  }, [allowAutoHide]);
  async function openDropdownAlert(item) {
    setBellOpen(false);
    setSelectedAlert(item.is_read ? item : { ...item, is_read: true });
    if (!item.is_read) {
      setData((prev) =>
        prev
          ? {
              ...prev,
              alerts: (prev.alerts || []).map((a) =>
                a.id === item.id ? { ...a, is_read: true } : a
              ),
            }
          : prev
      );
      try {
        await notificationsApi.markAlertRead(item.id);
        refresh();
      } catch {
        // Ignore transient mark-read failure.
      }
    }
  }

  async function handleMarkAllReadFromBell() {
    setData((prev) =>
      prev
        ? {
            ...prev,
            alerts: (prev.alerts || []).map((a) => ({ ...a, is_read: true })),
          }
        : prev
    );
    try {
      await notificationsApi.markAllRead();
      refresh();
    } catch {
      // Ignore transient mark-all-read failure.
    }
  }

  function handleBellOpenChange(nextOpen) {
    if (nextOpen) {
      setMobileMenuOpen(false);
      setSignOutOpen(false);
    }
    setBellOpen(nextOpen);
  }

  function handleSignOutOpenChange(nextOpen) {
    if (nextOpen) {
      setMobileMenuOpen(false);
      setBellOpen(false);
    }
    setSignOutOpen(nextOpen);
  }

  function handleMobileMenuChange(nextOpen) {
    if (nextOpen) {
      setBellOpen(false);
      setSignOutOpen(false);
    }
    setMobileMenuOpen(nextOpen);
  }

  const navItems = lecturer ? faculty : student;
  const bell = (
    <NotificationBell
      alerts={data?.alerts}
      open={bellOpen}
      onOpenChange={handleBellOpenChange}
      onSelectAlert={openDropdownAlert}
      onMarkAllRead={handleMarkAllReadFromBell}
    />
  );
  const mobileMenu = (
    <MobileNavMenu
      items={navItems}
      activePage={page}
      userName={user.name}
      lecturer={lecturer}
      open={mobileMenuOpen}
      onOpenChange={handleMobileMenuChange}
    />
  );
  const profileLink = (
    <a className="profile flex" href="#account" aria-label="My account">
      <span className="avatar">{initials(user.name)}</span>
      <div>
        <strong>{user.name}</strong>
      </div>
    </a>
  );
  const signOutLink = (
    <SignOutMenu
      open={signOutOpen}
      onOpenChange={handleSignOutOpenChange}
      onConfirm={handleConfirmLogout}
      loggingOut={loggingOut}
    />
  );
  const links = (
    <nav className="nav">
      {(lecturer ? faculty : student).map(([route, label, Icon]) => (
        <a
          key={route}
          href={'#' + route}
          aria-label={label}
          aria-current={(groups[page] || page) === route ? 'page' : undefined}
          className={(groups[page] || page) === route ? 'active' : ''}
        >
          <Icon size={18} aria-hidden="true" />
          <span className="nav-label">{label}</span>
        </a>
      ))}
    </nav>
  );
  const retry = (
    <button className="action" onClick={refresh}>
      Retry
    </button>
  );
  function handleHeaderEnter() {
    headerHoveredRef.current = true;
    if (idleTimerRef.current) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    setHeaderHidden(false);
  }

  function handleHeaderLeave() {
    headerHoveredRef.current = false;
    if (
      allowAutoHide &&
      window.scrollY >= 48 &&
      !headerFocusedRef.current &&
      !bellOpenRef.current
    ) {
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = window.setTimeout(() => {
        if (!headerHoveredRef.current && !headerFocusedRef.current && !bellOpenRef.current) {
          setHeaderHidden(true);
        }
      }, 2200);
    }
  }

  const isHeaderHidden = allowAutoHide && headerHidden && !bellOpen && !signOutOpen;

  return (
    <div
      className={
        'campus unified-topbar ' +
        (lecturer ? 'faculty' : 'learner') +
        (navBehavior === 'auto-hide' ? ' has-autohide-nav' : '') +
        (page === 'notifications' ? ' is-wide-page' : '')
      }
    >
      {isHeaderHidden && (
        <div
          className="nav-hover-zone"
          aria-hidden="true"
          onMouseEnter={handleHeaderEnter}
        />
      )}
      <header
        className={isHeaderHidden ? 'header-hidden' : ''}
        onMouseEnter={handleHeaderEnter}
        onMouseLeave={handleHeaderLeave}
        onFocus={() => {
          headerFocusedRef.current = true;
          setHeaderHidden(false);
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            headerFocusedRef.current = false;
          }
        }}
      >
        <div>
          <div className="brand-group">
            <a className="brand" href="#dashboard">
              <img src={logo} alt="MyMentor" />
            </a>
            {lecturer && (
              <span className="role-badge-lecturer" aria-label="Lecturer portal">
                Lecturer
              </span>
            )}
          </div>
          {links}
          <div className="flex header-tools">
            <div className="user">{profileLink}</div>
            <div className="header-utility-group">
              {bell}
              {signOutLink}
              {mobileMenu}
            </div>
          </div>
        </div>
      </header>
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
              <button disabled={loggingOut} className="btn" onClick={handleConfirmLogout}>
                Yes, sign out
              </button>
              <a className="btn pale" href="#dashboard">
                Cancel
              </a>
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
        people={data?.people || []}
        onClose={() => setSelectedAlert(null)}
      />
      <StudentNoticeModal
        open={showPortalNotice}
        lecturer={lecturer}
        semester={data?.semester}
        onClose={dismissPortalNotice}
      />
    </div>
  );
}
