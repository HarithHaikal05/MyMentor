
import { useEffect, useRef, useState } from 'react';

import SchedulingLayout from '../../components/scheduling/SchedulingLayout';
import AppointmentTable from '../../components/scheduling/AppointmentTable';
import CancelModal from '../../components/scheduling/CancelModal';
import StatusBadge from '../../components/scheduling/StatusBadge';
import { formatTime } from '../../components/scheduling/TimeSlot';

export default function MyAppointments({
  student,
  appointments = [],
  navigation,
  onCancel,
  message = '',
}) {
  const [filter, setFilter] = useState('all');

  const [selectedAppointment, setSelectedAppointment] =
    useState(null);

  const [appointmentToCancel, setAppointmentToCancel] =
    useState(null);

  const detailDialogRef = useRef(null);

  const filteredAppointments = appointments.filter(
    (appointment) =>
      filter === 'all' ||
      appointment.status === filter
  );

  useEffect(() => {
    const dialog = detailDialogRef.current;

    if (selectedAppointment && !dialog.open) {
      dialog.showModal();
    } else if (!selectedAppointment && dialog.open) {
      dialog.close();
    }
  }, [selectedAppointment]);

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
      {message && (
        <div className="mm-success-message" role="status">
          {message}
        </div>
      )}

      <section className="mm-card mm-table-card">
        <div className="mm-table-heading">
          <h2>All appointments</h2>

          <select
            className="mm-input mm-filter"
            aria-label="Filter appointments by status"
            value={filter}
            onChange={(event) =>
              setFilter(event.target.value)
            }
          >
            <option value="all">All statuses</option>
            <option value="scheduled">Scheduled</option>
            <option value="incomplete">Incomplete</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>

        <AppointmentTable
          appointments={filteredAppointments}
          role="student"
          onView={setSelectedAppointment}
          onCancel={setAppointmentToCancel}
        />
      </section>

      <dialog
        ref={detailDialogRef}
        className="mm-modal"
        aria-labelledby="appointment-detail-title"
        onCancel={(event) => {
          event.preventDefault();
          setSelectedAppointment(null);
        }}
      >
        {selectedAppointment && (
          <div className="mm-stack">
            <h2 id="appointment-detail-title">
              Appointment details
            </h2>

            <div>
              <StatusBadge
                status={selectedAppointment.status}
              />
            </div>

            <div>
              <p className="mm-muted">
                Academic advisor
              </p>

              <strong>
                {selectedAppointment.lecturer_name}
              </strong>
            </div>

            <div>
              <p className="mm-muted">Topic</p>

              <strong>
                {selectedAppointment.purpose}
              </strong>
            </div>

            <div>
              <p className="mm-muted">Date</p>

              <strong>
                {selectedAppointment.slot_details.date}
              </strong>
            </div>

            <div>
              <p className="mm-muted">Time</p>

              <strong>
                {formatTime(
                  selectedAppointment.slot_details.start_time
                )}
                {' – '}
                {formatTime(
                  selectedAppointment.slot_details.end_time
                )}
              </strong>
            </div>

            <div>
              <p className="mm-muted">Meeting format</p>

              <strong>
                {selectedAppointment.meeting_format === 'online'
                  ? 'Online consultation'
                  : selectedAppointment.meeting_format === 'in_person'
                  ? 'In-person consultation'
                  : 'Not specified'}
              </strong>
            </div>

            {selectedAppointment.status === 'cancelled' && (
              <div>
                <p className="mm-muted">
                  Cancellation reason
                </p>

                <p>
                  {selectedAppointment.cancellation_reason}
                </p>
              </div>
            )}

            <div className="mm-actions">
              <button
                type="button"
                className="mm-button mm-button-secondary"
                onClick={() =>
                  setSelectedAppointment(null)
                }
              >
                Close
              </button>
            </div>
          </div>
        )}
      </dialog>

      <CancelModal
        isOpen={Boolean(appointmentToCancel)}
        appointment={appointmentToCancel}
        onClose={() =>
          setAppointmentToCancel(null)
        }
        onConfirm={onCancel}
      />
    </SchedulingLayout>
  );
}
