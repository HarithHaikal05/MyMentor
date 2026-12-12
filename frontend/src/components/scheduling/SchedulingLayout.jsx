import logo from '../../assets/mymentor-logo.png';
import '../../styles/scheduling.css';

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
    <div className="mm-scheduling">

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
            <div className="mm-container mm-nav-row">

              {navigation.map((item) => {
                const isActive =
                  activePage === item.label;

                return (
                  <a
                    key={item.label}
                    href={item.href}
                    aria-current={
                      isActive ? 'page' : undefined
                    }
                    className={`mm-nav-link ${
                      isActive ? 'active' : ''
                    }`}
                  >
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
            {portalName} / {activePage}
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