
import StatusBadge from './StatusBadge';
import { formatTime } from '../../lib/format';

function formatDate(date) {
  if (!date) return '—';

  return new Date(`${date}T00:00:00`)
    .toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
}

function formatMeetingType(format) {
  switch (format) {
    case 'online':
      return 'Online consultation';

    case 'in_person':
      return 'In-person consultation';

    default:
      return 'Format not specified';
  }
}

export default function AppointmentTable({
  appointments = [],
  role = 'student',
  onView,
  onCancel,
  onConsultationAction,
}) {
  if (appointments.length === 0) {
    return (
      <div className="mm-empty mm-empty-state">
        <span className="mm-empty-icon" aria-hidden="true">▦</span>
        <h3>No appointments found</h3>

        <p>
          {role === 'lecturer' ? 'No student bookings match the current selection.' : 'No consultations match the current selection.'}
        </p>
      </div>
    );
  }

  return (
    <div
      className="mm-table-wrapper"
      role="region"
      aria-label="Appointment records"
      tabIndex={0}
    >
      <table className="mm-table mm-appointment-table">

        <caption className="mm-sr-only">
          {role === 'lecturer'
            ? 'Student consultation appointments'
            : 'Your consultation appointments'}
        </caption>

        <thead>
          <tr>
            <th scope="col">
              {role === 'lecturer'
                ? 'Student'
                : 'Consultation'}
            </th>

            <th scope="col">Date and time</th>

            <th scope="col">Status</th>

            <th scope="col">Action</th>
          </tr>
        </thead>

        <tbody>
          {appointments.map((appointment) => {
            const slot =
              appointment.slot_details || {};

            const start = new Date(
              `${slot.date}T${slot.start_time}+08:00`
            );

            const canCancel =
              appointment.status === 'scheduled' &&
              start > new Date();

            const primaryText =
              role === 'lecturer'
                ? appointment.student_name ||
                  'Unknown student'
                : appointment.purpose ||
                  'Consultation';

            const secondaryText =
              role === 'lecturer'
                ? appointment.purpose
                : appointment.lecturer_name;

            const meetingFormat =
              slot.meeting_format ||
              appointment.meeting_format;

            return (
              <tr key={appointment.id}>

                {/* CONSULTATION / STUDENT */}

                <td>
                  <div className="mm-table-primary">
                    {primaryText}
                  </div>

                  {secondaryText && (
                    <p className="mm-table-secondary">
                      {secondaryText}
                    </p>
                  )}
                </td>

                {/* DATE, TIME AND FORMAT */}

                <td>
                  <div className="mm-table-primary">
                    {formatDate(slot.date)}
                  </div>

                  <p className="mm-table-secondary">
                    {slot.start_time &&
                    slot.end_time ? (
                      <>
                        {formatTime(slot.start_time)}
                        {' – '}
                        {formatTime(slot.end_time)}
                      </>
                    ) : (
                      'Time not specified'
                    )}
                  </p>

                  <p className="mm-table-format">
                    {formatMeetingType(meetingFormat)}
                  </p>
                </td>

                {/* APPOINTMENT STATUS */}

                <td>
                  <StatusBadge
                    status={appointment.status}
                  />
                </td>

                {/* ACTIONS */}

                <td>
                  <div className="mm-actions mm-table-actions">

                    {onView && (
                      <button
                        type="button"
                        className="mm-text-button"
                        aria-label={
                          `View appointment ${appointment.id}: ${primaryText}`
                        }
                        onClick={() =>
                          onView(appointment)
                        }
                      >
                        View appointment
                      </button>
                    )}

                    {appointment.status === 'incomplete' &&
                      onConsultationAction && (
                      <button
                        type="button"
                        className="mm-text-button"
                        aria-label={
                          role === 'lecturer'
                            ? `Submit summary for appointment ${appointment.id}: ${primaryText}`
                            : `Submit reflection for appointment ${appointment.id}: ${primaryText}`
                        }
                        onClick={() =>
                          onConsultationAction(appointment)
                        }
                      >
                        {role === 'lecturer'
                          ? 'Submit summary'
                          : 'Submit reflection'}
                      </button>
                    )}

                    {canCancel && onCancel && (
                      <button
                        type="button"
                        className="mm-text-button mm-text-danger"
                        aria-label={
                          `Cancel appointment ${appointment.id}: ${primaryText}`
                        }
                        onClick={() =>
                          onCancel(appointment)
                        }
                      >
                        Cancel
                      </button>
                    )}

                  </div>
                </td>

              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
