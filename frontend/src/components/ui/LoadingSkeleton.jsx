// Lightweight loading placeholder used while a screen or section loads.
export default function LoadingSkeleton({ rows = 3, label = 'Loading' }) {
  return (
    <div className="mm-skeleton" role="status" aria-live="polite" aria-label={label}>
      <span className="mm-sr-only">{label}...</span>
      {Array.from({ length: rows }).map((_, index) => (
        <span className="mm-skeleton-row" key={index} aria-hidden="true" />
      ))}
    </div>
  );
}
