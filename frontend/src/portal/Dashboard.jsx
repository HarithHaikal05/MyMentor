import { useId } from 'react';
import { CalendarPlus, NotebookPen, Mail, BookOpen } from 'lucide-react';
import { formatWeekdayDate, formatTime, initials } from '../lib/format';
import { Link, Event, Sessions, Panel } from './shared';

export function Progress({ count, semester }) {
  const gradId = useId();
  const goal = semester?.min_sessions;
  const remaining = Math.max(0, goal - count);
  const percent = goal ? Math.min(100, (count * 100) / goal) : 0;
  return (
    <div className="flex progress">
      <div className="progress-ring">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="var(--ring-start, #672891)" />
              <stop offset="100%" stopColor="var(--ring-end, #9d5ce6)" />
            </linearGradient>
          </defs>
          <circle
            className="progress-track"
            cx="60"
            cy="60"
            r="50"
            fill="none"
            stroke="var(--ring-track, #ede6f5)"
            strokeWidth="10"
          />
          <circle
            className="progress-fill"
            cx="60"
            cy="60"
            r="50"
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth="10"
            strokeLinecap="round"
            pathLength="100"
            strokeDasharray={percent + ' 100'}
            transform="rotate(-90 60 60)"
          />
        </svg>
        <strong>
          {count}
          {goal > 0 && <small> / {goal}</small>}
        </strong>
      </div>
      <div>
        <h4>Verified attendance</h4>
        <p>
          {!goal
            ? 'Verified sessions'
            : remaining
              ? remaining + ' more to reach your semester target.'
              : 'Semester target met.'}
        </p>
      </div>
    </div>
  );
}
export function Advisor({ user }) {
  const a = user.assigned_advisor;
  return (
    <Panel tone="plum stack">
      <div className="cap">Academic advisor</div>
      {a ? (
        <>
          <div className="flex">
            <span className="avatar">{initials(a.name)}</span>
            <h3>{a.name}</h3>
          </div>
          {a.email && (
            <a className="flex advisor-email-pill" href={'mailto:' + a.email}>
              <Mail size={16} />
              <span>{a.email}</span>
            </a>
          )}
          <div className="bottom">
            <Link to="advisor">View advisor profile</Link>
          </div>
        </>
      ) : (
        <div>Your advisor has not been assigned yet. Contact your programme administrator.</div>
      )}
    </Panel>
  );
}
function FeedbackPie({ summary }) {
  const total = summary?.total_feedback || 0;
  if (!total) {
    return <p>No student feedback submitted yet.</p>;
  }

  const segments = [
    { key: 'pos', label: 'Positive', count: summary.positive_count || 0, color: 'var(--sent-pos, #158062)' },
    { key: 'neu', label: 'Neutral', count: summary.neutral_count || 0, color: 'var(--sent-neu, #e09f09)' },
    { key: 'neg', label: 'Concerning', count: summary.concerning_count || 0, color: 'var(--sent-neg, #d1364c)' },
    { key: 'pending', label: 'Pending', count: summary.pending_analysis_count || 0, color: 'var(--sent-pending, #cfc7dc)' },
  ].filter((s) => s.count > 0);

  let offset = 0;
  const slices = segments.map((seg) => {
    const pct = (seg.count / total) * 100;
    const slice = { ...seg, pct, dashOffset: -offset };
    offset += pct;
    return slice;
  });

  return (
    <div className="feedback-pie-wrap">
      <div className="feedback-pie-chart" role="img" aria-label={`Total feedback: ${total}`}>
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle
            cx="60"
            cy="60"
            r="44"
            fill="none"
            stroke="var(--ring-track, rgba(76, 29, 115, 0.10))"
            strokeWidth="20"
          />
          {slices.map((s) => (
            <circle
              key={s.key}
              cx="60"
              cy="60"
              r="44"
              fill="none"
              stroke={s.color}
              strokeWidth="20"
              pathLength="100"
              strokeDasharray={`${s.pct} ${100 - s.pct}`}
              strokeDashoffset={s.dashOffset}
              transform="rotate(-90 60 60)"
            />
          ))}
        </svg>
        <div className="feedback-pie-center">
          <strong>{total}</strong>
          <span>Total</span>
        </div>
      </div>

      <ul className="feedback-pie-legend">
        {slices.map((s) => (
          <li key={s.key}>
            <span className="feedback-pie-dot" style={{ background: s.color }} aria-hidden="true" />
            <span className="feedback-pie-label">{s.label}</span>
            <strong>
              {s.count} <small>({Math.round(s.pct)}%)</small>
            </strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Dashboard({
  user,
  lecturer,
  upcoming,
  pendingBookings,
  requests,
  due,
  semester,
  today,
  completed,
  people,
  past,
  slots = [],
  sentimentSummary = null,
}) {
  const hour = Number(
    new Date().toLocaleString('en-GB', { hour: '2-digit', timeZone: 'Asia/Kuala_Lumpur' }),
  );
  const agenda = upcoming.filter((a) => a.when.date === today);
  const next = upcoming[0];
  const minSessions = semester?.min_sessions || 2;
  const met = people.filter((s) => s.count >= minSessions).length;
  const behindStudents = people.filter((s) => s.count < minSessions).slice(0, 2);
  const pendingCount =
    pendingBookings.length + requests.filter((p) => p.state === 'pending').length;
  const futureSlots = slots.filter((s) => s.date >= today);
  const openSlots = futureSlots.filter((s) => !s.is_booked);
  const bookedSlots = futureSlots.filter((s) => s.is_booked);
  const totalFeedback = sentimentSummary?.total_feedback || 0;
  const concerningCount = sentimentSummary?.concerning_count || 0;
  const date = formatWeekdayDate(today);
  return (
    <>
      <div className="hero">
        <div>
          <div className="cap hero-pill">
            {lecturer ? date : semester?.semester_name || 'Student portal'}
          </div>
          <h1>
            Good {hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'},{' '}
            {lecturer ? user.name : user.name.split(' ')[0]}
          </h1>
          <p>
            {lecturer
              ? agenda.length +
                ' today · ' +
                due.length +
                ' ' +
                (due.length === 1 ? 'summary' : 'summaries') +
                ' to complete'
              : date}
          </p>
        </div>
        <a className="btn orange" href={lecturer ? '#availability' : '#request'}>
          <CalendarPlus />
          {lecturer ? 'Availability' : 'Suggest another time'}
        </a>
      </div>
      {(pendingBookings.length > 0 || requests.some((p) => p.state === 'pending')) && (
        <div className="note">
          <Link to="appointments?show=requests">
            View pending requests · {pendingCount}
          </Link>
        </div>
      )}

      {lecturer ? (
        <div className="lecturer-dashboard stack">
          <div className="lecturer-kpi-strip" aria-label="Portal overview">
            <a className="lecturer-kpi-card kpi-students" href="#students">
              <span className="lecturer-kpi-label">Student progress</span>
              <strong className="lecturer-kpi-value">
                {met}
                <small> / {people.length}</small>
              </strong>
              <span className="lecturer-kpi-sub">
                {people.length - met > 0
                  ? `${people.length - met} behind target`
                  : 'All on target'}
              </span>
            </a>

            <a className="lecturer-kpi-card kpi-appointments" href="#appointments">
              <span className="lecturer-kpi-label">
                Consultations
                {pendingCount > 0 && <span className="kpi-dot is-amber" aria-hidden="true" />}
              </span>
              <strong className="lecturer-kpi-value">{upcoming.length}</strong>
              <span className="lecturer-kpi-sub">
                {pendingCount > 0
                  ? `${pendingCount} pending ${pendingCount === 1 ? 'request' : 'requests'}`
                  : `${agenda.length} scheduled today`}
              </span>
            </a>

            <a className="lecturer-kpi-card kpi-hours" href="#availability">
              <span className="lecturer-kpi-label">Availability</span>
              <strong className="lecturer-kpi-value">{openSlots.length}</strong>
              <span className="lecturer-kpi-sub">
                open · {bookedSlots.length} booked
              </span>
            </a>

            <a className="lecturer-kpi-card kpi-records" href="#records">
              <span className="lecturer-kpi-label">
                Summaries due
                {due.length > 0 && <span className="kpi-dot is-amber" aria-hidden="true" />}
              </span>
              <strong className="lecturer-kpi-value">{due.length}</strong>
              <span className="lecturer-kpi-sub">
                {completed.length} verified this sem
              </span>
            </a>

            <a className="lecturer-kpi-card kpi-feedback" href="#feedback">
              <span className="lecturer-kpi-label">
                Feedback
                {concerningCount > 0 && <span className="kpi-dot is-red" aria-hidden="true" />}
              </span>
              <strong className="lecturer-kpi-value">{totalFeedback}</strong>
              <span className="lecturer-kpi-sub">
                {concerningCount > 0
                  ? `${concerningCount} concerning`
                  : totalFeedback > 0
                    ? 'No concerning flags'
                    : 'No submissions yet'}
              </span>
            </a>
          </div>

          <div className="lecturer-dash-grid">
            {/* Students */}
            <Panel tone="plum stack dash-card-students">
              <div className="dash-card-head">
                <div className="cap">Student mentoring progress</div>
                <Link to="students">Open students</Link>
              </div>
              <h2>
                {semester
                  ? `${met} of ${people.length} met the target`
                  : `${people.length} assigned students`}
              </h2>
              {semester && <progress value={met} max={people.length || 1} />}
              {behindStudents.length > 0 ? (
                <div className="dash-mini-list">
                  {behindStudents.map((s) => (
                    <div key={s.id} className="dash-mini-row">
                      <span>{s.name}</span>
                      <small>
                        {s.count} / {minSessions} sessions
                      </small>
                    </div>
                  ))}
                </div>
              ) : (
                <p>Every assigned student has met the semester target.</p>
              )}
              <div className="bottom">
                <Link to="students">Review student progress</Link>
              </div>
            </Panel>

            {/* Appointments */}
            <Panel
              tone="dash-card-appointments"
              title="Upcoming consultations"
              action={<Link to="appointments">All appointments</Link>}
            >
              <Sessions
                items={agenda}
                lecturer
                empty="No sessions scheduled for today."
              />
              {!agenda.length && next && (
                <>
                  <h4>Next up</h4>
                  <Sessions items={[next]} lecturer />
                </>
              )}
              <div className="bottom">
                <Link to="appointments">
                  {pendingCount > 0
                    ? `Review ${pendingCount} pending`
                    : 'Manage appointments'}
                </Link>
              </div>
            </Panel>

            {/* Hours */}
            <Panel
              tone="dash-card-hours"
              title="Availability"
              action={<Link to="availability">Manage availability</Link>}
            >
              {openSlots.length > 0 ? (
                <ul className="dash-slot-list">
                  {openSlots.slice(0, 3).map((slot) => (
                    <li key={slot.id} className="dash-slot-row">
                      <strong>{formatWeekdayDate(slot.date)}</strong>
                      <span>
                        {formatTime(slot.start_time)}
                        {slot.end_time ? ` – ${formatTime(slot.end_time)}` : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No upcoming open consultation slots published yet.</p>
              )}
              <div className="bottom">
                <Link to="slot">Add a time slot</Link>
              </div>
            </Panel>

            {/* Records */}
            <Panel
              tone="dash-card-records"
              title="Pending session summaries"
              action={<Link to="records">All records</Link>}
            >
              {due.length > 0 ? (
                <div className="stack">
                  {due.slice(0, 2).map((a) => (
                    <div key={a.id} className="dash-record-due">
                      <div>
                        <strong>{a.student_name}</strong>
                        <p>
                          {a.purpose} · {formatWeekdayDate(a.when.date)}
                        </p>
                      </div>
                      <Link to={'lecturer-summary?id=' + a.id}>Write summary</Link>
                    </div>
                  ))}
                </div>
              ) : (
                <p>
                  All summaries are up to date. {completed.length} verified{' '}
                  {completed.length === 1 ? 'session' : 'sessions'} this semester.
                </p>
              )}
              <div className="bottom">
                <Link to="records">View consultation records</Link>
              </div>
            </Panel>

            {/* Feedback — half-width aligned on left column */}
            <Panel
              tone="feedback-summary-panel dash-card-feedback"
              title="Student feedback sentiment"
              action={
                <div className="flex" style={{ gap: 10 }}>
                  {concerningCount > 0 && (
                    <span className="pill red">{concerningCount} concerning</span>
                  )}
                  <Link to="feedback">Open feedback</Link>
                </div>
              }
            >
              <FeedbackPie summary={sentimentSummary} />
            </Panel>
          </div>
        </div>
      ) : (
        <div className="grid">
          <div className="stack">
            <Panel
              title="Next appointment"
              action={
                next && (
                  <span className="pill green">{agenda.length ? 'Today' : 'Scheduled'}</span>
                )
              }
            >
              <Event session={next} />
              <div className="bottom">
                <a className="btn" href={next ? '#appointment?id=' + next.id : '#book'}>
                  {next ? 'View appointment' : 'Find a time'}
                </a>
                <Link to="appointments">All appointments</Link>
              </div>
            </Panel>
            <Panel
              title="Your next steps"
              action={due.length > 0 && <span className="pill amber">{due.length} due</span>}
            >
              {due.map((a) => (
                <a className="item" key={a.id} href={'#student-reflection?id=' + a.id}>
                  <span className="symbol amber">
                    <NotebookPen />
                  </span>
                  <div className="grow">
                    <h4>Reflect on {a.purpose}</h4>
                    <p>
                      {formatWeekdayDate(a.when.date)} · {a.lecturer_name}
                    </p>
                  </div>
                  <span className="action">Write reflection →</span>
                </a>
              ))}
              <a className="item" href={past.length ? '#records' : '#advisor'}>
                <span className="symbol">
                  <BookOpen />
                </span>
                <div className="grow">
                  <h4>
                    {past.length
                      ? 'Review your consultation notes'
                      : 'Meet your academic advisor'}
                  </h4>
                  <p>
                    {past.length
                      ? 'Revisit your discussion and follow-up questions.'
                      : 'Check your advisor’s details before your first session.'}
                  </p>
                </div>
                <span className="action">Open →</span>
              </a>
            </Panel>
          </div>
          <div className="stack side">
            <Panel title={semester ? 'Semester progress' : 'Consultation history'}>
              <Progress count={completed.length} semester={semester} />
              <div className="bottom">
                <Link to="records">View learning record</Link>
              </div>
            </Panel>
            <Advisor user={user} />
          </div>
        </div>
      )}
    </>
  );
}
