import { useEffect } from 'react';

export default function StudentNoticeModal({ open, lecturer, semester, onClose }) {
  useEffect(() => {
    if (!open) return undefined;
    function onKeyDown(e) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const minSessions = semester?.min_sessions || 2;
  const notices = lecturer
    ? [
        'Keep your consultation hours updated so assigned mentees can book sessions.',
        'Review and confirm incoming appointment requests promptly.',
        'Submit a session summary after each completed meeting to verify attendance.',
        'Check the Feedback tab regularly to follow up on concerning reflections.',
      ]
    : [
        `Meet your academic advisor at least ${minSessions} times per semester.`,
        'Always be punctual once your consultation date and time are confirmed.',
        'Submit a brief reflection after each completed consultation session.',
        'Check your notifications regularly for new slots and reminders.',
      ];

  return (
    <div
      className="inbox-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="portal-notice-title"
      onClick={onClose}
    >
      <div
        className="inbox-modal student-notice-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="student-notice-head">
          <h2 id="portal-notice-title">Notice</h2>
          {semester?.semester_name && (
            <p className="student-notice-sub">{semester.semester_name}</p>
          )}
        </div>

        <ul className="student-notice-list">
          {notices.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>

        <div className="student-notice-actions">
          <button type="button" className="btn" onClick={onClose} autoFocus>
            Okay
          </button>
        </div>
      </div>
    </div>
  );
}
