import { formatWeekdayDate } from '../lib/format';

export const ALERT_META = {
  SLOT_AVAILABLE: {
    label: 'New Consultation Slots',
    shortLabel: 'Slots Open',
    ctaLabel: 'Browse slots',
    tone: 'green',
    hint: 'Grab a time that fits your timetable before slots fill up.',
  },
  APPOINTMENT_BOOKED: {
    label: 'Booking Confirmed',
    shortLabel: 'Booking',
    ctaLabel: 'Open booking',
    tone: 'green',
    hint: 'Your session is on the calendar. Feel free to review the details anytime.',
  },
  APPOINTMENT_CANCELLED: {
    label: 'Session Cancelled',
    shortLabel: 'Cancelled',
    ctaLabel: 'View schedule',
    tone: 'rose',
    hint: 'Plans change — you can easily arrange a new time whenever you are ready.',
  },
  APPOINTMENT_STATUS: {
    label: 'Schedule Update',
    shortLabel: 'Schedule',
    ctaLabel: 'View update',
    tone: 'purple',
    hint: 'Check your appointments tab to stay up to date or reply if needed.',
  },
  MEETING_24H: {
    label: 'Friendly Reminder',
    shortLabel: 'Reminder',
    ctaLabel: 'View session',
    tone: 'amber',
    hint: 'Your consultation is coming up soon — jot down any questions you want to cover.',
  },
  SUMMARY_PENDING: {
    label: 'Follow-Up Waiting',
    shortLabel: 'Follow-Up',
    ctaLabel: 'Open notes',
    tone: 'blue',
    hint: 'Completing your post-session notes helps keep your mentoring progress on track.',
  },
  REFLECTION_SUBMITTED: {
    label: 'Reflection Received',
    shortLabel: 'Reflection',
    ctaLabel: 'Read reflection',
    tone: 'blue',
    hint: 'Your mentee has shared their takeaways and feedback from the session.',
  },
  NON_COMPLIANCE: {
    label: 'Mentee Check-In Needed',
    shortLabel: 'Compliance',
    ctaLabel: 'Review mentee',
    tone: 'rose',
    hint: 'Take a moment to review progress and follow up on semester consultations.',
  },
  ANNOUNCEMENT: {
    label: 'Advisor Announcement',
    shortLabel: 'Announcement',
    ctaLabel: 'Read notice',
    tone: 'purple',
    hint: 'A group update sent directly by your academic advisor.',
  },
  ESCALATION_NOTICE: {
    label: 'Important Notice',
    shortLabel: 'Notice',
    ctaLabel: 'Read notice',
    tone: 'rose',
    hint: 'Please connect with your advisor or the school office so they can support you.',
  },
  GENERAL: {
    label: 'Mentoring Update',
    shortLabel: 'Update',
    ctaLabel: 'Read details',
    tone: 'purple',
    hint: 'Here is the latest update from your MyMentor portal.',
  },
};

export function getAlertMeta(notificationType, { lecturer = false } = {}) {
  if (notificationType === 'NON_COMPLIANCE' && !lecturer) {
    return {
      label: 'Consultation Reminder',
      shortLabel: 'Reminder',
      ctaLabel: 'Book a consultation',
      tone: 'amber',
      hint: 'Book a consultation slot with your academic advisor to stay on track this semester.',
    };
  }
  return ALERT_META[notificationType] || ALERT_META.GENERAL;
}

export function cleanNotificationMessage(text) {
  if (!text) return '';
  return text
    .replace(/\s*\([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\)/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function formatFriendlyRelative(isoDate, now = new Date()) {
  if (!isoDate) return '';
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.floor((startOfToday - startOfDate) / 86400000);

  if (diffDays <= 0) {
    const diffMins = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 60000));
    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins} min ago`;
    const diffHours = Math.floor(diffMins / 60);
    return `${diffHours} ${diffHours === 1 ? 'hr' : 'hrs'} ago`;
  }

  if (diffDays === 1) {
    const timeStr = date.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    });
    return `Yesterday, ${timeStr}`;
  }

  if (diffDays <= 6) {
    return `${diffDays} days ago`;
  }

  const sameYear = date.getFullYear() === now.getFullYear();
  if (sameYear) {
    return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  }
  return formatWeekdayDate(isoDate.slice(0, 10));
}
