const statusConfig = {
  scheduled: {
    label: 'Scheduled',
    icon: 'calendar',
  },
  incomplete: {
    label: 'Incomplete',
    icon: 'clock',
  },
  completed: {
    label: 'Completed',
    icon: 'check',
  },
  cancelled: {
    label: 'Cancelled',
    icon: 'cross',
  },
};

function StatusIcon({ icon }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {icon === 'calendar' && (
        <>
          <rect
            x="3"
            y="5"
            width="18"
            height="16"
            rx="2"
          />
          <path d="M16 3v4M8 3v4M3 10h18" />
        </>
      )}

      {icon === 'clock' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </>
      )}

      {icon === 'check' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="m8 12 3 3 5-6" />
        </>
      )}

      {icon === 'cross' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="m9 9 6 6m0-6-6 6" />
        </>
      )}
    </svg>
  );
}

export default function StatusBadge({ status }) {
  const normalizedStatus =
    String(status || '').trim().toLowerCase();

  const validStatus = Object.hasOwn(
    statusConfig,
    normalizedStatus
  );

  const config = validStatus
    ? statusConfig[normalizedStatus]
    : null;

  return (
    <span
      className={`mm-status ${
        validStatus
          ? `mm-status-${normalizedStatus}`
          : 'mm-status-unknown'
      }`}
    >
      {config && (
        <StatusIcon icon={config.icon} />
      )}

      {config?.label || 'Unknown'}
    </span>
  );
}