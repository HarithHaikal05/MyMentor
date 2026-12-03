import { useEffect, useRef, useState } from 'react';

export default function CancelModal({
  isOpen,
  appointment,
  onClose,
  onConfirm,
}) {
  const dialogRef = useRef(null);

  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog) return;

    if (isOpen) {
      setReason('');
      setError('');

      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  async function handleSubmit(event) {
    event.preventDefault();

    if (!reason.trim()) {
      setError('A cancellation reason is required.');
      return;
    }

    if (!appointment) return;

    setSubmitting(true);
    setError('');

    try {
      await onConfirm(
        appointment.id,
        reason.trim()
      );

      onClose();
    } catch (err) {
      setError(
        err.message || 'Unable to cancel appointment.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="mm-modal"
      aria-labelledby="cancel-modal-title"
      onCancel={(event) => {
        event.preventDefault();

        if (!submitting) {
          onClose();
        }
      }}
    >
      <h2 id="cancel-modal-title">
        Cancel appointment
      </h2>

      <p className="mm-muted">
        Please provide a reason for cancelling
        this appointment.
      </p>

      <form onSubmit={handleSubmit}>
        <div className="mm-field">
          <label htmlFor="cancellation-reason">
            Cancellation reason *
          </label>

          <textarea
            id="cancellation-reason"
            className="mm-input"
            placeholder="Enter your cancellation reason..."
            value={reason}
            onChange={(event) =>
              setReason(event.target.value)
            }
            disabled={submitting}
            required
          />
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
            disabled={submitting}
          >
            Go back
          </button>

          <button
            type="submit"
            className="mm-button mm-button-danger"
            disabled={submitting}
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