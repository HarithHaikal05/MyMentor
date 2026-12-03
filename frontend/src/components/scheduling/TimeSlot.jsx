export function formatTime(time) {
  if (!time) return '';

  const [hours, minutes] = time.split(':');
  const hour = Number(hours);

  const period = hour >= 12 ? 'PM' : 'AM';
  const displayHour = hour % 12 || 12;

  return `${displayHour}:${minutes} ${period}`;
}

export default function TimeSlot({
  slots = [],
  selectedSlot = '',
  onSlotSelect,
  disabled = false,
}) {
  return (
    <div className="mm-field">
      <label htmlFor="available-time">
        Available time
      </label>

      <select
        id="available-time"
        className="mm-input"
        value={selectedSlot}
        disabled={disabled || slots.length === 0}
        onChange={(event) =>
          onSlotSelect?.(event.target.value)
        }
        required
      >
        <option value="">
          {slots.length === 0
            ? 'No available time slots'
            : 'Select an available time'}
        </option>

        {slots.map((slot) => (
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
    </div>
  );
}