
import { useEffect, useRef, useState } from 'react';

import SchedulingLayout from '../../components/scheduling/SchedulingLayout';
import Calendar from '../../components/scheduling/Calendar';
import AvailabilityModal from '../../components/scheduling/AvailabilityModal';
import { formatTime } from '../../components/scheduling/TimeSlot';
import FeedbackMessage from '../../components/scheduling/FeedbackMessage';

function getToday() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kuala_Lumpur',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function formatDate(date) {
  if (!date) return 'Select a date';

  return new Date(`${date}T00:00:00`)
    .toLocaleDateString('en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
}

function getDuration(start, end) {
  if (!start || !end) return 0;

  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);

  return (eh * 60 + em) - (sh * 60 + sm);
}

function getMeetingFormat(format) {
  if (format === 'online') {
    return 'Online consultation';
  }

  if (format === 'in_person') {
    return 'In-person consultation';
  }

  return 'Not specified';
}

export default function ManageAvailability({
  lecturer,
  slots = [],
  appointments = [],
  navigation,
  onSave,
  onRemove,
  onViewBooking,
}) {
  const activeSlots = slots.filter(
    (slot) => slot.is_active
  );

  const availableDates = [
    ...new Set(
      activeSlots.map((slot) => slot.date)
    ),
  ].sort();

  // =====================================
  // COMPONENT STATE
  // =====================================

  const [selectedDate, setSelectedDate] = useState(
    availableDates.find(
      (date) => date >= getToday()
    ) || getToday()
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [editingSlot, setEditingSlot] = useState(null);
  const [slotToRemove, setSlotToRemove] = useState(null);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState('');
  const [message, setMessage] = useState('');

  const removeDialogRef = useRef(null);

  // =====================================
  // SLOT INFORMATION
  // =====================================

  function getBooking(slotId) {
    return appointments.find(
      (appointment) =>
        Number(appointment.slot) === Number(slotId) &&
        appointment.status !== 'cancelled'
    );
  }

  function hasHistory(slotId) {
    return appointments.some(
      (appointment) =>
        Number(appointment.slot) === Number(slotId)
    );
  }

  function getSlotStatus(slot) {
    if (slot.is_booked || getBooking(slot.id)) {
      return 'booked';
    }

    const start = new Date(
      `${slot.date}T${slot.start_time}+08:00`
    );

    if (start <= new Date()) {
      return 'expired';
    }

    return 'available';
  }

  const filteredSlots = activeSlots
    .filter((slot) => slot.date === selectedDate)
    .sort((a, b) =>
      a.start_time.localeCompare(b.start_time)
    );

  // =====================================
  // DAILY STATISTICS
  // =====================================

  const totalSlots = filteredSlots.length;

  const availableCount = filteredSlots.filter(
    (slot) => getSlotStatus(slot) === 'available'
  ).length;

  const bookedCount = filteredSlots.filter(
    (slot) => getSlotStatus(slot) === 'booked'
  ).length;

  const unavailableCount =
    totalSlots - availableCount - bookedCount;

  // =====================================
  // ADD AND EDIT AVAILABILITY
  // =====================================

  function openAddModal() {
    setMessage('');
    setEditingSlot(null);
    setModalOpen(true);
  }

  function openEditModal(slot) {
    setMessage('');
    setEditingSlot(slot);
    setModalOpen(true);
  }

  async function handleSave(data) {
    await onSave(data);

    setSelectedDate(data.date);

    setMessage(
      data.id
        ? 'Time slot updated successfully.'
        : 'Time slot added successfully.'
    );
  }

  // =====================================
  // REMOVE CONFIRMATION MODAL
  // =====================================

  useEffect(() => {
    const dialog = removeDialogRef.current;

    if (!dialog) return;

    if (slotToRemove && !dialog.open) {
      dialog.showModal();
    } else if (!slotToRemove && dialog.open) {
      dialog.close();
    }
  }, [slotToRemove]);

  function openRemoveModal(slot) {
    setMessage('');
    setRemoveError('');
    setSlotToRemove(slot);
  }

  function closeRemoveModal() {
    if (removing) return;

    setSlotToRemove(null);
    setRemoveError('');
  }

  async function handleRemove() {
    if (!slotToRemove || removing) return;

    setRemoving(true);
    setRemoveError('');

    try {
      await onRemove(slotToRemove.id);

      setSlotToRemove(null);

      setMessage(
        'Time slot removed successfully.'
      );
    } catch (err) {
      setRemoveError(
        err.message || 'Unable to remove time slot.'
      );
    } finally {
      setRemoving(false);
    }
  }

  // =====================================
  // PAGE INTERFACE
  // =====================================

  return (
    <SchedulingLayout
      role="lecturer"
      userName={lecturer.name}
      activePage="Availability"
      title="Manage availability"
      description="Set the consultation times that students can book."
      navigation={navigation}
      headerAction={
        <button
          type="button"
          className="mm-button"
          onClick={openAddModal}
        >
          + Add time slot
        </button>
      }
    >
      {message && (
        <div
          className="mm-success-message"
          role="status"
        >
          {message}
        </div>
      )}

      {/* DAILY AVAILABILITY STATISTICS */}

      <section
        className="mm-stat-grid"
        aria-label="Availability statistics for selected date"
      >
        <div className="mm-card mm-stat-card">
          <p className="mm-stat-label">
            Total time slots
          </p>

          <strong className="mm-stat-value">
            {totalSlots}
          </strong>

          <p className="mm-field-hint">
            Selected date
          </p>
        </div>

        <div className="mm-card mm-stat-card">
          <p className="mm-stat-label">
            Available slots
          </p>

          <strong className="mm-stat-value mm-stat-green">
            {availableCount}
          </strong>

          <p className="mm-field-hint">
            Open for booking
          </p>
        </div>

        <div className="mm-card mm-stat-card">
          <p className="mm-stat-label">
            Booked slots
          </p>

          <strong className="mm-stat-value">
            {bookedCount}
          </strong>

          <p className="mm-field-hint">
            Reserved by students
          </p>
        </div>
      </section>

      {/* AVAILABILITY TABLE */}

      <section
        className="mm-card mm-table-card"
        aria-labelledby="availability-heading"
      >
        <div className="mm-table-heading">
          <div>
            <h2 id="availability-heading">
              {formatDate(selectedDate)}
            </h2>

            <p
              className="mm-section-description"
              role="status"
            >
              {totalSlots}{' '}
              {totalSlots === 1
                ? 'consultation slot'
                : 'consultation slots'}

              {unavailableCount > 0 &&
                ` · ${unavailableCount} unavailable`}
            </p>
          </div>

          <input
            type="date"
            className="mm-input mm-filter mm-date-filter"
            aria-label="Select availability date"
            value={selectedDate}
            onChange={(event) => {
              if (event.target.value) {
                setSelectedDate(event.target.value);
              }
            }}
          />
        </div>

        {filteredSlots.length === 0 ? (
          <div className="mm-empty mm-empty-state">
            <h3>No time slots for this date</h3>

            <p>
              {selectedDate < getToday()
                ? 'Select today or a future date to create consultation availability.'
                : 'Add a consultation time to allow students to book an appointment.'}
            </p>

            {selectedDate >= getToday() && (
              <button
                type="button"
                className="mm-button"
                onClick={openAddModal}
              >
                Add time slot
              </button>
            )}
          </div>
        ) : (
          <div
            className="mm-table-wrapper"
            role="region"
            aria-label="Consultation availability"
            tabIndex={0}
          >
            <table className="mm-table mm-availability-table">
              <caption className="mm-sr-only">
                Consultation slots for {selectedDate}
              </caption>

              <thead>
                <tr>
                  <th scope="col">Time</th>
                  <th scope="col">Format</th>
                  <th scope="col">Status</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>

              <tbody>
                {filteredSlots.map((slot) => {
                  const booking = getBooking(slot.id);
                  const status = getSlotStatus(slot);

                  const booked = status === 'booked';

                  const canEdit =
                    status === 'available' &&
                    !hasHistory(slot.id);

                  return (
                    <tr key={slot.id}>
                      <td>
                        <div className="mm-table-primary">
                          {formatTime(slot.start_time)}
                          {' – '}
                          {formatTime(slot.end_time)}
                        </div>

                        <p className="mm-table-secondary">
                          {getDuration(
                            slot.start_time,
                            slot.end_time
                          )}{' '}
                          minutes
                        </p>
                      </td>

                      <td>
                        {getMeetingFormat(
                          slot.meeting_format
                        )}
                      </td>

                      <td>
                        <span
                          className={`mm-status mm-status-${status}`}
                        >
                          {status === 'booked'
                            ? 'Booked'
                            : status === 'expired'
                            ? 'Unavailable'
                            : 'Available'}
                        </span>

                        {booked &&
                          booking?.student_name && (
                            <p className="mm-table-secondary">
                              {booking.student_name}
                            </p>
                          )}
                      </td>

                      <td>
                        <div className="mm-actions mm-table-actions">
                          {booked ? (
                            <button
                              type="button"
                              className="mm-text-button"
                              disabled={
                                !booking ||
                                !onViewBooking
                              }
                              onClick={() => {
                                if (booking) {
                                  onViewBooking(
                                    booking.id
                                  );
                                }
                              }}
                            >
                              View booking
                            </button>
                          ) : (
                            <>
                              {canEdit && (
                                <button
                                  type="button"
                                  className="mm-text-button"
                                  onClick={() =>
                                    openEditModal(slot)
                                  }
                                >
                                  Edit
                                </button>
                              )}

                              <button
                                type="button"
                                className="mm-text-button mm-text-danger"
                                onClick={() =>
                                  openRemoveModal(slot)
                                }
                              >
                                Remove
                              </button>
                            </>
                          )}
                        </div>

                        {!booked &&
                          hasHistory(slot.id) && (
                            <p className="mm-table-secondary">
                              Editing restricted due
                              to booking history.
                            </p>
                          )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* CALENDAR AND AVAILABILITY GUIDE */}

      <div className="mm-availability-bottom">
        <Calendar
          availableDates={availableDates}
          selectedDate={selectedDate}
          onDateSelect={setSelectedDate}
          allowAllDates
        />

        <section className="mm-card mm-stack">
          <div>
            <h2>How availability works</h2>

            <p className="mm-section-description">
              Manage your academic consultation
              schedule.
            </p>
          </div>

          <div className="mm-guide-item">
            <span className="mm-status mm-status-available">
              Available
            </span>

            <p>
              Students assigned to you can book
              this consultation slot.
            </p>
          </div>

          <div className="mm-guide-item">
            <span className="mm-status mm-status-booked">
              Booked
            </span>

            <p>
              A student has reserved this slot.
              Booked slots cannot be edited or
              removed directly.
            </p>
          </div>

          <div className="mm-guide-item">
            <span className="mm-status mm-status-expired">
              Unavailable
            </span>

            <p>
              The consultation start time has
              passed and the slot is no longer
              open for booking.
            </p>
          </div>

          <div className="mm-info-message">
            All consultation times are displayed
            in Malaysia Time (MYT).
          </div>
        </section>
      </div>

      {/* ADD / EDIT MODAL */}

      <AvailabilityModal
        isOpen={modalOpen}
        slot={editingSlot}
        selectedDate={
          selectedDate < getToday()
            ? getToday()
            : selectedDate
        }
        onClose={() => setModalOpen(false)}
        onSave={handleSave}
      />

      {/* REMOVE CONFIRMATION MODAL */}

      <dialog
        ref={removeDialogRef}
        className="mm-modal"
        aria-labelledby="remove-slot-title"
        onCancel={(event) => {
          event.preventDefault();
          closeRemoveModal();
        }}
      >
        {slotToRemove && (
          <div
            className="mm-stack"
            aria-busy={removing}
          >
            <h2 id="remove-slot-title">
              Remove time slot?
            </h2>

            <p className="mm-section-description">
              Students will no longer be able to
              book this consultation slot.
            </p>

            <dl className="mm-detail-list">
              <div>
                <dt>Date</dt>
                <dd>
                  {formatDate(slotToRemove.date)}
                </dd>
              </div>

              <div>
                <dt>Time</dt>
                <dd>
                  {formatTime(
                    slotToRemove.start_time
                  )}
                  {' – '}
                  {formatTime(
                    slotToRemove.end_time
                  )}
                </dd>
              </div>

              <div>
                <dt>Meeting format</dt>
                <dd>
                  {getMeetingFormat(
                    slotToRemove.meeting_format
                  )}
                </dd>
              </div>
            </dl>

            <div className="mm-cancellation-note">
              Existing appointment history will
              be preserved.
            </div>

            {removeError && (
              <p className="mm-error" role="alert">
                {removeError}
              </p>
            )}

            <div className="mm-actions">
              <button
                type="button"
                className="mm-button mm-button-secondary"
                disabled={removing}
                onClick={closeRemoveModal}
              >
                Keep time slot
              </button>

              <button
                type="button"
                className="mm-button mm-button-danger"
                disabled={removing}
                onClick={handleRemove}
              >
                {removing
                  ? 'Removing...'
                  : 'Remove time slot'}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </SchedulingLayout>
  );
}
