export default function AdvisorCard({ advisor }) {
  return (
    <section className="mm-card mm-advisor-card">
      <p className="mm-muted">
        <strong>Academic advisor</strong>
      </p>

      {advisor ? (
        <>
          <p className="mm-advisor-name">
            {advisor.name}
          </p>

          {advisor.school && (
            <p className="mm-muted">
              {advisor.school}
            </p>
          )}
        </>
      ) : (
        <p className="mm-muted">
          Advisor information unavailable.
        </p>
      )}
    </section>
  );
}