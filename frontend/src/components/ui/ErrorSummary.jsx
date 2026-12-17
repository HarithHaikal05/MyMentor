// Summary of validation problems shown above the form after a failed submit.
// Each item focuses its field instead of navigating, so hash routing is safe.
export default function ErrorSummary({
  errors = {},
  title = 'Please check the highlighted fields.',
}) {
  const entries = Object.entries(errors).filter(([, message]) => message);

  if (entries.length === 0) return null;

  function focusField(name) {
    const target = document.getElementById(name);
    if (target && typeof target.focus === 'function') {
      target.focus();
      target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }

  return (
    <div
      className="mm-feedback mm-feedback-error"
      role="alert"
      data-form-error="true"
      tabIndex={-1}
    >
      <span className="mm-feedback-icon" aria-hidden="true">
        !
      </span>
      <div className="mm-feedback-content">
        <strong>{title}</strong>
        <ul className="mm-error-list">
          {entries.map(([field, message]) => (
            <li key={field}>
              <button type="button" className="mm-error-link" onClick={() => focusField(field)}>
                {message}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
