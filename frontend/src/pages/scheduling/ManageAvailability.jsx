
import { useState } from 'react';

import SchedulingLayout from '../../components/scheduling/SchedulingLayout';
import Calendar from '../../components/scheduling/Calendar';
import AvailabilityModal from '../../components/scheduling/AvailabilityModal';
import { formatTime } from '../../components/scheduling/TimeSlot';

function formatDate(date) {
  return new Date(`${date}T00:00:00`)
    .toLocaleDateString('en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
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

  const [selectedDate, setSelectedDate] = useState(
    availableDates[0] ||
    new Date().toLocaleDateString('en-CA')
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [editingSlot, setEditingSlot] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const filteredSlots = activeSlots
    .filter((slot) => slot.date === selectedDate)
    .sort((a, b) =>
      a.start_time.localeCompare(b.start_time)
    );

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

  function openAddModal() {
    setEditingSlot(null);
    setModalOpen(true);
  }

  function openEditModal(slot) {
    setEditingSlot(slot);
    setModalOpen(true);
  }

  async function handleSave(data) {
    await onSave(data);

    setSelectedDate(data.date);
    setError('');

    setMessage(
      data.id
        ? 'Time slot updated successfully.'
        : 'Time slot added successfully.'
    );
  }

  async function handleRemove(slot) {
    const confirmed = window.confirm(
      'Are you sure you want to remove this time slot?'
    );

    if (!confirmed) return;

    setError('');
    setMessage('');

    try {
      await onRemove(slot.id);
      setMessage(
        'Time slot removed successfully.'
      );
    } catch (err) {
      setError(err.message);
    }
  }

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
          Add time slot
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

      {error && (
        <p className="mm-error" role="alert">
          {error}
        </p>
      )}

      <section className="mm-card mm-table-card">
        <div className="mm-table-heading">
          <h2>{formatDate(selectedDate)}</h2>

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

        <div className="mm-table-wrapper">
          <table className="mm-table mm-availability-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Format</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>

            <tbody>
              {filteredSlots.map((slot) => {
                const booking = getBooking(slot.id);
                const booked = Boolean(
                  slot.is_booked || booking
                );
                const hasEnded = new Date(
                  `${slot.date}T${slot.end_time}+08:00`
                ) <= new Date();

                const hasStarted = new Date(
                  `${slot.date}T${slot.start_time}+08:00`
                ) <= new Date();

                return (
                  <tr key={slot.id}>
                    <td>
                      <strong>
                        {formatTime(slot.start_time)}
                        {' – '}
                        {formatTime(slot.end_time)}
                      </strong>
                    </td>

                    <td>
                      {slot.meeting_format === 'online'
                        ? 'Online'
                        : slot.meeting_format === 'in_person'
                        ? 'In person'
                        : 'Not specified'}
                    </td>

                    <td>
                      <span
                        className={`mm-status ${
                          booked
                            ? 'mm-status-booked'
                            : hasEnded || hasStarted
                            ? 'mm-status-expired'
                            : 'mm-status-available'
                        }`}
                      >
                        {booked
                          ? 'Booked'
                          : hasEnded || hasStarted
                          ? 'Unavailable'
                          : 'Available'}
                      </span>
                    </td>

                    <td>
                      <div className="mm-actions">
                        {booked ? (
                          <button
                            type="button"
                            className="mm-text-button"
                            disabled={!booking}
                            onClick={() => {
                              if (booking) {
                                onViewBooking(booking.id);
                              }
                            }}
                          >
                            View booking
                          </button>
                        ) : (
                          <>
                            {!hasHistory(slot.id) &&
                              !hasStarted && (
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
                                handleRemove(slot)
                              }
                            >
                              Remove
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredSlots.length === 0 && (
                <tr>
                  <td colSpan={4}>
                    <div className="mm-empty">
                      No time slots for this date.
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <div className="mm-availability-bottom">
        <Calendar
          availableDates={availableDates}
          selectedDate={selectedDate}
          onDateSelect={setSelectedDate}
          allowAllDates
        />

        <section className="mm-card mm-stack">
          <h2>How availability works</h2>

          <p className="mm-muted">
            Students can only book time slots you
            mark as available.
          </p>

          <p className="mm-muted">
            Select a date to review bookings or
            add a consultation slot.
          </p>
        </section>
      </div>

      <AvailabilityModal
        isOpen={modalOpen}
        slot={editingSlot}
        selectedDate={selectedDate}
        onClose={() => setModalOpen(false)}
        onSave={handleSave}
      />
    </SchedulingLayout>
  );
}
