const statusLabels = {
  scheduled: 'Scheduled',
  incomplete: 'Incomplete',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export default function StatusBadge({ status }) {
  const normalizedStatus =
    String(status || '').toLowerCase();

  const validStatus =
    Object.hasOwn(statusLabels, normalizedStatus);

  return (
    <span
      className={`mm-status ${
        validStatus
          ? `mm-status-${normalizedStatus}`
          : ''
      }`}
    >
      {statusLabels[normalizedStatus] || 'Unknown'}
    </span>
  );
}