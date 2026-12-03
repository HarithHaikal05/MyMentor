import logo from '../../assets/mymentor-logo.png';
import '../../styles/scheduling.css';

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
  const portalName =
    role === 'lecturer'
      ? 'Lecturer portal'
      : 'Student portal';

  const initials = userName
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((name) => name[0].toUpperCase())
    .join('');

  return (
    <div className="mm-scheduling">
      <header className="mm-header">
        <div className="mm-header-top">
          <div className="mm-container mm-header-row">
            <img
              src={logo}
              alt="MyMentor"
              className="mm-logo"
            />

            <span className="mm-portal-label">
              {portalName}
            </span>

            <div className="mm-header-right">
              <span className="mm-institution">
                USM Academic Mentoring
              </span>

              <div className="mm-avatar">
                {initials || '?'}
              </div>
            </div>
          </div>
        </div>

        <nav className="mm-navigation">
          <div className="mm-container mm-nav-row">
            {navigation.map((item) => (
              <a
                key={item.label}
                href={item.href}
                aria-current={
                  activePage === item.label
                    ? 'page'
                    : undefined
                }
                className={`mm-nav-link ${
                  activePage === item.label
                    ? 'active'
                    : ''
                }`}
              >
                {item.label}
              </a>
            ))}
          </div>
        </nav>
      </header>

      <main className="mm-container mm-main">
        <div className="mm-page-heading">
        <p className="mm-breadcrumb">
            {portalName} / {activePage}
        </p>

        <div className="mm-heading-row">
            <div>
            <h1>{title}</h1>

            <p className="mm-description">
                {description}
            </p>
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

      <footer className="mm-footer">
        <div className="mm-container mm-footer-row">
          <img
            src={logo}
            alt="MyMentor"
            className="mm-footer-logo"
          />

          <span>
            Universiti Sains Malaysia / Academic mentoring
          </span>
        </div>
      </footer>
    </div>
  );
}