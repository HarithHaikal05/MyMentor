import { useEffect, useState } from 'react';

function formatDate(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function getToday() {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Kuala_Lumpur',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function getMonth(date) {
  const [year, month] = date.split('-').map(Number);
  return new Date(year, month - 1, 1);
}

export default function Calendar({
  availableDates = [],
  selectedDate = '',
  onDateSelect,
  allowAllDates = false,
  browse = false,
  activity,
}) {
  const today = getToday();
  const lastDate = new Date(Date.parse(today) + 90 * 86400000).toISOString().slice(0, 10);

  const [currentMonth, setCurrentMonth] = useState(
    () => getMonth(selectedDate || today)
  );

  useEffect(() => {
    if (selectedDate) {
      // Keep the visible month in sync when the selected date changes elsewhere.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCurrentMonth(getMonth(selectedDate));
    }
  }, [selectedDate]);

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
    setCurrentMonth((previous) =>
      new Date(
        previous.getFullYear(),
        previous.getMonth() + offset,
        1
      )
    );
  }

  return (
    <section
      className="mm-card mm-calendar"
      aria-label="Consultation calendar"
    >
      <div className="mm-calendar-header">
        <h3 aria-live="polite">
          {monthLabel}
        </h3>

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

        {Array.from(
          { length: firstDay },
          (_, index) => (
            <span
              key={`empty-${index}`}
              aria-hidden="true"
            />
          )
        )}

        {Array.from(
          { length: daysInMonth },
          (_, index) => {
            const day = index + 1;
            const date = formatDate(year, month, day);

            const isAvailable =
              availableDates.includes(date);

            const counts = activity?.get(date);
            const markers = Object.keys(counts || {});
            const isSelected =
              selectedDate === date;

            const isToday =
              date === today;

            const isDisabled =
              browse ? false : allowAllDates ? date < today || date > lastDate || [0,6].includes(new Date(date).getUTCDay()) : !isAvailable;

            const dateLabel = new Date(
              `${date}T00:00:00`
            ).toLocaleDateString('en-GB', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            });

            return (
              <button
                key={date}
                type="button"
                disabled={isDisabled}
                aria-label={`${dateLabel}${
                  browse ? markers.map((key) => ', ' + counts[key] + ' ' + key).join('') : isAvailable
                    ? ', consultation slots available'
                    : ''
                }`}
                aria-pressed={isSelected}
                aria-current={
                  isToday ? 'date' : undefined
                }
                className={[
                  'mm-calendar-day',
                  isAvailable && 'available',
                  browse && date < today && 'past-day',
                  isSelected && 'selected',
                  isToday && 'today',
                  allowAllDates && 'selectable',
                ].filter(Boolean).join(' ')}
                onClick={() => onDateSelect?.(date)}
              >
                <span>{day}</span>

                {markers.length > 0 && (
                  <span className="activity-dots" aria-hidden="true">
                    {markers.map((key) => <i className={'activity-dot ' + key} key={key} />)}
                  </span>
                )}
                {isAvailable && (
                  <span
                    className="mm-calendar-dot"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          }
        )}
      </div>

      <div className="mm-calendar-legend">
        {browse ? ['Available', 'Confirmed', 'Pending', 'Booking closed'].map((key) => (
          <span className="mm-legend-item" key={key}>
            <i className={'activity-dot ' + key} aria-hidden="true" />
            {key}
          </span>
        )) : (
          <span className="mm-legend-item">
            <span className="mm-legend-square" />
            {allowAllDates ? 'Has time slots' : 'Available'}
          </span>
        )}

        <span className="mm-legend-item">
          <span className="mm-legend-square selected" />
          Selected
        </span>

        <span className="mm-legend-item">
          <span className="mm-legend-square today" />
          Today
        </span>
      </div>

      {!browse && !allowAllDates && availableDates.length === 0 && (
        <p className="mm-field-hint mm-calendar-hint">
          No consultation dates are currently available.
        </p>
      )}
    </section>
  );
}