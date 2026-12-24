import { useEffect } from 'react';
import { Bell, CalendarDays, Clock, X } from 'lucide-react';
import { formatDateTime, formatWeekdayDate, initials } from '../lib/format';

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

export default function NotificationDetailModal({
  alert,
  lecturer,
  sessions = [],
  onClose,
}) {
  useEffect(() => {
    if (!alert) return undefined;
    function onKeyDown(event) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [alert, onClose]);

  if (!alert) return null;

  const meta = ALERT_META[alert.notification_type] || ALERT_META.GENERAL;
  const linkedSession = alert.appointment
    ? sessions.find((s) => s.id === alert.appointment)
    : null;
  const otherPerson = linkedSession
    ? lecturer
      ? linkedSession.student_name
      : linkedSession.lecturer_name
    : '';
  const relative = formatFriendlyRelative(alert.created_at);

  return (
    <div
      className="inbox-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="inbox-detail-title"
      onClick={onClose}
    >
      <div
        className={'inbox-modal tone-' + meta.tone}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="inbox-modal-top">
          <div className="inbox-modal-hero">
            <span className={'inbox-modal-emblem tone-' + meta.tone}>
              <Bell size={22} aria-hidden="true" />
            </span>
            <div>
              <div className="inbox-modal-badges">
                <span className={'inbox-modal-type tone-' + meta.tone}>
                  {meta.label}
                </span>
                <span
                  className={
                    'inbox-modal-status ' + (alert.is_read ? 'is-read' : 'is-unread')
                  }
                >
                  {alert.is_read ? 'Read' : 'New'}
                </span>
              </div>
              <p className="inbox-modal-time">
                <Clock size={14} aria-hidden="true" />
                {relative ? `${relative} · ` : ''}
                {formatDateTime(alert.created_at)}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="inbox-modal-close"
            aria-label="Close notification details"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>

        <h2 id="inbox-detail-title" className="inbox-modal-title">
          {alert.title}
        </h2>

        <p className="inbox-modal-message">
          {cleanNotificationMessage(alert.message)}
        </p>

        {linkedSession && (
          <div className="inbox-modal-grid">
            <div className="inbox-modal-card">
              <span className="inbox-modal-card-kicker">
                {lecturer ? 'Your mentee' : 'Your academic advisor'}
              </span>
              <div className="inbox-modal-person">
                <span className="inbox-modal-avatar" aria-hidden="true">
                  {initials(otherPerson)}
                </span>
                <div>
                  <strong>{otherPerson}</strong>
                  <small>
                    {lecturer ? 'Assigned student' : 'USM Academic Advisor'}
                  </small>
                </div>
              </div>
            </div>

            <div className="inbox-modal-card">
              <span className="inbox-modal-card-kicker">
                <CalendarDays size={14} aria-hidden="true" />
                Session details
              </span>
              <strong>{linkedSession.purpose}</strong>
              <small>
                {formatWeekdayDate(linkedSession.when.date)} ·{' '}
                {linkedSession.meeting_format === 'online'
                  ? 'Online consultation'
                  : 'In-person consultation'}
              </small>
            </div>
          </div>
        )}

        <div className="inbox-modal-footer">
          <p className="inbox-modal-hint">{meta.hint}</p>

          <div className="inbox-modal-actions">
            <button type="button" className="btn pale" onClick={onClose}>
              Got it
            </button>
            {alert.appointment && (
              <a
                className="btn"
                href={'#appointment?id=' + alert.appointment}
                onClick={onClose}
              >
                Open session details
              </a>
            )}
            {!alert.appointment &&
              alert.notification_type === 'NON_COMPLIANCE' &&
              lecturer && (
                <a className="btn" href="#cases" onClick={onClose}>
                  Review mentee cases
                </a>
              )}
            {!alert.appointment &&
              alert.notification_type === 'SLOT_AVAILABLE' &&
              !lecturer && (
                <a className="btn" href="#book" onClick={onClose}>
                  Browse available slots
                </a>
              )}
          </div>
        </div>
      </div>
    </div>
  );
}
