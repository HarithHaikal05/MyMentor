import { useId } from 'react';
import { CalendarPlus, NotebookPen, Mail, BookOpen } from 'lucide-react';
import { formatWeekdayDate, initials } from '../lib/format';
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
}) {
  const hour = Number(
    new Date().toLocaleString('en-GB', { hour: '2-digit', timeZone: 'Asia/Kuala_Lumpur' }),
  );
  const agenda = upcoming.filter((a) => a.when.date === today);
  const next = upcoming[0];
  const met = people.filter((s) => s.count >= semester?.min_sessions).length;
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
          {lecturer ? 'Consultation hours' : 'Suggest another time'}
        </a>
      </div>
      {(pendingBookings.length > 0 || requests.some((p) => p.state === 'pending')) && (
        <div className="note">
          <Link to="appointments?show=requests">
            View pending requests ·{' '}
            {pendingBookings.length + requests.filter((p) => p.state === 'pending').length}
          </Link>
        </div>
      )}
      <div className="grid">
        <div className="stack">
          {lecturer ? (
            <Panel title="Today’s agenda" action={<Link to="appointments">All appointments</Link>}>
              <Sessions items={agenda} lecturer empty="No sessions scheduled for today." />
              {!agenda.length && next && (
                <>
                  <h4>Coming up</h4>
                  <Sessions items={[next]} lecturer />
                </>
              )}
              <div className="bottom">
                <Link to="slot">Add a time slot</Link>
              </div>
            </Panel>
          ) : (
            <>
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
            </>
          )}
        </div>
        <div className="stack side">
          {lecturer ? (
            <>
              <Panel title="Needs attention">
                {due.length ? (
                  due.map((a) => (
                    <div key={a.id} className="stack">
                      <span className="cap">Summary due</span>
                      <h3>{a.student_name}</h3>
                      <p>
                        {a.purpose} · {formatWeekdayDate(a.when.date)}
                      </p>
                      <Link to={'lecturer-summary?id=' + a.id}>Write summary</Link>
                    </div>
                  ))
                ) : (
                  <p>All summaries are up to date.</p>
                )}
              </Panel>
              <Panel tone="plum stack">
                <div className="cap">My students</div>
                <h2>
                  {semester
                    ? met + ' of ' + people.length + ' met the target'
                    : people.length + ' assigned'}
                </h2>
                {semester && <progress value={met} max={people.length || 1} />}
                <div className="bottom">
                  <Link to="students">Review student progress</Link>
                </div>
              </Panel>
            </>
          ) : (
            <>
              <Panel title={semester ? 'Semester progress' : 'Consultation history'}>
                <Progress count={completed.length} semester={semester} />
                <div className="bottom">
                  <Link to="records">View learning record</Link>
                </div>
              </Panel>
              <Advisor user={user} />
            </>
          )}
        </div>
      </div>
    </>
  );
}
