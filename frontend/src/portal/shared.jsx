import { ArrowRight, Clock, CalendarDays, NotebookPen } from 'lucide-react';
import { formatTime, formatDate } from '../lib/format';
export function Link({ to, children }) {
  return (
    <a className="action" href={'#' + to}>
      {children}
      <ArrowRight />
    </a>
  );
}
export function Heading({ title, subtitle, children }) {
  return (
    <div className="bar">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}
export function Panel({ title, action, children, tone = '' }) {
  return (
    <section className={'panel ' + tone}>
      {title && (
        <div className="title">
          <h2>{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
export function Timing({ slot }) {
  return (
    <div className="flex">
      <Clock size={16} />
      {formatTime(slot.start_time)} – {formatTime(slot.end_time)} ·{' '}
      {slot.meeting_format === 'online' ? 'Online' : 'In person'}
    </div>
  );
}
export function Event({ session }) {
  if (!session) return <p>No upcoming consultation.</p>;
  const { when, purpose } = session;
  const date = new Date(when.date + 'T12:00');
  return (
    <div className="event">
      <div className="date">
        <b>{date.toLocaleString('en', { month: 'short' }).toUpperCase()}</b>
        <strong>{date.getDate()}</strong>
        <small>{date.toLocaleString('en', { weekday: 'short' })}</small>
      </div>
      <div>
        <h2>{purpose}</h2>
        <Timing slot={when} />
      </div>
    </div>
  );
}
export function Sessions({
  items,
  lecturer,
  records = false,
  empty = 'No consultations to show.',
}) {
  if (!items.length) return <p>{empty}</p>;
  return items.map((a) => (
    <a
      key={a.id}
      className="item"
      href={'#' + (records ? 'record' : 'appointment') + '?id=' + a.id}
    >
      <span className={'symbol ' + (a.status === 'incomplete' ? 'amber' : '')}>
        {records ? <NotebookPen /> : <CalendarDays />}
      </span>
      <div className="grow">
        <h3>{lecturer ? a.student_name : a.purpose}</h3>
        <p>
          {lecturer ? a.purpose + ' · ' : ''}
          {formatDate(a.when.date)} · {formatTime(a.when.start_time)}
        </p>
      </div>
      <span
        className={
          'pill ' + (a.status === 'completed' ? 'green' : a.status === 'cancelled' ? 'red' : '')
        }
      >
        {a.status === 'ended'
          ? a.student_report || a.lecturer_report
            ? 'Review'
            : 'Unverified'
          : a.status === 'scheduled'
            ? a.verified_at
              ? 'Verified'
              : a.booking_status === 'pending'
                ? 'Pending'
                : 'Confirmed'
            : a.status === 'incomplete'
              ? 'Follow-up'
              : a.booking_status === 'rejected'
                ? 'Rejected'
                : a.status}
      </span>
      <ArrowRight size={17} />
    </a>
  ));
}
