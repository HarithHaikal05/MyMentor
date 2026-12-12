
import { useEffect, useRef, useState } from 'react';

import SchedulingLayout from '../../components/scheduling/SchedulingLayout';
import AppointmentTable from '../../components/scheduling/AppointmentTable';
import CancelModal from '../../components/scheduling/CancelModal';
import StatusBadge from '../../components/scheduling/StatusBadge';
import { formatTime } from '../../components/scheduling/TimeSlot';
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

  switch (format) {
    case 'online':
      return 'Online consultation';

    case 'in_person':
      return 'In-person consultation';

    default:
      return 'Not specified';
  }
}

export default function MyAppointments({
  student,
  appointments = [],
  navigation,
  onCancel,
  onOpenReflection,
  message = '',
}) {
  // =====================================
  // COMPONENT STATE
  // =====================================

  const [filter, setFilter] = useState('all');

  const [
    selectedAppointmentId,
    setSelectedAppointmentId,
  ] = useState(null);

  const [
    appointmentToCancel,
    setAppointmentToCancel,
  ] = useState(null);

  const detailDialogRef = useRef(null);

  // =====================================
  // FILTER APPOINTMENTS
  // =====================================

  const filteredAppointments = appointments.filter(
    (appointment) =>
      filter === 'all' ||
      appointment.status === filter
  );

  const selectedAppointment =
    appointments.find(
      (appointment) =>
        appointment.id === selectedAppointmentId
    ) || null;

  const selectedSlot =
    selectedAppointment?.slot_details || {};

  // =====================================
  // DETAILS MODAL
  // =====================================

  useEffect(() => {
    const dialog = detailDialogRef.current;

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

  function handleViewAppointment(appointment) {
    setSelectedAppointmentId(appointment.id);
  }

  function handleCloseDetails() {
    setSelectedAppointmentId(null);
  }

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
      role="student"
      userName={student.name}
      activePage="Appointments"
      title="My appointments"
      description="Manage upcoming consultations and finish outstanding reflections."
      navigation={navigation}
      headerAction={
        <a
          href="#book"
          className="mm-button"
        >
          Book an appointment
        </a>
      }
    >
      {/* SUCCESS MESSAGE */}

      <FeedbackMessage
        type="success"
        message={message}
      />

      {/* APPOINTMENTS TABLE */}

      <section
        className="mm-card mm-table-card"
        aria-labelledby="appointments-heading"
      >
        <div className="mm-table-heading">
          <div>
            <h2 id="appointments-heading">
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

        {/* EMPTY APPOINTMENT HISTORY */}

        {appointments.length === 0 ? (
          <div className="mm-empty mm-empty-state">
            <h3>No appointments yet</h3>

            <p>
              Book your first consultation with your
              academic advisor to get started.
            </p>

            <a
              href="#book"
              className="mm-button"
            >
              Book an appointment
            </a>
          </div>

        ) : filteredAppointments.length === 0 ? (
          <div className="mm-empty mm-empty-state">
            <h3>No matching appointments</h3>

            <p>
              There are no appointments with the
              selected status.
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
            role="student"
            onView={handleViewAppointment}
            onCancel={handleOpenCancel}
            onConsultationAction={onOpenReflection}
          />
        )}
      </section>

      {/* APPOINTMENT DETAILS MODAL */}

      <dialog
        ref={detailDialogRef}
        className="mm-modal"
        aria-labelledby="appointment-detail-title"
        onCancel={(event) => {
          event.preventDefault();
          handleCloseDetails();
        }}
        onClose={handleCloseDetails}
      >
        {selectedAppointment && (
          <div className="mm-stack">

            <div className="mm-detail-heading">
              <div>
                <h2 id="appointment-detail-title">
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
                <dt>Academic advisor</dt>
                <dd>
                  {selectedAppointment.lecturer_name ||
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

            {/* CANCELLATION REASON */}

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

            {/* INCOMPLETE CONSULTATION */}

            {selectedAppointment.status ===
              'incomplete' && (
              <div className="mm-info-message">
                This consultation is awaiting
                the required post-consultation
                submissions.
              </div>
            )}

            {/* MODAL ACTIONS */}

            <div className="mm-actions">
              {selectedAppointment.status === 'incomplete' &&
                onOpenReflection && (
                <button
                  type="button"
                  className="mm-button"
                  onClick={() => {
                    const apt = selectedAppointment;
                    handleCloseDetails();
                    onOpenReflection(apt);
                  }}
                >
                  Submit reflection
                </button>
              )}

              <button
                type="button"
                className="mm-button mm-button-secondary"
                onClick={handleCloseDetails}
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
