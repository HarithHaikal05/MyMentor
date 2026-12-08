function getInitials(name) {
  if (!name) return '?';

  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('') || '?';
}

export default function AdvisorCard({ advisor }) {
  return (
    <section
      className="mm-card mm-advisor-card"
      aria-label="Academic advisor information"
    >
      <p className="mm-advisor-label">
        YOUR ACADEMIC ADVISOR
      </p>

      {advisor ? (
        <>
          <div className="mm-advisor-profile">
            <div
              className="mm-advisor-avatar"
              aria-hidden="true"
            >
              {getInitials(advisor.name)}
            </div>

            <div className="mm-advisor-identity">
              <p className="mm-advisor-name">
                {advisor.name || 'Academic advisor'}
              </p>

              <p className="mm-muted">
                Academic advisor
              </p>
            </div>
          </div>

          <div className="mm-advisor-details">
            <div className="mm-advisor-detail">
              <span className="mm-field-hint">
                Institution
              </span>

              <strong>
                Universiti Sains Malaysia
              </strong>
            </div>

            {advisor.school && (
              <div className="mm-advisor-detail">
                <span className="mm-field-hint">
                  School
                </span>

                <strong>{advisor.school}</strong>
              </div>
            )}

            {advisor.email && (
              <div className="mm-advisor-detail">
                <span className="mm-field-hint">
                  Email address
                </span>

                <a
                  className="mm-advisor-email"
                  href={`mailto:${advisor.email}`}
                >
                  {advisor.email}
                </a>
              </div>
            )}
          </div>

          <div className="mm-advisor-note">
            You can book consultations with your
            assigned academic advisor using the
            available time slots.
          </div>
        </>
      ) : (
        <div className="mm-information">
          No academic advisor has been assigned
          to your account.
        </div>
      )}
    </section>
  );
}