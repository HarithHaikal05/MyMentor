import logo from '../../assets/mymentor-logo.png';

// Two-panel shell used by sign-up, verification, and password recovery screens.
// On small screens the reassurance panel collapses above the card.
function getInitials(name = '') {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');
}

export default function AuthShell({
  title,
  subtitle,
  children,
  footer,
  asideProfile,
  switchRole,
  asideTitle = 'A calmer way to manage mentoring.',
  asidePoints = [
    'Book and reschedule consultations with your academic advisor.',
    'Keep every session summary and reflection in one place.',
    'Sign in securely with your USM account.',
  ],
}) {
  const initials = getInitials(asideProfile?.name || '');

  return (
    <div className="mm-auth-page">
      <div className="mm-auth-shell">
        <aside className="mm-auth-aside">
          {asideProfile?.name && (
            <div className="mm-auth-profile">
              <div className="mm-auth-profile-avatar" aria-hidden="true">
                {initials || '?'}
              </div>
              <div className="mm-auth-profile-text">
                <p className="mm-auth-profile-name">{asideProfile.name}</p>
                {asideProfile.label && (
                  <p className="mm-auth-profile-meta">{asideProfile.label}</p>
                )}
              </div>
            </div>
          )}

          <div className="mm-auth-aside-copy">
            <p className="mm-auth-eyebrow">USM Academic Mentoring</p>
            <h2>{asideTitle}</h2>
            {asidePoints.length > 0 && <ul className="mm-auth-points">
              {asidePoints.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>}
          </div>

          <p className="mm-auth-help">
            Universiti Sains Malaysia
          </p>
        </aside>

        <main className="mm-auth-main">
          <div className="mm-auth-card">
            {switchRole ? (
              <div className="mm-auth-topbar">
                <a className="mm-auth-brand" href="#/" aria-label="MyMentor home">
                  <img src={logo} alt="MyMentor" />
                </a>
                {switchRole}
              </div>
            ) : (
              <a className="mm-auth-brand" href="#/" aria-label="MyMentor home">
                <img src={logo} alt="MyMentor" />
              </a>
            )}

            {(title || subtitle) && (
              <header className="mm-auth-heading">
                {title && <h1>{title}</h1>}
                {subtitle && <p>{subtitle}</p>}
              </header>
            )}

            {children}

            {footer && <div className="mm-auth-footer">{footer}</div>}
          </div>
        </main>
      </div>
    </div>
  );
}
