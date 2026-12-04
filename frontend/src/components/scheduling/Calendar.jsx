import { useState } from 'react';

function formatDate(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export default function Calendar({
  availableDates = [],
  selectedDate = '',
  onDateSelect,
  allowAllDates = false,
}) {
  const today = new Date();

  const [currentMonth, setCurrentMonth] = useState(
    new Date(today.getFullYear(), today.getMonth(), 1)
  );

  const year = currentMonth.getFullYear();
  const month = currentMonth.getMonth();

  const firstDay =
    (new Date(year, month, 1).getDay() + 6) % 7;

  const daysInMonth =
    new Date(year, month + 1, 0).getDate();

  const weekdays = [
    'Mon', 'Tue', 'Wed', 'Thu',
    'Fri', 'Sat', 'Sun',
  ];

  const monthLabel = currentMonth.toLocaleDateString(
    'en-GB',
    {
      month: 'long',
      year: 'numeric',
    }
  );

  function changeMonth(offset) {
    setCurrentMonth(
      new Date(year, month + offset, 1)
    );
  }

  return (
    <section className="mm-card">
      <div className="mm-calendar-header">
        <h3>{monthLabel}</h3>

        <div className="mm-calendar-navigation">
          <button
            type="button"
            className="mm-calendar-arrow"
            aria-label="Previous month"
            onClick={() => changeMonth(-1)}
          >
            ‹
          </button>

          <button
            type="button"
            className="mm-calendar-arrow"
            aria-label="Next month"
            onClick={() => changeMonth(1)}
          >
            ›
          </button>
        </div>
      </div>

      <div className="mm-calendar-grid">
        {weekdays.map((day) => (
          <span
            key={day}
            className="mm-calendar-weekday"
          >
            {day}
          </span>
        ))}

        {Array.from({ length: firstDay }, (_, index) => (
          <span key={`empty-${index}`} />
        ))}

        {Array.from(
          { length: daysInMonth },
          (_, index) => {
            const day = index + 1;
            const date = formatDate(year, month, day);

            const isAvailable =
              availableDates.includes(date);

            const isSelected =
              selectedDate === date;

            return (
              <button
                key={date}
                type="button"
                disabled={!isAvailable && !allowAllDates}
                aria-label={date}
                aria-pressed={isSelected}
                className={`mm-calendar-day ${
                  isAvailable ? 'available' : ''
                } ${isSelected ? 'selected' : ''} ${
                  allowAllDates ? 'selectable' : ''
                }`}
                onClick={() => onDateSelect?.(date)}
              >
                {day}
              </button>
            );
          }
        )}
      </div>

      <div className="mm-calendar-legend">
        <span className="mm-legend-item">
          <span className="mm-legend-square" />
          Available
        </span>

        <span className="mm-legend-item">
          <span className="mm-legend-square selected" />
          Selected
        </span>
      </div>
    </section>
  );
}