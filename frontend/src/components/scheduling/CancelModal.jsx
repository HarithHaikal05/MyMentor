import {
  useEffect,
  useRef,
  useState,
} from 'react';

import { formatTime } from '../../lib/format';

function formatDate(date) {
  if (!date) return 'Not specified';

  return new Date(
    `${date}T00:00:00`
  ).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function getMeetingFormat(appointment) {
  const format =
    appointment?.slot_details?.meeting_format ||
    appointment?.meeting_format;

  if (format === 'online') {
    return 'Online consultation';
  }

  if (format === 'in_person') {
    return 'In-person consultation';
  }

  return 'Not specified';
}

export default function CancelModal({
  isOpen,
  appointment,
  onClose,
  onConfirm,
}) {
  const dialogRef = useRef(null);
  const submittingRef = useRef(false);

  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] =
    useState(false);

  const appointmentId = appointment?.id;
  const slot = appointment?.slot_details;

  useEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog) return;

    if (isOpen) {
      // Reset the form each time the dialog is opened.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setReason('');
      setError('');

      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen, appointmentId]);

  async function handleSubmit(event) {
    event.preventDefault();

    if (submittingRef.current) return;

    const trimmedReason = reason.trim();

    if (!trimmedReason) {
      setError(
        'A cancellation reason is required.'
      );
      return;
    }

    if (!appointment) {
      setError(
        'Appointment information is unavailable.'
      );
      return;
    }

    if (appointment.status !== 'scheduled') {
      setError(
        'Only scheduled appointments can be cancelled.'
      );
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setError('');

    try {
      await onConfirm(
        appointment.id,
        trimmedReason
      );

      onClose();
    } catch (err) {
      setError(
        err.message ||
        'Unable to cancel appointment.'
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="mm-modal mm-cancel-modal"
      aria-labelledby="cancel-modal-title"
      aria-describedby="cancel-modal-description"
      onCancel={(event) => {
        event.preventDefault();

        if (!submittingRef.current) {
          onClose();
        }
      }}
    >
      <form
        className="mm-stack"
        onSubmit={handleSubmit}
        aria-busy={submitting}
      >
        <div className="mm-cancel-heading">
          <div
            className="mm-cancel-icon"
            aria-hidden="true"
          >
            !
          </div>

          <div>
            <h2 id="cancel-modal-title">
              Cancel appointment?
            </h2>

            <p
              id="cancel-modal-description"
              className="mm-muted"
            >
              Please provide a reason for
              cancelling this consultation.
            </p>
          </div>
        </div>

        {appointment && (
          <section
            className="mm-cancel-summary"
            aria-label="Appointment summary"
          >
            <h3>
              {appointment.purpose ||
                'Academic consultation'}
            </h3>

            <dl className="mm-summary-list">
              <div>
                <dt>Date</dt>

                <dd>
                  {formatDate(slot?.date)}
                </dd>
              </div>

              <div>
                <dt>Time</dt>

                <dd>
                  {slot?.start_time &&
                  slot?.end_time
                    ? `${formatTime(slot.start_time)} – ${formatTime(slot.end_time)}`
                    : 'Not specified'}
                </dd>
              </div>

              <div>
                <dt>Meeting format</dt>

                <dd>
                  {getMeetingFormat(appointment)}
                </dd>
              </div>
            </dl>
          </section>
        )}

        <div className="mm-field">
          <label htmlFor="cancellation-reason">
            Cancellation reason *
          </label>

          <textarea
            id="cancellation-reason"
            className="mm-input mm-topic-input"
            placeholder="Enter your reason for cancelling..."
            value={reason}
            onChange={(event) => {
              setReason(event.target.value);

              if (error) {
                setError('');
              }
            }}
            aria-invalid={Boolean(error)}
            aria-describedby={
              error
                ? 'cancellation-hint cancellation-error'
                : 'cancellation-hint'
            }
            disabled={submitting}
            required
          />

          <p
            id="cancellation-hint"
            className="mm-field-hint"
          >
            Your reason will be recorded with
            the cancelled appointment.
          </p>
        </div>

        <div className="mm-cancellation-note">
          <strong>
            Before you cancel
          </strong>

          <p>
            This appointment will be cancelled.
            The time slot may become available
            for another booking.
          </p>
        </div>

        {error && (
          <p
            id="cancellation-error"
            className="mm-error"
            role="alert"
          >
            {error}
          </p>
        )}

        <div className="mm-actions mm-cancel-actions">
          <button
            type="button"
            className="mm-button mm-button-secondary"
            onClick={onClose}
            disabled={submitting}
          >
            Keep appointment
          </button>

          <button
            type="submit"
            className="mm-button mm-button-danger"
            disabled={
              submitting || !appointment
            }
          >
            {submitting
              ? 'Cancelling...'
              : 'Confirm cancellation'}
          </button>
        </div>
      </form>
    </dialog>
  );
}