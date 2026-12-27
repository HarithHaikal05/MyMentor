import {bookingLabel,attendanceLabel} from './status';
import { Planner, Decision } from './Planner';
import AcademicProfile from './AcademicProfile';
import { LiveSession, RequestForm, RequestList, Proposal, Hours } from './Workflow';
import { useMemo, useState } from 'react';
import { BellRing, Check, ChevronRight, RefreshCw } from 'lucide-react';
import { formatWeekdayDate, initials } from '../lib/format';
import { notificationsApi } from '../modules/notifications/api';
import { LecturerMenteeTracking } from '../modules/notifications/Module4App';
import { groupAlertsByPeriod } from '../modules/notifications/alertGroups';
import {
  cleanNotificationMessage,
  formatFriendlyRelative,
  getAlertMeta,
} from './notificationHelpers';
import NotificationDetailModal from './NotificationModal';
import LecturerNotificationTools from './LecturerNotificationTools';
import LecturerSummaryForm from '../consultation/LecturerSummaryForm';
import StudentReflectionForm from '../consultation/StudentReflectionForm';
import SentimentOverview from '../sentiment/SentimentOverview';
import Account from '../pages/auth/Account';
import Dashboard, { Progress, Advisor } from './Dashboard';
import { Availability, Booking, Cancel } from './Schedule';
import { Panel, Heading, Link, Event, Sessions } from './shared';

