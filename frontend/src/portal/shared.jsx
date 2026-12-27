import { bookingLabel, attendanceLabel } from './status';
import { Clock, CalendarDays, NotebookPen, ChevronRight } from 'lucide-react';
import { formatTime, formatDate } from '../lib/format';
export function Link({ to, children }) {
  return (
    <a className="action" href={'#' + to}>
      {children}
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
  appointmentRow = false,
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
          {lecturer && (appointmentRow ? <>{a.purpose}<br /></> : a.purpose + ' · ')}
          {formatDate(a.when.date)} · {formatTime(a.when.start_time)}
          {appointmentRow && a.when.end_time && ` – ${formatTime(a.when.end_time)}`}
          {['ended', 'incomplete', 'completed'].includes(a.status) && ' · ' + attendanceLabel(a)}
          {a.cancellation_reason && ' · ' + a.cancellation_reason}
        </p>
      </div>
      <span
        className={
          'pill ' + (a.status === 'completed' ? 'green' : a.status === 'cancelled' ? 'red' : '')
        }
      >
        {bookingLabel(a)}
      </span>
      {appointmentRow && <ChevronRight size={18} aria-hidden="true" />}
    </a>
  ));
}
