import { availableToStudents } from './workdays';
import { apiRequest } from '../lib/api';
import { getAppointments, getAvailabilitySlots } from '../services/schedulingApi';
import { notificationsApi } from '../modules/notifications/api';
import { getSentimentOverview } from '../sentiment/api';

export const localDate = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date());
export const timeKey = (slot) => slot.date + 'T' + slot.start_time;
const sortSlots = (a, b) => timeKey(a).localeCompare(timeKey(b));
export async function loadPortal(user) {
  const lecturer = user.role === 'lecturer';
  // History reconciles expired appointments before the schedule is read.
  const [history, terms, alerts, students, sentiment] = await Promise.allSettled([
    apiRequest('/history/', { base: '/api/consultation' }),
    notificationsApi.getSemesters(),
    notificationsApi.getAlerts(user.role.toUpperCase()),
    lecturer ? apiRequest('/advisees/', { base: '/api/accounts' }) : [],
    lecturer ? getSentimentOverview() : null,
  ]);
  const [appointments, slots, workflow] = await Promise.all([
    getAppointments(),
    getAvailabilitySlots(),
    apiRequest('/requests/', { base: '/api/scheduling' }),
  ]);
  const warnings = [history, terms, alerts, students].flatMap((r, i) =>
    r.status === 'rejected'
      ? [['Session records', 'Semester dates', 'Inbox', 'Assigned students'][i]]
      : [],
  );
  const today = localDate();
  const semester = terms.value?.find(
    (s) => s.is_active && s.start_date <= today && s.end_date >= today,
  );
  const records = new Map(history.value?.map((r) => [r.appointment_id, r]));
  const sessions = appointments
    .map((a) => ({ ...a, when: a.slot_details, record: records.get(a.id) }))
    .sort((a, b) => sortSlots(a.when, b.when));
  const upcoming = sessions.filter(
    (a) => a.status === 'scheduled' && a.booking_status === 'accepted',
  );
  const pendingBookings = sessions.filter(
    (a) => a.status === 'scheduled' && a.booking_status === 'pending',
  );
  const past = sessions.filter((a) => ['completed', 'incomplete'].includes(a.status)).reverse();
  const due = past.filter(
    (a) =>
      a.status === 'incomplete' &&
      a.attendance_status !== 'not_attended' &&
      a.record &&
      (a.record.status === 'PENDING_BOTH' ||
        a.record.status === (lecturer ? 'PENDING_LECTURER' : 'PENDING_STUDENT')),
  );
  const completed = sessions.filter(
    (a) =>
      (a.verified_at || a.status === 'completed') &&
      a.status !== 'cancelled' &&
      (!semester || (a.when.date >= semester.start_date && a.when.date <= semester.end_date)),
  );
  const people =
    students.value?.map((s) => ({
      ...s,
      count: completed.filter((a) => a.student === s.id).length,
    })) || [];
  return {
    requests: workflow.requests,
    blocked: workflow.blocked,
    warnings,
    lecturer,
    today,
    semester,
    people,
    sentimentSummary: sentiment.status === 'fulfilled' ? sentiment.value?.summary || null : null,
    sentimentItems: sentiment.status === 'fulfilled' ? sentiment.value?.items || [] : [],
    alerts: alerts.value || [],
    sessions,
    upcoming,
    pendingBookings,
    past,
    due,
    completed,
    slots: slots
      .filter((s) => lecturer || availableToStudents(s, Date.now(), workflow.blocked))
      .sort(sortSlots),
  };
}
