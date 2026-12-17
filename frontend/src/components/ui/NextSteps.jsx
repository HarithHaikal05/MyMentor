// Dismissible "what to do next" card that helps people get oriented after
// signing in. Each item can link to a portal section.
export default function NextSteps({ title = 'Getting started', items = [], onDismiss }) {
  if (!items.length) return null;

  return (
    <section className="mm-next-steps" aria-labelledby="mm-next-steps-title">
      <div className="mm-next-steps-head">
        <h3 id="mm-next-steps-title">{title}</h3>
        {onDismiss && (
          <button
            type="button"
            className="mm-text-button"
            onClick={onDismiss}
            aria-label="Dismiss getting started checklist"
          >
            Dismiss
          </button>
        )}
      </div>

      <ol className="mm-next-steps-list">
        {items.map((item) => (
          <li key={item.label}>
            <span className="mm-next-steps-marker" aria-hidden="true">
              {item.marker || '→'}
            </span>
            <div>
              <p className="mm-next-steps-label">{item.label}</p>
              {item.description && (
                <p className="mm-next-steps-description">{item.description}</p>
              )}
            </div>
            {item.href && (
              <a className="mm-text-button" href={item.href}>
                {item.action || 'Open'}
              </a>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
