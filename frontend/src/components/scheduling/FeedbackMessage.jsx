const feedbackConfig = {
  success: {
    icon: '✓',
    title: 'Success',
  },
  error: {
    icon: '!',
    title: 'Something went wrong',
  },
  warning: {
    icon: '!',
    title: 'Please note',
  },
  info: {
    icon: 'i',
    title: 'Information',
  },
};

export default function FeedbackMessage({
  type = 'info',
  title,
  message,
  onDismiss,
}) {
  if (!message) return null;

  const validType = Object.hasOwn(
    feedbackConfig,
    type
  )
    ? type
    : 'info';

  const config = feedbackConfig[validType];

  return (
    <div
      className={`mm-feedback mm-feedback-${validType}`}
      role={validType === 'error' ? 'alert' : 'status'}
      aria-atomic="true"
    >
      <span
        className="mm-feedback-icon"
        aria-hidden="true"
      >
        {config.icon}
      </span>

      <div className="mm-feedback-content">
        <strong>
          {title || config.title}
        </strong>

        <p>{message}</p>
      </div>

      {onDismiss && (
        <button
          type="button"
          className="mm-feedback-dismiss"
          aria-label="Dismiss message"
          onClick={onDismiss}
        >
          ×
        </button>
      )}
    </div>
  );
}