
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


  // =====================================
  // RETRIEVE SELECTED APPOINTMENT
  // =====================================

  const selectedAppointment = appointments.find(
    (appointment) =>
      appointment.id === selectedAppointmentId
  ) || null;


  // =====================================
  // MEETING FORMAT
  // =====================================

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


  // =====================================
  // APPOINTMENT DETAILS MODAL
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

    if (appointment.status !== 'scheduled') {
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

      {message && (

        <div
          className="mm-success-message"
          role="status"
        >
          {message}
        </div>

      )}


      {/* APPOINTMENTS TABLE */}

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


        <AppointmentTable
          appointments={filteredAppointments}
          role="student"
          onView={handleViewAppointment}
          onCancel={handleOpenCancel}
        />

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

            <h2 id="appointment-detail-title">
              Appointment details
            </h2>


            {/* APPOINTMENT STATUS */}

            <div>

              <StatusBadge
                status={selectedAppointment.status}
              />

            </div>


            {/* ACADEMIC ADVISOR */}

            <div>

              <p className="mm-muted">
                Academic advisor
              </p>

              <strong>
                {selectedAppointment.lecturer_name ||
                  'Not specified'}
              </strong>

            </div>


            {/* CONSULTATION TOPIC */}

            <div>

              <p className="mm-muted">
                Topic
              </p>

              <strong>
                {selectedAppointment.purpose}
              </strong>

            </div>


            {/* APPOINTMENT DATE */}

            <div>

              <p className="mm-muted">
                Date
              </p>

              <strong>
                {selectedAppointment.slot_details?.date ||
                  'Not specified'}
              </strong>

            </div>


            {/* APPOINTMENT TIME */}

            <div>

              <p className="mm-muted">
                Time
              </p>

              <strong>

                {selectedAppointment.slot_details?.start_time &&
                selectedAppointment.slot_details?.end_time ? (

                  <>
                    {formatTime(
                      selectedAppointment.slot_details.start_time
                    )}

                    {' – '}

                    {formatTime(
                      selectedAppointment.slot_details.end_time
                    )}
                  </>

                ) : (

                  'Not specified'

                )}

              </strong>

            </div>


            {/* MEETING FORMAT */}

            <div>

              <p className="mm-muted">
                Meeting format
              </p>

              <strong>
                {getMeetingFormat(selectedAppointment)}
              </strong>

            </div>


            {/* CANCELLATION REASON */}

            {selectedAppointment.status === 'cancelled' && (

              <div>

                <p className="mm-muted">
                  Cancellation reason
                </p>

                <p>
                  {selectedAppointment.cancellation_reason ||
                    'No reason recorded.'}
                </p>

              </div>

            )}


            {/* MODAL ACTIONS */}

            <div className="mm-actions">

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
