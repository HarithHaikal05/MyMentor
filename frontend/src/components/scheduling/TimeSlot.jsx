import { useId } from 'react';
import { formatTime } from '../../lib/format';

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