function Alerts({
  alerts,
  refresh,
  lecturer,
  sessions = [],
  people = [],
  semester,
}) {
  const [error, setError] = useState('');
  const [markingAll, setMarkingAll] = useState(false);
  const [viewFilter, setViewFilter] = useState('all');
  const [toggled, setToggled] = useState({});
  const [selected, setSelected] = useState(null);
  const [outreachOpen, setOutreachOpen] = useState(false);

  const unreadCount = useMemo(
    () => alerts.reduce((count, a) => count + (a.is_read ? 0 : 1), 0),
    [alerts],
  );
  const filteredAlerts = useMemo(
    () => (viewFilter === 'unread' ? alerts.filter((a) => !a.is_read) : alerts),
    [alerts, viewFilter],
  );
  const groups = useMemo(() => groupAlertsByPeriod(filteredAlerts), [filteredAlerts]);

  function isGroupOpen(group, index) {
    if (Object.prototype.hasOwnProperty.call(toggled, group.key)) {
      return Boolean(toggled[group.key]);
    }
    // In "Unread" view show all unread groups right away; in "All" open latest group cleanly.
    return viewFilter === 'unread' ? true : index === 0;
  }

  function toggleGroup(group, index) {
    const currentlyOpen = isGroupOpen(group, index);
    setToggled((prev) => ({ ...prev, [group.key]: !currentlyOpen }));
  }

  async function read(id) {
    setError('');
    try {
      await notificationsApi.markAlertRead(id);
      refresh();
    } catch (e) {
      setError(e.message);
    }
  }

  async function openAlert(item) {
    setSelected(item.is_read ? item : { ...item, is_read: true });
    if (!item.is_read) {
      await read(item.id);
    }
  }

  async function readAll() {
    setError('');
    setMarkingAll(true);
    try {
      await notificationsApi.markAllRead();
      refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <>
      <section className="notif-single-col" aria-label="Notifications feed">
        <div className="notif-header">
          <div className="notif-title-group">
            <h1>Notifications</h1>
            <span className={'notif-unread-badge' + (unreadCount === 0 ? ' is-zero' : '')}>
              {unreadCount}
            </span>
          </div>

          <div className="notif-header-controls">
            <div className="notif-period-tabs" role="tablist" aria-label="Filter notifications">
              <button
                type="button"
                role="tab"
                aria-selected={viewFilter === 'all'}
                className={'notif-period-btn' + (viewFilter === 'all' ? ' is-active' : '')}
                onClick={() => {
                  setViewFilter('all');
                  setToggled({});
                }}
              >
                All
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewFilter === 'unread'}
                className={'notif-period-btn' + (viewFilter === 'unread' ? ' is-active' : '')}
                onClick={() => {
                  setViewFilter('unread');
                  setToggled({});
                }}
              >
                Unread{unreadCount > 0 ? ` (${unreadCount})` : ''}
              </button>
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                className="notif-mark-all"
                onClick={readAll}
                disabled={markingAll}
              >
                <Check size={15} />
                <span>{markingAll ? 'Marking…' : 'Mark all read'}</span>
              </button>
            )}

            {lecturer && (
              <button
                type="button"
                className="btn notif-notify-btn"
                onClick={() => setOutreachOpen(true)}
              >
                <BellRing size={15} />
                <span>Notify students</span>
              </button>
            )}
          </div>
        </div>

        {error && (
          <div role="alert" className="note red">
            {error}
          </div>
        )}

        {!groups.length ? (
          <div className="panel notif-empty-card">
            <p>
              {viewFilter === 'unread'
                ? "You're all caught up — no unread notifications."
                : 'Your inbox is empty.'}
            </p>
          </div>
        ) : (
          <div className="notif-group-stack">
            {groups.map((group, index) => {
              const open = isGroupOpen(group, index);
              return (
                <section className="panel notif-group-panel" key={group.key}>
                  <button
                    type="button"
                    className={'notif-group-toggle' + (open ? ' is-open' : '')}
                    aria-expanded={open}
                    onClick={() => toggleGroup(group, index)}
                  >
                    <span className="notif-group-toggle-left">
                      <ChevronRight
                        className={'notif-group-chevron' + (open ? ' is-open' : '')}
                        size={16}
                        aria-hidden="true"
                      />
                      <span className="notif-group-label">{group.label}</span>
                    </span>
                    <span className="notif-group-toggle-meta">
                      {group.unreadCount > 0 && (
                        <span className="notif-group-unread-pill">
                          {group.unreadCount} unread
                        </span>
                      )}
                      <span className="notif-group-total-pill">{group.items.length}</span>
                    </span>
                  </button>

                  {open && (
                    <div className="notif-group-body">
                      {group.items.map((a) => {
                        const meta = getAlertMeta(a.notification_type, { lecturer });
                        return (
                          <button
                            type="button"
                            key={a.id}
                            className={'notif-row' + (a.is_read ? ' is-read' : ' is-unread')}
                            onClick={() => openAlert(a)}
                          >
                            <div className="notif-row-main">
                              <div className="notif-row-title-line">
                                <span className="notif-row-title">{a.title}</span>
                                {!a.is_read && (
                                  <span
                                    className="notif-unread-dot"
                                    aria-label="Unread"
                                  />
                                )}
                              </div>
                              <p className="notif-row-summary">
                                {cleanNotificationMessage(a.message)}
                              </p>
                            </div>
                            <div className="notif-row-meta">
                              <span className={'notif-cat-pill tone-' + meta.tone}>
                                {meta.shortLabel}
                              </span>
                              <small>{formatFriendlyRelative(a.created_at)}</small>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </section>

      {lecturer && (
        <LecturerNotificationTools
          people={people}
          semester={semester}
          open={outreachOpen}
          onClose={() => setOutreachOpen(false)}
          onSent={refresh}
        />
      )}

      <NotificationDetailModal
        alert={selected}
        lecturer={lecturer}
        sessions={sessions}
        people={people}
        onClose={() => setSelected(null)}
      />
    </>
  );
}
function Tabs({ page, params, options, children }) {
  return (
    <div className="tabs flex">
      {Object.entries(options).map(([key, label]) => (
        <a
          key={key}
          className={'btn ' + ((params.show || Object.keys(options)[0]) === key ? '' : 'pale')}
          href={'#' + page + '?show=' + key}
        >
          {label}
        </a>
      ))}
      {children}
    </div>
  );
}
function Directory({ people, semester, params, past, query, setQuery }) {
  const below = people.filter((p) => p.count < semester?.min_sessions);
  const met = people.filter((p) => p.count >= semester?.min_sessions);
  const shown = ({ below, met }[params.show] || people).filter((p) =>
    (p.name + ' ' + p.email + ' ' + p.username).toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <>
      <Heading title="My students" subtitle={semester?.semester_name || 'Your assigned students'}>
        <Link to="cases">Compliance reviews</Link>
      </Heading>
      <Tabs
        page="students"
        params={params}
        options={{
          all: 'All students · ' + people.length,
          ...(semester && {
            below: 'Below target · ' + below.length,
            met: 'Target met · ' + met.length,
          }),
        }}
      />
      <Panel>
        <input
          type="search"
          className="input directory-search"
          aria-label="Search students"
          placeholder="Search by name, username or email"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {shown.map((p) => {
          const last = past.find((a) => a.student === p.id);
          return (
            <a key={p.id} className="item" href={'#profile?id=' + p.id}>
              <span className="avatar">{initials(p.name)}</span>
              <div className="grow">
                <h4>{p.name}</h4>
                <p>{p.email || p.username}</p>
              </div>
              <div className="grow">
                {last
                  ? 'Last session · ' + formatWeekdayDate(last.when.date)
                  : 'No previous session'}
              </div>
              <span
                className={
                  'pill ' +
                  (semester
                    ? p.count >= semester.min_sessions
                      ? 'green'
                      : p.count > 0
                        ? 'amber'
                        : 'red'
                    : '')
                }
              >
                {p.count}
                {semester ? ' of ' + semester.min_sessions : ' completed'}
              </span>
            </a>
          );
        })}
        {!shown.length && <p>No students found.</p>}
      </Panel>
    </>
  );
}
function Profile({ lecturer, person, semester, upcoming, past, completed, pendingBookings, requests }) {
  const pending = pendingBookings.length > 0 || requests.some((p) => p.state === 'pending');
  const mine = (a) => (lecturer ? a.student === person.id : a.when.lecturer === person.id);
  const next = person && upcoming.find(mine);
  return (
    <>
      <Heading title={lecturer ? 'Student profile' : 'My advisor'}>
        <Link to={lecturer ? 'students' : 'dashboard'}>{lecturer ? 'My students' : 'Home'}</Link>
      </Heading>
      {!person ? (
        <Panel title="No advisor assigned">
          Contact your programme administrator to check your assignment.
        </Panel>
      ) : (
        <div className="stack">
          <Panel tone="bar">
            <div className="flex">
              <span className="avatar">{initials(person.name)}</span>
              <div>
                <h2>{person.name}</h2>
                <p>{lecturer ? person.username : 'Academic advisor'}</p>
                <a className="action" href={'mailto:' + person.email}>
                  {person.email}
                </a>
              </div>
            </div>
            {!lecturer && <Progress count={completed.length} semester={semester} />}
          </Panel>
          {lecturer && <AcademicProfile key={person.id} person={person} semester={semester} />}
          <div className="grid">
            <Panel title="Consultation record">
              <Sessions items={past.filter(mine)} lecturer={false} records />
            </Panel>
            <Panel title="Next appointment">
              <Event session={next} />
              {next ? (
                <Link to={'appointment?id=' + next.id}>View appointment</Link>
              ) : (
                !lecturer && (
                  <Link to={pending ? 'appointments?show=requests' : 'book'}>
                    {pending ? 'View pending request' : 'Book a consultation'}
                  </Link>
                )
              )}
            </Panel>
          </div>
        </div>
      )}
    </>
  );
}
function Detail(props) {
  const { a, lecturer, people, user, finish, requests } = props;
  const waiting = a.status === 'scheduled' && a.booking_status === 'pending';
  const r = a.record;
  const contact = people.find((p) => p.id === a.student);
  return (
    <>
      <Heading title={r ? 'Session record' : 'Appointment details'}>
        <Link to={r ? 'records' : 'appointments'}>{r ? 'All records' : 'Appointments'}</Link>
      </Heading>
      <div className="grid">
        <div className="stack">
          <Panel>
            <Event session={a} />
            <h4>{formatWeekdayDate(a.when.date)}</h4>
            <div className="bottom">
              <span className="pill">
                {bookingLabel(a)}
              </span>
            </div>
            {['completed','ended','incomplete'].includes(a.status)&&<p>{attendanceLabel(a)}</p>}
            {a.cancellation_reason && <p>{a.cancellation_reason}</p>}
            {requests
              .filter(
                (p) =>
                  p.state === 'accepted' &&
                  p.original &&
                  (p.original === a.id || p.booking === a.id),
              )
              .map((p) => (
                <Link
                  key={p.id}
                  to={'appointment?id=' + (p.original === a.id ? p.booking : p.original)}
                >
                  {p.original === a.id
                    ? 'View replacement appointment'
                    : 'View original appointment'}
                </Link>
              ))}
          </Panel>
          {waiting ? (
            <Decision {...{ a, lecturer, finish }} />
          ) : (
            <LiveSession key={a.id} session={a} {...{ lecturer, finish, requests }} />
          )}
          {r && (
            <Panel title="Consultation notes">
              {[
                ['Advisor summary', r.lecturer_summary],
                ['Student reflection', r.student_reflection],
                ['Feedback', r.student_feedback],
                ...r.follow_up_questions.map((q) => [q.question_text, q.student_answer]),
              ].map(([title, value], i) => (
                <div className="summary" key={i}>
                  <span>{title}</span>
                  <div>{value || 'Awaiting response'}</div>
                </div>
              ))}
            </Panel>
          )}
        </div>
        <div className="stack">
          {!lecturer && !r && a.when.lecturer === user.assigned_advisor?.id ? (
            <Advisor user={user} />
          ) : (
            <Panel tone="stack" title={lecturer ? a.student_name : a.lecturer_name}>
              {lecturer ? (
                contact && <Link to={'profile?id=' + contact.id}>Student profile</Link>
              ) : (
                <Link to="advisor">My advisor</Link>
              )}
              {a.status === 'incomplete' && a.attendance_status !== 'not_attended' && (
                <a
                  className="btn"
                  href={
                    '#' + (lecturer ? 'lecturer-summary' : 'student-reflection') + '?id=' + a.id
                  }
                >
                  {lecturer ? 'Write summary' : 'Write reflection'}
                </a>
              )}
            </Panel>
          )}
          {lecturer && <Planner {...props} compact initial={a.when.date} />}
        </div>
      </div>
    </>
  );
}
export default function Pages(props) {
  const {
    page,
    user,
    params,
    lecturer,
    people,
    upcoming,
    sessions,
    past,
    finish,
    due,
    semester,
    completed,
  } = props;
  const id = Number(params.id);
  const a = sessions.find((s) => s.id === id);
  const missing = (
    <Panel title="This item is unavailable">
      <Link to="dashboard">Home</Link>
    </Panel>
  );
  if (page === 'account') return <Account user={user} />;
  if (page === 'notifications') return <Alerts {...props} />;
  if (!lecturer && (page==='book'||(page==='request'&&!params.reply)) &&
      (props.pendingBookings.length || props.requests.some(p=>p.state==='pending'))) {
    return <Panel title="You already have a pending request"><p>Review or withdraw it before requesting another time with your advisor.</p><Link to="appointments?show=requests">Review pending requests</Link></Panel>
  }
  if (page === 'request') return <RequestForm {...props} />;
  if (page === 'proposal') return <Proposal {...props} />;
  if (page === 'hours' && lecturer) return <Hours {...props} />;
  if (page === 'appointments') {
    const pending = props.requests.filter((p) => p.state === 'pending');
    const count = pending.length + props.pendingBookings.length;
    const list =
      params.show === 'requests'
        ? pending
        : params.show === 'cancelled'
          ? props.requests.filter((p) => ['expired', 'withdrawn', 'declined'].includes(p.state))
          : [];

    const items =
      params.show === 'cancelled'
        ? sessions.filter((s) => s.status === 'cancelled').reverse()
        : params.show === 'past'
          ? sessions
              .filter((s) => ['incomplete', 'completed', 'ended'].includes(s.status))
              .reverse()
          : params.show === 'requests'
            ? props.pendingBookings
            : upcoming;
    return (
      <>
        <Heading title="Appointments" subtitle="Your consultation schedule and history.">
          {lecturer ? (
            <Link to="availability">Availability</Link>
          ) : count ? (
            params.show !== 'requests' && (
              <a className="btn" href="#appointments?show=requests">View pending request</a>
            )
          ) : (
            <a className="btn" href="#book">Book a consultation</a>
          )}
        </Heading>
        <Tabs
          {...props}
          options={{
            upcoming: 'Upcoming',
            requests:
              (lecturer ? 'Awaiting approval' : 'Pending') +
              (count ? ' · ' + count : ''),
            past: 'Past',
            cancelled: 'Cancelled',
          }}
        >
          <button className="action appointment-refresh" onClick={props.refresh}
            title="Refresh appointments" aria-label="Refresh appointments">
            <RefreshCw size={17} aria-hidden="true" />
          </button>
        </Tabs>
        <Panel tone="appointment-list">
          <RequestList items={list} />
          {lecturer && params.show==='requests' && items.length>0 ? items.map(a=><div className="approval-row" key={a.id}>
            <Sessions items={[a]} lecturer appointmentRow /><Decision a={a} lecturer finish={finish} quick/>
          </div>) : (!list.length || items.length > 0) && (
            <Sessions
              items={items}
              appointmentRow
              lecturer={lecturer}
              empty={
                params.show === 'requests'
                  ? 'No pending requests.'
                  : params.show === 'past' || params.show === 'cancelled'
                    ? 'No appointments in this view. Check Upcoming for scheduled consultations.'
                    : count
                      ? 'No upcoming appointments. Check pending requests for updates.'
                      : lecturer
                        ? 'No upcoming appointments. Add consultation hours to receive bookings.'
                        : 'No upcoming appointments. Book a consultation with your advisor.'
              }
            />
          )}
        </Panel>
      </>
    );
  }
  if (page === 'records')
    return (
      <>
        <Heading
          title={lecturer ? 'Session records' : 'Academic'}
          subtitle={semester?.semester_name || 'Consultation history'}
        />
        {!lecturer && (
          <div style={{ marginBottom: 20 }}>
            <AcademicProfile self semester={semester} count={completed.length} />
          </div>
        )}
        <div className="grid">
          <div>
            {!lecturer && due.length > 0 && (
              <Panel tone="plum stack focus-session">
                <div className="cap">Reflection due · {formatWeekdayDate(due[0].when.date)}</div>
                <h2>{due[0].purpose}</h2>
                <div>What will you take away from this session?</div>
                <div className="flex">
                  <a className="btn orange" href={'#student-reflection?id=' + due[0].id}>
                    Write reflection
                  </a>
                  <Link to={'record?id=' + due[0].id}>Read notes</Link>
                </div>
              </Panel>
            )}
            <Tabs
              {...props}
              options={{
                all: 'All sessions',
                due: lecturer ? 'Summary due' : 'Reflection due',
                complete: 'Completed',
              }}
            />
            <Panel>
              <Sessions
                items={
                  params.show === 'due'
                    ? due
                    : params.show === 'complete'
                      ? past.filter((s) => s.status === 'completed')
                      : past
                }
                records
                lecturer={lecturer}
              />
            </Panel>
          </div>
          <div className="stack">
            <Panel title={lecturer ? 'Awaiting summary' : 'Your progress'}>
              {lecturer ? (
                <Sessions items={due} records lecturer empty="No outstanding summaries." />
              ) : (
                <Progress count={completed.length} semester={semester} />
              )}
            </Panel>
            {!lecturer && past[0]?.record?.lecturer_summary && (
              <Panel title="Latest advisor notes">
                <div className="note">{past[0].record.lecturer_summary}</div>
                <div className="bottom">
                  <Link to={'record?id=' + past[0].id}>View session record</Link>
                </div>
              </Panel>
            )}
          </div>
        </div>
      </>
    );
  if (page === 'appointment' || page === 'record') return a ? <Detail {...props} a={a} /> : missing;
  if (page === 'cancel')
    return a?.status === 'scheduled' ? <Cancel session={a} finish={finish} /> : missing;
  if (page === (lecturer ? 'lecturer-summary' : 'student-reflection')) {
    const Form = lecturer ? LecturerSummaryForm : StudentReflectionForm;
    return params.id && (a?.status !== 'incomplete' || a?.attendance_status === 'not_attended') ? (
      missing
    ) : (
      <div className="mm-scheduling">
        <Form
          appointments={sessions}
          initialAppointmentId={id}
          onSubmitted={(r) =>
            finish('record?id=' + r.appointment_id, 'Your response has been saved.')
          }
          onCancel={() => (location.hash = 'records')}
        />
      </div>
    );
  }
  if (lecturer) {
    if (page === 'students') return <Directory {...props} />;
    if (page === 'cases')
      return (
        <div className="mm-scheduling">
          <Link to="students">My students</Link>
          <LecturerMenteeTracking user={user} people={people} />
        </div>
      );
    if (page === 'profile') {
      const person = people.find((p) => p.id === id);
      return person ? <Profile {...props} person={person} /> : missing;
    }
    if (['availability', 'slot', 'remove'].includes(page)) return <Availability {...props} />;
    if (page === 'feedback')
      return (
        <>
          <Heading
            title="Feedback"
            subtitle="Review student consultation sentiment and open any student for the full NLP report."
          />
          <SentimentOverview />
        </>
      );
  } else {
    if (page === 'book') return <Booking {...props} />;
    if (page === 'advisor') return <Profile {...props} person={user.assigned_advisor} />;
  }
  return <Dashboard {...props} />;
}
