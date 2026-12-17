import FeedbackMessage from './FeedbackMessage';

import { useEffect, useRef, useState } from 'react';

function getToday() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kuala_Lumpur',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function getDuration(start, end) {
  if (!start || !end) return 0;

  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);

  return (eh * 60 + em) - (sh * 60 + sm);
}

function formatDuration(minutes) {
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;

  if (hours === 0) {
    return `${remainingMinutes} minutes`;
  }

  return [
    `${hours} ${hours === 1 ? 'hour' : 'hours'}`,
    remainingMinutes > 0
      ? `${remainingMinutes} minutes`
      : '',
  ].filter(Boolean).join(' ');
}

export default function AvailabilityModal({
  isOpen,
  slot,
  selectedDate,
  onClose,
  onSave,
}) {
  const dialogRef = useRef(null);

  const [date, setDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [format, setFormat] = useState('online');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const duration = getDuration(
    startTime,
    endTime
  );

  function clearFieldError(name) {
    setFieldErrors((previous) => {
      if (!previous[name]) return previous;
      const next = { ...previous };
      delete next[name];
      return next;
    });
    setError('');
  }

  // =====================================
  // MODAL STATE
  // =====================================

  useEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog) return;

    if (isOpen && !dialog.open) {
      const today = getToday();

      const initialDate =
        slot?.date ||
        selectedDate ||
        today;

      setDate(
        initialDate < today
          ? today
          : initialDate
      );

      setStartTime(
        slot?.start_time?.slice(0, 5) || ''
      );

      setEndTime(
        slot?.end_time?.slice(0, 5) || ''
      );

      setFormat(
        slot?.meeting_format || 'online'
      );

      setError('');
      setFieldErrors({});

      dialog.showModal();

    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen, slot, selectedDate]);

  // =====================================
  // SAVE AVAILABILITY
  // =====================================

  async function handleSubmit(event) {
    event.preventDefault();

    if (saving) return;

    setError('');

    const nextErrors = {};

    if (!date) {
      nextErrors.date = 'Choose a date for this slot.';
    }

    if (!startTime) {
      nextErrors.start = 'Choose a start time.';
    }

    if (!endTime) {
      nextErrors.end = 'Choose an end time.';
    }

    if (startTime && endTime) {
      if (duration <= 0) {
        nextErrors.end = 'End time must be after the start time.';
      } else if (duration < 15) {
        nextErrors.end = 'Slots need to be at least 15 minutes long.';
      } else if (duration > 240) {
        nextErrors.end = 'Slots can be at most 4 hours long.';
      }
    }

    if (date && startTime) {
      const start = new Date(`${date}T${startTime}:00+08:00`);

      if (Number.isNaN(start.getTime()) || start <= new Date()) {
        nextErrors.date = 'Choose a date and time in the future.';
      }
    }

    if (!['online', 'in_person'].includes(format)) {
      nextErrors.format = 'Choose a meeting format.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);

      const targetId = nextErrors.date
        ? 'slot-date'
        : nextErrors.start
          ? 'slot-start'
          : nextErrors.end
            ? 'slot-end'
            : 'slot-format';

      const target = document.getElementById(targetId);

      if (target && typeof target.focus === 'function') {
        target.focus();
      }

      return;
    }

    setFieldErrors({});
    setSaving(true);

    try {
      await onSave({
        id: slot?.id,
        date,
        start_time: `${startTime}:00`,
        end_time: `${endTime}:00`,
        meeting_format: format,
      });

      onClose();

    } catch (err) {
      setError(
        err.message || 'Unable to save time slot.'
      );

    } finally {
      setSaving(false);
    }
  }

  // =====================================
  // MODAL INTERFACE
  // =====================================

  return (
    <dialog
      ref={dialogRef}
      className="mm-modal"
      aria-labelledby="availability-modal-title"
      aria-describedby="availability-modal-description"
      onCancel={(event) => {
        event.preventDefault();

        if (!saving) {
          onClose();
        }
      }}
    >
      <form
        className="mm-stack"
        onSubmit={handleSubmit}
        aria-busy={saving}
      >
        <div>
          <h2 id="availability-modal-title">
            {slot
              ? 'Edit time slot'
              : 'Add time slot'}
          </h2>

          <p
            id="availability-modal-description"
            className="mm-section-description"
          >
            {slot
              ? 'Update your consultation availability.'
              : 'Create a consultation time that students can book.'}
          </p>
        </div>

        {/* DATE */}

        <div className="mm-field">
          <label htmlFor="slot-date">
            Consultation date
          </label>

          <input
            id="slot-date"
            type="date"
            className="mm-input"
            value={date}
            min={getToday()}
            onChange={(event) => {
              setDate(event.target.value);
              clearFieldError('date');
            }}
            disabled={saving}
            aria-invalid={fieldErrors.date ? 'true' : undefined}
            aria-describedby={fieldErrors.date ? 'slot-date-error' : undefined}
            required
          />

          {fieldErrors.date && (
            <p className="mm-field-error" id="slot-date-error" role="alert">
              {fieldErrors.date}
            </p>
          )}
        </div>

        {/* TIME RANGE */}

        <div className="mm-time-fields">
          <div className="mm-field">
            <label htmlFor="slot-start">
              Start time
            </label>

            <input
              id="slot-start"
              type="time"
              className="mm-input"
              value={startTime}
              onChange={(event) => {
                setStartTime(event.target.value);
                clearFieldError('start');
                clearFieldError('end');
              }}
              disabled={saving}
              aria-invalid={fieldErrors.start ? 'true' : undefined}
              aria-describedby={fieldErrors.start ? 'slot-start-error' : undefined}
              required
            />

            {fieldErrors.start && (
              <p className="mm-field-error" id="slot-start-error" role="alert">
                {fieldErrors.start}
              </p>
            )}
          </div>

          <div className="mm-field">
            <label htmlFor="slot-end">
              End time
            </label>

            <input
              id="slot-end"
              type="time"
              className="mm-input"
              value={endTime}
              onChange={(event) => {
                setEndTime(event.target.value);
                clearFieldError('end');
              }}
              disabled={saving}
              aria-invalid={fieldErrors.end ? 'true' : undefined}
              aria-describedby={fieldErrors.end ? 'slot-end-error' : undefined}
              required
            />

            {fieldErrors.end && (
              <p className="mm-field-error" id="slot-end-error" role="alert">
                {fieldErrors.end}
              </p>
            )}
          </div>
        </div>

        <p className="mm-field-hint">
          All times are in Malaysia Time (MYT). Slots can run from 15
          minutes up to 4 hours.
        </p>

        {/* CONSULTATION DURATION */}

        {startTime && endTime && (
          duration > 0 ? (
            <div
              className="mm-duration-summary"
              role="status"
            >
              <span>Consultation duration</span>

              <strong>
                {formatDuration(duration)}
              </strong>
            </div>
          ) : (
            <p className="mm-error" role="status">
              End time must be after start time.
            </p>
          )
        )}

        {/* MEETING FORMAT */}

        <div className="mm-field">
          <label htmlFor="slot-format">
            Meeting format
          </label>

          <select
            id="slot-format"
            className="mm-input"
            value={format}
            onChange={(event) => {
              setFormat(event.target.value);
              clearFieldError('format');
            }}
            disabled={saving}
            aria-invalid={fieldErrors.format ? 'true' : undefined}
            aria-describedby={fieldErrors.format ? 'slot-format-error' : undefined}
            required
          >
            <option value="online">
              Online consultation
            </option>

            <option value="in_person">
              In-person consultation
            </option>
          </select>

          {fieldErrors.format && (
            <p className="mm-field-error" id="slot-format-error" role="alert">
              {fieldErrors.format}
            </p>
          )}
        </div>

        <div className="mm-info-message">
          Consultation slots must not overlap
          with your existing active availability.
        </div>

        {/* ERROR MESSAGE */}

        <FeedbackMessage type="error" title="Unable to save time slot" message={error} />

        {/* MODAL ACTIONS */}

        <div className="mm-actions">
          <button
            type="button"
            className="mm-button mm-button-secondary"
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </button>

          <button
            type="submit"
            className="mm-button"
            disabled={saving}
          >
            {saving
              ? 'Saving...'
              : slot
              ? 'Save changes'
              : 'Add time slot'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
