import { formatWeekdayDate } from '../lib/format';

export const ALERT_META = {
  SLOT_AVAILABLE: {
    label: 'New Consultation Slots',
    tone: 'purple',
    hint: 'Grab a time that fits your timetable before slots fill up.',
  },
  APPOINTMENT_BOOKED: {
    label: 'Booking Confirmed',
    tone: 'green',
    hint: 'Your session is on the calendar. Feel free to review the details anytime.',
  },
  APPOINTMENT_CANCELLED: {
    label: 'Session Cancelled',
    tone: 'rose',
    hint: 'Plans change — you can easily arrange a new time whenever you are ready.',
  },
  APPOINTMENT_STATUS: {
    label: 'Schedule Update',
    tone: 'purple',
    hint: 'Check your appointments tab to stay up to date or reply if needed.',
  },
  MEETING_24H: {
    label: 'Friendly Reminder',
    tone: 'amber',
    hint: 'Your consultation is coming up soon — jot down any questions you want to cover.',
  },
  SUMMARY_PENDING: {
    label: 'Follow-Up Waiting',
    tone: 'amber',
    hint: 'Completing your post-session notes helps keep your mentoring progress on track.',
  },
  REFLECTION_SUBMITTED: {
    label: 'Reflection Received',
    tone: 'green',
    hint: 'Your mentee has shared their takeaways and feedback from the session.',
  },
  NON_COMPLIANCE: {
    label: 'Mentee Check-In Needed',
    tone: 'rose',
    hint: 'Take a moment to review this student’s progress and reach out or follow up.',
  },
  ANNOUNCEMENT: {
    label: 'Advisor Announcement',
    tone: 'purple',
    hint: 'A group update sent directly by your academic advisor.',
  },
  ESCALATION_NOTICE: {
    label: 'Important Notice',
    tone: 'rose',
    hint: 'Please connect with your advisor or the school office so they can support you.',
  },
  GENERAL: {
    label: 'Mentoring Update',
    tone: 'purple',
    hint: 'Here is the latest update from your MyMentor portal.',
  },
};

export function cleanNotificationMessage(text) {
  if (!text) return '';
  return text
    .replace(/\s*\([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\)/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function formatFriendlyRelative(isoDate) {
  if (!isoDate) return '';
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins} min ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours} ${diffHours === 1 ? 'hour' : 'hours'} ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays} days ago`;
  return formatWeekdayDate(isoDate.slice(0, 10));
}
