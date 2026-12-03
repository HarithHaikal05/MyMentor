
import StatusBadge from './StatusBadge';
import { formatTime } from './TimeSlot';

function formatDate(date) {
  if (!date) return '—';

  return new Date(`${date}T00:00:00`)
    .toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
}

export default function AppointmentTable({
  appointments = [],
  role = 'student',
  onView,
  onCancel,
}) {
  if (appointments.length === 0) {
    return (
      <div className="mm-empty">
        No appointments found.
      </div>
    );
  }

  return (
    <div className="mm-table-wrapper">
      <table className="mm-table mm-appointment-table">
        <thead>
          <tr>
            <th>Consultation</th>

            {role === 'lecturer' && (
              <th>Student</th>
            )}

            <th>Date</th>
            <th>Status</th>
            <th>Action</th>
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

            return (
              <tr key={appointment.id}>
                <td>
                  <strong>
                    {appointment.purpose}
                  </strong>
                </td>

                {role === 'lecturer' && (
                  <td>
                    {appointment.student_name}
                  </td>
                )}

                <td>
                  {formatDate(slot.date)}

                  <p className="mm-muted mm-table-time">
                    {formatTime(slot.start_time)}
                  </p>
                </td>

                <td>
                  <StatusBadge
                    status={appointment.status}
                  />
                </td>

                <td>
                  <div className="mm-actions">
                    {onView && (
                      <button
                        type="button"
                        className="mm-text-button"
                        onClick={() =>
                          onView(appointment)
                        }
                      >
                        View appointment
                      </button>
                    )}

                    {canCancel && onCancel && (
                      <button
                        type="button"
                        className="mm-text-button mm-text-danger"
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
