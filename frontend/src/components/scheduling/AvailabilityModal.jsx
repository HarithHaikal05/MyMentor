
import { useEffect, useRef, useState } from 'react';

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
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;

    if (isOpen) {
      setDate(slot?.date || selectedDate || '');
      setStartTime(
        slot?.start_time?.slice(0, 5) || ''
      );
      setEndTime(
        slot?.end_time?.slice(0, 5) || ''
      );
      setFormat(slot?.meeting_format || 'online');
      setError('');

      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen, slot, selectedDate]);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    if (!date || !startTime || !endTime) {
      setError('Please complete all required fields.');
      return;
    }

    if (endTime <= startTime) {
      setError('End time must be after start time.');
      return;
    }

    const start = new Date(
      `${date}T${startTime}:00+08:00`
    );

    if (start <= new Date()) {
      setError('Availability must be in the future.');
      return;
    }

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

  return (
    <dialog
      ref={dialogRef}
      className="mm-modal"
      aria-labelledby="availability-modal-title"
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
      >
        <h2 id="availability-modal-title">
          {slot ? 'Edit time slot' : 'Add time slot'}
        </h2>

        <p className="mm-muted">
          Set a consultation time for your students.
        </p>

        <div className="mm-field">
          <label htmlFor="slot-date">Date</label>

          <input
            id="slot-date"
            type="date"
            className="mm-input"
            value={date}
            onChange={(event) =>
              setDate(event.target.value)
            }
            disabled={saving}
            required
          />
        </div>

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
              onChange={(event) =>
                setStartTime(event.target.value)
              }
              disabled={saving}
              required
            />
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
              onChange={(event) =>
                setEndTime(event.target.value)
              }
              disabled={saving}
              required
            />
          </div>
        </div>

        <div className="mm-field">
          <label htmlFor="slot-format">
            Meeting format
          </label>

          <select
            id="slot-format"
            className="mm-input"
            value={format}
            onChange={(event) =>
              setFormat(event.target.value)
            }
            disabled={saving}
          >
            <option value="online">
              Online consultation
            </option>

            <option value="in_person">
              In-person consultation
            </option>
          </select>
        </div>

        {error && (
          <p className="mm-error" role="alert">
            {error}
          </p>
        )}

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
            {saving ? 'Saving...' : 'Save time slot'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
