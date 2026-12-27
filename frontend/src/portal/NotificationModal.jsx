import { useEffect } from 'react';
import { Bell, CalendarDays, Clock, X } from 'lucide-react';
import { formatDateTime, formatWeekdayDate, initials } from '../lib/format';
import {
  cleanNotificationMessage,
  formatFriendlyRelative,
  getAlertMeta,
} from './notificationHelpers';

export default function NotificationDetailModal({
  alert,
  lecturer,
  sessions = [],
  people = [],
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

  const meta = getAlertMeta(alert.notification_type, { lecturer });
  const linkedSession = alert.appointment
    ? sessions.find((s) => s.id === alert.appointment)
    : null;
  const otherPerson = linkedSession
    ? lecturer
      ? linkedSession.student_name
      : linkedSession.lecturer_name
    : '';
  const linkedMentee =
    lecturer && linkedSession
      ? people.find((p) => p.id === linkedSession.student)
      : null;
  const menteeMeta = linkedMentee
    ? linkedMentee.year_of_study
      ? `Year ${linkedMentee.year_of_study}`
      : 'Assigned student'
    : 'Assigned student';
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
                    {lecturer ? menteeMeta : 'USM Academic Advisor'}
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
              alert.notification_type === 'NON_COMPLIANCE' &&
              !lecturer && (
                <a className="btn" href="#book" onClick={onClose}>
                  Book a consultation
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
