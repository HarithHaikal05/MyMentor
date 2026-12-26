export function bookingLabel(a) {
  if (a.booking_status === 'rejected') return 'Rejected';
  if (a.status === 'cancelled')
    return a.cancellation_reason === 'Expired without approval' ? 'Expired' : 'Cancelled';
  if (a.attendance_status === 'not_attended') return 'Did not attend';
  if (a.status === 'completed') return 'Completed';
  if (a.status === 'incomplete') return 'Documentation pending';
  if (a.status === 'ended')
    return a.student_report || a.lecturer_report ? 'Attendance disputed' : 'Attendance unverified';
  if (a.verified_at) return 'Attended';
  if (a.lecturer_checkin || a.student_checkin) return 'In progress';
  return a.booking_status === 'pending' ? 'Pending approval' : 'Confirmed';
}
export function attendanceLabel(a) {
  if (a.attendance_status === 'not_attended') return 'Did not attend';
  if (a.verified_at || a.attendance_status === 'attended') return 'Attendance verified';
  if (a.student_report || a.lecturer_report) return 'Absence reported';
  return 'Attendance unverified';
}
