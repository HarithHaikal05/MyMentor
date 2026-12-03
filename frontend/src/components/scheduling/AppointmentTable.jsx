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
      <table className="mm-table">
        <thead>
          <tr>
            <th>Date and time</th>

            <th>
              {role === 'lecturer'
                ? 'Student'
                : 'Academic advisor'}
            </th>

            <th>Topic</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>

        <tbody>
          {appointments.map((appointment) => {
            const slot =
              appointment.slot_details || {};

            const startDateTime = new Date(
              `${slot.date}T${slot.start_time}+08:00`
            );

            const canCancel =
              appointment.status === 'scheduled' &&
              startDateTime > new Date();

            return (
              <tr key={appointment.id}>
                <td>
                  <strong>
                    {formatDate(slot.date)}
                  </strong>

                  <p className="mm-muted">
                    {formatTime(slot.start_time)}
                    {' – '}
                    {formatTime(slot.end_time)}
                  </p>
                </td>

                <td>
                  {role === 'lecturer'
                    ? appointment.student_name
                    : appointment.lecturer_name}
                </td>

                <td>{appointment.purpose}</td>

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
                        className="mm-button mm-button-secondary"
                        onClick={() =>
                          onView(appointment)
                        }
                      >
                        View
                      </button>
                    )}

                    {canCancel && onCancel && (
                      <button
                        type="button"
                        className="mm-button mm-button-secondary"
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