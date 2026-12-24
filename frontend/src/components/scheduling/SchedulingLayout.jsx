import { useState } from 'react';
import {
  Menu, X, Bell, BookOpen, CalendarCheck, CalendarClock, ChartColumn,
  History, NotebookPen, Users, GraduationCap, Presentation,
} from 'lucide-react';
import logo from '../../assets/mymentor-logo.png';
import '../../styles/scheduling.css';

const icons = {
  Availability: CalendarClock,
  Appointments: CalendarCheck,
  'Consultation summary': NotebookPen,
  'Consultation history': History,
  'Sentiment analysis': ChartColumn,
  Mentees: Users,
  Notifications: Bell,
  'Submit reflection': NotebookPen,
};

const PORTAL_BY_ROLE = {
  lecturer: { name: 'Lecturer portal', homeHref: '#availability' },
  admin: { name: 'Admin portal', homeHref: '#admin-settings' },
  student: { name: 'Student portal', homeHref: '#appointments' },
};

export default function SchedulingLayout({
  role = 'student',
  userName = '',
  activePage = 'Appointments',
  title,
  description,
  navigation = [],
  headerAction,
  children,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { name: portalName, homeHref } =
    PORTAL_BY_ROLE[role] || PORTAL_BY_ROLE.student;

  const initials = userName
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((name) => name[0].toUpperCase())
    .join('');

  return (
    <div className={`mm-scheduling portal portal-${role}`}>

      {/* Keyboard accessibility */}
      <a
        href="#mm-main-content"
        className="mm-skip-link"
        onClick={(event) => {
          event.preventDefault();

          const main = document.getElementById(
            'mm-main-content'
          );

          main?.focus();

          main?.scrollIntoView({
            block: 'start',
            behavior: 'instant',
          });
        }}
      >
        Skip to main content
      </a>

      {/* Website header */}
      <header className="mm-header">
        <div className="mm-header-top">
          <div className="mm-container mm-header-row">

            {/* Clickable MyMentor logo */}
            <a
              href={homeHref}
              className="mm-logo-link"
              aria-label="MyMentor home"
              title="Back to home"
            >
              <img
                src={logo}
                alt="MyMentor"
                className="mm-logo"
              />
            </a>

            <span className="mm-portal-label">
              {role === 'lecturer' && <Presentation size={18} aria-hidden />}
              {role === 'student' && <GraduationCap size={20} aria-hidden />}
              {portalName}
            </span>

            <div className="mm-header-right">

              <span className="mm-institution">
                USM Academic Mentoring
              </span>

              <div
                className="mm-avatar"
                title={userName || portalName}
                aria-label={userName || portalName}
              >
                {initials || '?'}
              </div>

            </div>
          </div>
        </div>

        {/* Portal navigation */}
        {navigation.length > 0 && (
          <nav
            className="mm-navigation"
            aria-label={`${portalName} navigation`}
          >
            <button
              type="button"
              className="portal-toggle"
              aria-expanded={menuOpen}
              aria-controls="portal-links"
              onClick={() => setMenuOpen(!menuOpen)}
            >
              {menuOpen ? <X size={19} aria-hidden /> : <Menu size={19} aria-hidden />}
              {menuOpen ? 'Close menu' : activePage}
            </button>
            <div id="portal-links" className="mm-container mm-nav-row">

              {navigation.map((item) => {
                const Icon = icons[item.label] || BookOpen;
                const isActive =
                  activePage === item.label;

                return (
                  <a
                    key={item.label}
                    href={item.href}
                    onClick={() => setMenuOpen(false)}
                    aria-current={
                      isActive ? 'page' : undefined
                    }
                    className={`mm-nav-link ${
                      isActive ? 'active' : ''
                    }`}
                  >
                    <Icon size={17} aria-hidden />
                    {item.label}
                  </a>
                );
              })}

            </div>
          </nav>
        )}
      </header>

      {/* Main page content */}
      <main
        id="mm-main-content"
        className="mm-container mm-main"
        tabIndex={-1}
      >
        <div className="mm-page-heading">

          <p className="mm-breadcrumb">
            {portalName}
          </p>

          <div className="mm-heading-row">

            <div>
              <h1>{title}</h1>

              {description && (
                <p className="mm-description">
                  {description}
                </p>
              )}
            </div>

            {headerAction && (
              <div className="mm-heading-action">
                {headerAction}
              </div>
            )}

          </div>
        </div>

        {children}
      </main>

      {/* Website footer */}
      <footer className="mm-footer">
        <div className="mm-container mm-footer-row">

          {/* Clickable footer logo */}
          <a
            href={homeHref}
            className="mm-logo-link"
            aria-label="MyMentor home"
            title="Back to home"
          >
            <img
              src={logo}
              alt="MyMentor"
              className="mm-footer-logo"
            />
          </a>

          <span>
            Universiti Sains Malaysia / Academic mentoring
          </span>

        </div>
      </footer>

    </div>
  );
}