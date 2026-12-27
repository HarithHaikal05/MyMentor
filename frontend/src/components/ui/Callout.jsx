const ICONS = {
  info: 'i',
  success: '✓',
  warning: '!',
  error: '!',
};

// Inline message block. Uses the existing mm-feedback tone classes.
export default function Callout({ tone = 'info', title, children, icon }) {
  return (
    <div className={`mm-feedback mm-feedback-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <span className="mm-feedback-icon" aria-hidden="true">
        {icon || ICONS[tone] || ICONS.info}
      </span>
      <div className="mm-feedback-content">
        {title && <strong>{title}</strong>}
        {children}
      </div>
    </div>
  );
}
