
import { useEffect, useRef, useState } from 'react';

import SchedulingLayout from '../../components/scheduling/SchedulingLayout';
import AppointmentTable from '../../components/scheduling/AppointmentTable';
import CancelModal from '../../components/scheduling/CancelModal';
import StatusBadge from '../../components/scheduling/StatusBadge';
import { formatTime } from '../../lib/format';
import FeedbackMessage from '../../components/scheduling/FeedbackMessage';

function formatDate(date) {
  if (!date) return 'Not specified';

  return new Date(`${date}T00:00:00`)
    .toLocaleDateString('en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
}

function getMeetingFormat(appointment) {
  const format =
    appointment.slot_details?.meeting_format ||
    appointment.meeting_format;

  if (format === 'online') {
    return 'Online consultation';
  }

  if (format === 'in_person') {
    return 'In-person consultation';
  }

  return 'Not specified';
}

export default function ManageAppointments({
  lecturer,
  appointments = [],
  navigation,
  onCancel,
  onOpenSummary,
  initialAppointmentId = null,
  message = '',
}) {
  // =====================================
  // COMPONENT STATE
  // =====================================

  const [filter, setFilter] = useState('all');

  const [selectedId, setSelectedId] = useState(
    initialAppointmentId
  );

  const [
    appointmentToCancel,
    setAppointmentToCancel,
  ] = useState(null);

  const dialogRef = useRef(null);

  // =====================================
  // APPOINTMENT INFORMATION
  // =====================================

  const selectedAppointment = appointments.find(
    (appointment) =>
      selectedId !== null &&
      Number(appointment.id) === Number(selectedId)
  ) || null;

  const selectedSlot =
    selectedAppointment?.slot_details || {};

  const filteredAppointments = appointments.filter(
    (appointment) =>
      filter === 'all' ||
      appointment.status === filter
  );

  // =====================================
  // APPOINTMENT STATISTICS
  // =====================================

  const scheduledCount = appointments.filter(
    (appointment) =>
      appointment.status === 'scheduled'
  ).length;

  const incompleteCount = appointments.filter(
    (appointment) =>
      appointment.status === 'incomplete'
  ).length;

  const completedCount = appointments.filter(
    (appointment) =>
      appointment.status === 'completed'
  ).length;

  // =====================================
  // VIEW BOOKING FROM AVAILABILITY
  // =====================================

  useEffect(() => {
    if (initialAppointmentId !== null) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSelectedId(initialAppointmentId);
    }
  }, [initialAppointmentId]);

  // =====================================
  // DETAILS MODAL
  // =====================================

  useEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog) return;

    if (selectedAppointment && !dialog.open) {
      dialog.showModal();
    } else if (
      !selectedAppointment &&
      dialog.open
    ) {
      dialog.close();
    }
  }, [selectedAppointment]);

  // =====================================
  // CANCELLATION
  // =====================================

  function handleOpenCancel(appointment) {
    const slot = appointment.slot_details || {};

    const start = new Date(
      `${slot.date}T${slot.start_time}+08:00`
    );

    if (
      appointment.status !== 'scheduled' ||
      !(start > new Date())
    ) {
      return;
    }

    setAppointmentToCancel(appointment);
  }

  async function handleConfirmCancel(
    appointmentId,
    reason
  ) {
    const trimmedReason = reason.trim();

    if (!trimmedReason) {
      throw new Error(
        'Please provide a cancellation reason.'
      );
    }

    const updatedAppointment = await onCancel(
      appointmentId,
      trimmedReason
    );

    setAppointmentToCancel(null);

    return updatedAppointment;
  }

  // =====================================
  // PAGE INTERFACE
  // =====================================

  return (
    <SchedulingLayout
      role="lecturer"
      userName={lecturer.name}
      activePage="Appointments"
      title="Appointments"
      description="Review student bookings and monitor consultation progress."
      navigation={navigation}
    >
      <FeedbackMessage
        type="success"
        message={message}
      />

      {/* APPOINTMENT STATISTICS */}

      <section
        className="mm-stat-grid"
        aria-label="Appointment status summary"
      >
        <div className="mm-card mm-stat-card">
          <p className="mm-stat-label">
            Scheduled
          </p>

          <strong className="mm-stat-value">
            {scheduledCount}
          </strong>

          <button
            type="button"
            className="mm-text-button"
            onClick={() => setFilter('scheduled')}
          >
            View scheduled
          </button>
        </div>

        <div className="mm-card mm-stat-card">
          <p className="mm-stat-label">
            Incomplete
          </p>

          <strong className="mm-stat-value mm-stat-amber">
            {incompleteCount}
          </strong>

          <button
            type="button"
            className="mm-text-button"
            onClick={() => setFilter('incomplete')}
          >
            View incomplete
          </button>
        </div>

        <div className="mm-card mm-stat-card">
          <p className="mm-stat-label">
            Completed
          </p>

          <strong className="mm-stat-value mm-stat-green">
            {completedCount}
          </strong>

          <button
            type="button"
            className="mm-text-button"
            onClick={() => setFilter('completed')}
          >
            View completed
          </button>
        </div>
      </section>

      {/* APPOINTMENTS TABLE */}

      <section
        className="mm-card mm-table-card"
        aria-labelledby="lecturer-appointments-heading"
      >
        <div className="mm-table-heading">
          <div>
            <h2 id="lecturer-appointments-heading">
              All appointments
            </h2>

            <p
              className="mm-section-description"
              role="status"
            >
              Showing {filteredAppointments.length}
              {' of '}
              {appointments.length}{' '}
              {appointments.length === 1
                ? 'appointment'
                : 'appointments'}
            </p>
          </div>

          <select
            className="mm-input mm-filter"
            aria-label="Filter appointments by status"
            value={filter}
            onChange={(event) =>
              setFilter(event.target.value)
            }
          >
            <option value="all">
              All statuses
            </option>

            <option value="scheduled">
              Scheduled
            </option>

            <option value="incomplete">
              Incomplete
            </option>

            <option value="completed">
              Completed
            </option>

            <option value="cancelled">
              Cancelled
            </option>
          </select>
        </div>

        {appointments.length === 0 ? (
          <div className="mm-empty mm-empty-state">
            <h3>No student appointments yet</h3>

            <p>
              Student bookings will appear here
              when your consultation slots are
              reserved.
            </p>

            <a
              href="#availability"
              className="mm-button"
            >
              Manage availability
            </a>
          </div>

        ) : filteredAppointments.length === 0 ? (
          <div className="mm-empty mm-empty-state">
            <h3>No matching appointments</h3>

            <p>
              There are no appointments with
              the selected status.
            </p>

            <button
              type="button"
              className="mm-button mm-button-secondary"
              onClick={() => setFilter('all')}
            >
              View all appointments
            </button>
          </div>

        ) : (
          <AppointmentTable
            appointments={filteredAppointments}
            role="lecturer"
            onView={(appointment) =>
              setSelectedId(appointment.id)
            }
            onCancel={handleOpenCancel}
            onConsultationAction={onOpenSummary}
          />
        )}
      </section>

      {/* APPOINTMENT DETAILS MODAL */}

      <dialog
        ref={dialogRef}
        className="mm-modal"
        aria-labelledby="lecturer-detail-title"
        onCancel={(event) => {
          event.preventDefault();
          setSelectedId(null);
        }}
        onClose={() => setSelectedId(null)}
      >
        {selectedAppointment && (
          <div className="mm-stack">

            <div className="mm-detail-heading">
              <div>
                <h2 id="lecturer-detail-title">
                  Appointment details
                </h2>

                <p className="mm-section-description">
                  Appointment #{selectedAppointment.id}
                </p>
              </div>

              <StatusBadge
                status={selectedAppointment.status}
              />
            </div>

            <dl className="mm-detail-list">
              <div>
                <dt>Student</dt>
                <dd>
                  {selectedAppointment.student_name ||
                    'Not specified'}
                </dd>
              </div>

              <div>
                <dt>Consultation topic</dt>
                <dd>
                  {selectedAppointment.purpose}
                </dd>
              </div>

              <div>
                <dt>Date</dt>
                <dd>
                  {formatDate(selectedSlot.date)}
                </dd>
              </div>

              <div>
                <dt>Time</dt>
                <dd>
                  {selectedSlot.start_time &&
                  selectedSlot.end_time ? (
                    <>
                      {formatTime(
                        selectedSlot.start_time
                      )}
                      {' – '}
                      {formatTime(
                        selectedSlot.end_time
                      )}
                    </>
                  ) : (
                    'Not specified'
                  )}
                </dd>
              </div>

              <div>
                <dt>Meeting format</dt>
                <dd>
                  {getMeetingFormat(
                    selectedAppointment
                  )}
                </dd>
              </div>
            </dl>

            {selectedAppointment.status ===
              'cancelled' && (
              <div className="mm-cancellation-note">
                <strong>Cancellation reason</strong>

                <p>
                  {selectedAppointment.cancellation_reason ||
                    'No reason recorded.'}
                </p>
              </div>
            )}

            {selectedAppointment.status ===
              'incomplete' && (
              <div className="mm-info-message">
                This consultation is awaiting
                the required post-consultation
                submissions.
              </div>
            )}

            {selectedAppointment.status ===
              'completed' && (
              <div className="mm-success-message">
                This consultation has been
                marked as completed.
              </div>
            )}

            <div className="mm-actions">
              {selectedAppointment.status === 'incomplete' &&
                onOpenSummary && (
                <button
                  type="button"
                  className="mm-button"
                  onClick={() => {
                    const apt = selectedAppointment;
                    setSelectedId(null);
                    onOpenSummary(apt);
                  }}
                >
                  Submit summary
                </button>
              )}

              <button
                type="button"
                className="mm-button mm-button-secondary"
                onClick={() => setSelectedId(null)}
              >
                Close
              </button>
            </div>
          </div>
        )}
      </dialog>

      {/* CANCELLATION MODAL */}

      <CancelModal
        isOpen={Boolean(appointmentToCancel)}
        appointment={appointmentToCancel}
        onClose={() =>
          setAppointmentToCancel(null)
        }
        onConfirm={handleConfirmCancel}
      />
    </SchedulingLayout>
  );
}
