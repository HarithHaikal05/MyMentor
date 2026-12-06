import { useId } from 'react';

export function formatTime(time) {
  if (!time) return '';

  const [hours, minutes] = String(time).split(':');

  const hour = Number(hours);
  const minute = Number(minutes);

  if (
    !Number.isInteger(hour) ||
    !Number.isInteger(minute) ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return '';
  }

  const period = hour >= 12 ? 'PM' : 'AM';
  const displayHour = hour % 12 || 12;

  return `${displayHour}:${String(minute).padStart(2, '0')} ${period}`;
}

export default function TimeSlot({
  slots = [],
  selectedSlot = '',
  onSlotSelect,
  disabled = false,
}) {
  const inputId = useId();
  const hintId = `${inputId}-hint`;

  const sortedSlots = [...slots].sort(
    (a, b) =>
      a.start_time.localeCompare(b.start_time)
  );

  const hasSlots = sortedSlots.length > 0;

  return (
    <div className="mm-field mm-time-slot-field">
      <div className="mm-field-meta">
        <label htmlFor={inputId}>
          Available time
        </label>

        {hasSlots && (
          <span className="mm-slot-count">
            {sortedSlots.length}{' '}
            {sortedSlots.length === 1
              ? 'slot'
              : 'slots'} available
          </span>
        )}
      </div>

      <select
        id={inputId}
        className="mm-input"
        value={selectedSlot}
        disabled={disabled || !hasSlots}
        aria-describedby={hintId}
        onChange={(event) =>
          onSlotSelect?.(event.target.value)
        }
        required
      >
        <option value="">
          {hasSlots
            ? 'Select an available time'
            : 'No available time slots'}
        </option>

        {sortedSlots.map((slot) => (
          <option
            key={slot.id}
            value={slot.id}
          >
            {formatTime(slot.start_time)}
            {' – '}
            {formatTime(slot.end_time)}
          </option>
        ))}
      </select>

      <p
        id={hintId}
        className="mm-field-hint"
        aria-live="polite"
      >
        {hasSlots
          ? 'All consultation times are in Malaysia time (MYT).'
          : 'Try selecting another date or meeting format.'}
      </p>
    </div>
  );
}