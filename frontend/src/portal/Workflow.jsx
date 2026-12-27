import { Planner, TimeFields } from './Planner';
import { useScheduleTime, shift, workday, weekday, monthEnd } from './workdays';
import { useState, useEffect } from 'react';
import { apiRequest } from '../lib/api';
import { formatDateTime, formatWeekdayDate } from '../lib/format';
import { Panel, Heading, Link, Timing, Event } from './shared';
import './workflow.css';

function send(path, body) {
  return apiRequest('/' + path + '/', { base: '/api/scheduling', method: 'POST', body });
}
function Form({ children, submit, label, tone = '', back, invalidate, disabled }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(e) {
    e.preventDefault();
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      await submit(Object.fromEntries(new FormData(e.currentTarget)));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="stack workflow" onChange={invalidate} onSubmit={run}>
      <fieldset className="form-body stack" disabled={busy}>
        {children}
      </fieldset>
      {error && (
        <div role="alert" className="note red">
          {error}
        </div>
      )}
      <div className="flex">
        <button className={'btn ' + tone} disabled={busy || disabled}>
          {busy ? 'Saving…' : label}
        </button>
        {back && <a href={'#' + back}>Go back</a>}
      </div>
    </form>
  );
}
export function Venue({ format, initial }) {
  const online = format === 'online';
  return (
    <label>
      {online ? 'Online meeting link' : 'Meeting location'}
      <input
        required
        className="input"
        type={online ? 'url' : 'text'}
        pattern={online ? 'https://.+' : undefined}
        name="venue"
        maxLength={500}
        defaultValue={initial}
        placeholder={online ? 'https://…' : 'Building and room'}
      />
    </label>
  );
}
export function AvailabilityModes({ single = false }) {
  return (
    <nav className="tabs flex availability-modes" aria-label="Add availability">
      <a href="#slot" className={single ? 'btn' : 'btn pale'} aria-current={single ? 'page' : undefined}>
        Single slot
      </a>
      <a href="#hours" className={single ? 'btn pale' : 'btn'} aria-current={!single ? 'page' : undefined}>
        Recurring hours
      </a>
    </nav>
  );
}

function WindowFields({
  endDate,
  perDay,
  index = '',
  today,
  children,
  weekly = false,
  first,
  setFirst,
  location,
}) {
  const [format, setFormat] = useState('in_person');
  return (
    <fieldset>
      <legend>{weekly ? 'Consultation hours' : 'Option ' + (Number(index) + 1)}</legend>
      <div className="flex">
        <label>
          {weekly ? 'First date' : 'Date'}
          <input
            className="input"
            name={'date' + index}
            type="date"
            min={today}
            max={shift(today, 90)}
            required
            value={first}
            onChange={(e) => {
              const d = e.target.value;
              e.target.setCustomValidity(d && !weekday(d) ? 'Choose Monday to Friday.' : '');
              setFirst?.(d);
            }}
          />
        </label>
        {endDate}
        {!perDay && <TimeFields index={index} range={weekly} />}
      </div>
      {perDay &&
        ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'].map(
          (name, i) =>
            perDay.includes(i) && (
              <div key={name} className="flex day-range">
                <strong>{name}</strong>
                <TimeFields range index={'_' + i} />
              </div>
            ),
        )}
      {weekly && (
        <label>
          Session duration
          <select className="input" name="duration">
            <option value="30">30 minutes</option>
            <option value="60">1 hour</option>
          </select>
        </label>
      )}
      <label>
        Meeting format
        <select
          className="input"
          name={'meeting_format' + index}
          value={format}
          onChange={(e) => setFormat(e.target.value)}
        >
          <option value="in_person">In person</option>
          <option value="online">Online</option>
        </select>
      </label>
      {children && (
        <Venue key={format} format={format} initial={format === 'in_person' ? location : ''} />
      )}
    </fieldset>
  );
}
export function RequestForm({ params, requests, sessions, user, lecturer, today, finish }) {
  const [count, setCount] = useState(1);
  const [review, setReview] = useState(null);
  const previous = requests.find((p) => p.id === Number(params.reply));
  const original = sessions.find((a) => a.id === Number(previous?.original || params.move));
  const back = previous
    ? 'proposal?id=' + previous.id
    : original
      ? 'appointment?id=' + original.id
      : 'appointments';
  if (!lecturer && !user.assigned_advisor)
    return (
      <Panel title="No advisor assigned">
        <Link to="advisor">Check advisor details</Link>
      </Panel>
    );
  if (
    (params.reply && (!previous || previous.mine || previous.state !== 'pending')) ||
    (params.move && !original) ||
    (lecturer && !previous && !original)
  )
    return <Link to="appointments">Return to appointments</Link>;
  async function submit(values) {
    const options = Array.from({ length: count }, (_, i) =>
      Object.fromEntries(
        ['date', 'start_time', 'end_time', 'meeting_format'].map((key) => [key, values[key + i]]),
      ),
    );
    if (
      !lecturer &&
      !original &&
      options.some((w) => Date.parse(w.date + 'T' + w.start_time + '+08:00') < Date.now() + 7200000)
    )
      throw new Error('Choose a time at least 2 hours from now (Malaysia time).');
    if (!review)
      return setReview({
        options,
        purpose: values.purpose || previous?.purpose || original?.purpose,
      });
    const data = await send(previous ? 'requests/' + previous.id : 'requests', {
      action: 'counter',
      options,
      purpose: values.purpose,
      original: original?.id,
      venue: values.venue,
    });
    finish('proposal?id=' + data.id, 'Request submitted. Track the decision in Appointments.');
  }
  return (
    <>
      <Heading
        title={
          previous
            ? 'Suggest another time'
            : original
              ? 'Request a new time'
              : 'Request an appointment'
        }
        subtitle={
          'Meeting with ' +
          (previous?.name ||
            (original?.student_name && lecturer && original.student_name) ||
            user.assigned_advisor?.name) +
          ' · Malaysia time'
        }
      />
      <div className="grid">
        <Panel>
          <Form
            label={review ? 'Submit request' : 'Review request'}
            invalidate={() => setReview(null)}
            back={back}
            submit={submit}
          >
            <div hidden={!!review} className={review ? '' : 'stack'}>
              {previous || original ? (
                <h2>{previous?.purpose || original?.purpose}</h2>
              ) : (
                <label>
                  What would you like to discuss?
                  <textarea
                    className="input"
                    required
                    minLength={10}
                    maxLength={250}
                    name="purpose"
                    placeholder="Describe your topic in 10–250 characters"
                  />
                </label>
              )}
              {Array.from({ length: count }, (_, i) => (
                <WindowFields key={i} index={i} today={today}>
                  {lecturer}
                </WindowFields>
              ))}
              {!lecturer && (
                <div className="flex">
                  {count < 3 && (
                    <button className="action" type="button" onClick={() => setCount(count + 1)}>
                      + Add another time
                    </button>
                  )}
                  {count > 1 && (
                    <button className="action" type="button" onClick={() => setCount(count - 1)}>
                      Remove last option
                    </button>
                  )}
                </div>
              )}
            </div>
            {review && (
              <div className="stack">
                <h2>Review consultation request</h2>
                <p>{review.purpose}</p>
                {review.options.map((w, i) => (
                  <div key={i}>
                    <strong>{formatWeekdayDate(w.date)}</strong>
                    <Timing slot={w} />
                  </div>
                ))}
                <p>Both people must agree before the new time is confirmed.</p>
                <button type="button" className="action" onClick={() => setReview(null)}>
                  Edit request
                </button>
              </div>
            )}
          </Form>
        </Panel>
        <div className="stack">
          {original && (
            <Panel title="Current booking">
              <Event session={original} />
              <p>Your booking stays confirmed until a replacement is accepted.</p>
            </Panel>
          )}
          <Panel title="Choosing a time">
            <p>
              {!lecturer && !original && 'Suggest a time at least 2 hours ahead. Your advisor will review your request. '}Choose{' '}
              {lecturer ? 'one time' : 'up to three times'} in the next 90 days. Each session lasts
              30 or 60 minutes, Monday–Friday, 08:00–17:30 MYT. The other person must agree before a
              time is reserved.
            </p>
            {!lecturer && !original && !params.reply && (
              <div className="bottom">
                <Link to="book">See available slots</Link>
              </div>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
export function RequestList({ items }) {
  return items.map((p) => (
    <a className="item" key={p.id} href={'#proposal?id=' + p.id}>
      <div className="grow">
        <h3>
          {p.name} · {p.purpose}
        </h3>
        <p>
          {p.original ? 'Reschedule' : 'New appointment'} · {formatDateTime(p.created_at)}
        </p>
      </div>
      <span className={'pill ' + (p.mine ? '' : 'amber')}>
        {p.state === 'pending' ? (p.mine ? 'Awaiting reply' : 'Review request') : p.state}
      </span>
      <span className="action">View</span>
    </a>
  ));
}
export function Proposal(props) {
  const { requests, params, lecturer, finish, sessions } = props;
  const p = requests.find((x) => x.id === Number(params.id));
  const [choice, choose] = useState(0);
  if (!p) return <Link to="appointments">Return to appointments</Link>;
  const original = sessions.find((a) => a.id === p.original);
  const pending = p.state === 'pending';
  const respond = (action) => async (fields) => {
    const result = await send('requests/' + p.id, { action, choice, ...fields });
    finish(
      result.appointment ? 'appointment?id=' + result.appointment : 'appointments?show=cancelled',
      result.appointment ? 'Appointment confirmed.' : 'Request ' + result.state + '.',
    );
  };
  const back = 'appointments?show=requests';
  return (
    <>
      <Heading
        title={p.original ? 'Reschedule request' : 'Appointment request'}
        subtitle={p.name + ' · ' + formatDateTime(p.created_at)}
      >
        <Link to={back}>All requests</Link>
      </Heading>
      <div className="grid">
        <div className="stack">
          <Panel title={p.purpose} action={<span className="pill">{p.state}</span>}>
            {p.options.map((w, i) => (
              <label className="item" key={i}>
                {pending && !p.mine && (
                  <input
                    type="radio"
                    name="option"
                    checked={choice === i}
                    onChange={() => choose(i)}
                  />
                )}
                <span>
                  <strong>{formatWeekdayDate(w.date)}</strong>
                  <Timing slot={w} />
                  {w.venue}
                </span>
              </label>
            ))}
            {p.reason && <p>Reason: {p.reason}</p>}
            {p.booking && (
              <Link to={'appointment?id=' + p.booking}>View confirmed appointment</Link>
            )}
            {pending && !p.mine && (
              <Form label="Accept selected time" submit={respond('accept')}>
                {lecturer && <Venue key={choice} format={p.options[choice].meeting_format} />}
              </Form>
            )}
          </Panel>
          {pending && !p.mine && (
            <Panel title="Decline request">
              <Form label="Decline request" tone="danger" submit={respond('decline')}>
                <label>
                  Reason
                  <textarea required className="input" name="reason" maxLength={500} />
                </label>
              </Form>
            </Panel>
          )}
        </div>
        <div className="stack">
          {lecturer && <Planner key={choice} {...props} compact initial={p.options[choice].date} />}
          {original && (
            <Panel title="Original appointment">
              <Event session={original} />
              <Link to={'appointment?id=' + original.id}>View appointment</Link>
            </Panel>
          )}
          {pending &&
            (p.mine ? (
              <Panel title="Awaiting a reply">
                <Form label="Withdraw request" tone="pale" submit={respond('withdraw')}>
                  <p>Withdrawing this request leaves any existing booking unchanged.</p>
                </Form>
              </Panel>
            ) : (
              <Panel title="Times don’t work?">
                <Link to={'request?reply=' + p.id}>Suggest another time</Link>
              </Panel>
            ))}
          {p.previous && <Link to={'proposal?id=' + p.previous}>Previous proposal</Link>}
        </div>
      </div>
    </>
  );
}
function BatchReview({ preview, remove = false }) {
  if (!preview) return null;
  const groups = new Map();
  for (const row of preview.plan) {
    const [date, a, b] = row.slice(-3);
    if (!groups.has(date)) groups.set(date, []);
    groups.get(date).push(a.slice(0, 5) + '–' + b.slice(0, 5));
  }
  return (
    <section className="batch-review" aria-live="polite">
      <h3>
        {preview.count} slots to {remove ? 'remove' : 'publish'} · {groups.size} days
      </h3>
      {!remove && (
        <p>
          {preview.blocked.length} blocked days · {preview.lunch} lunch overlaps · {preview.skipped}{' '}
          past or conflicting times skipped
          {preview.blocked.length > 0 && <span> · Blocked on {preview.blocked.map(formatWeekdayDate).join(', ')}</span>}
        </p>
      )}
      {preview.count === 0 ? (
        <p>Try different dates or times.</p>
      ) : (
        <div className="batch-list">
          {Array.from(groups, ([date, times]) => (
            <details key={date}>
              <summary>
                {formatWeekdayDate(date)} · {times.length} slots
              </summary>
              <p>{times.join(' · ')}</p>
            </details>
          ))}
        </div>
      )}
    </section>
  );
}
function IndividualSlots({ slots }) {
  const now = useScheduleTime();
  const editable = slots.filter((s) => !s.private && !s.is_booked &&
    Date.parse(s.date + 'T' + s.start_time + '+08:00') > now);
  const dates = [...new Set(editable.map((s) => s.date))];
  const [selected, select] = useState('');
  const date = dates.includes(selected) ? selected : dates[0];
  return (
    <Panel title="Individual slots" tone="stack">
      {!date ? <p>No future unbooked slots to manage.</p> : (
        <>
          <label>
            Date
            <select className="input" value={date} onChange={(e) => select(e.target.value)}>
              {dates.map((d) => <option key={d} value={d}>{formatWeekdayDate(d)}</option>)}
            </select>
          </label>
          {editable.filter((s) => s.date === date).map((s) => (
            <div className="flex" key={s.id}>
              <Timing slot={s} />
              <Link to={'slot?id=' + s.id}>Edit</Link>
              <Link to={'remove?id=' + s.id}>Remove</Link>
            </div>
          ))}
        </>
      )}
    </Panel>
  );
}

function RemoveRange({ today, finish }) {
  const [preview, set] = useState(null);
  async function remove(data) {
    if (!preview) return set(await send('hours', { ...data, action: 'preview_remove' }));
    try {
      const result = await send('hours', { ...data, action: 'remove', plan: preview.plan });
      finish('availability?date=' + data.date, result.count + ' open slots removed.');
    } finally {
      set(null);
    }
  }
  return (
    <Panel title="Bulk removal">
      <p>
        Only future, unbooked public slots within these dates will be removed. Pending and confirmed
        appointments stay in place.
      </p>
      <Form
        label={preview ? 'Confirm removal' : 'Preview removal'}
        disabled={preview?.count === 0}
        tone={preview ? 'danger' : 'pale'}
        invalidate={() => set(null)}
        submit={remove}
      >
        <div className="flex">
          {['date', 'until'].map((name) => (
            <label key={name}>
              {name === 'date' ? 'From' : 'Through'}
              <input
                type="date"
                name={name}
                required
                className="input"
                min={today}
                max={shift(today, 90)}
                defaultValue={today}
              />
            </label>
          ))}
        </div>
        <BatchReview preview={preview} remove />
        {preview && (
          <button className="action" type="button" onClick={() => set(null)}>
            Cancel removal
          </button>
        )}
      </Form>
    </Panel>
  );
}
export function Hours({ today, blocked, finish, slots, sessions, params }) {
  const mode = params.mode;
  const [split, setSplit] = useState(false);
  const [blockDate, selectBlock] = useState('');
  const affected = sessions.filter((a) => a.when.date === blockDate && a.status === 'scheduled');
  const waiting = affected.filter((a) => a.booking_status === 'pending').length;
  const open = slots.filter((s) => s.date === blockDate && !s.private && !s.is_booked).length;
  const location = slots.findLast(
    (s) => s.meeting_format === 'in_person' && !s.is_booked && s.venue,
  )?.venue;
  const [first, setFirst] = useState(workday(today));
  const [days, setDays] = useState([0, 1, 2, 3, 4]);
  const [gap, setGap] = useState(0);
  const [lunch, setLunch] = useState(false);
  const [preview, setPreview] = useState(null);
  const [period, setPeriod] = useState('week');
  const [until, setUntil] = useState(shift(workday(today), 6));
  const last =
    first && (period === 'week' ? shift(first, 6) : period === 'month' ? monthEnd(first) : until);
  const perDay = split && period !== 'weekly' ? days : null;
  async function publish(data) {
    const values = {
      ...data,
      weekdays: period === 'weekly' ? [(new Date(first).getUTCDay() + 6) % 7] : days,
    };
    if (perDay) {
      values.schedule = perDay.map((weekday) => ({
        weekday,
        start_time: data['start_time_' + weekday],
        end_time: data['end_time_' + weekday],
      }));
      values.start_time = values.schedule[0].start_time;
      values.end_time = values.schedule[0].end_time;
    }
    if (!preview) return setPreview(await send('hours', { ...values, action: 'preview' }));
    let result;
    try {
      result = await send('hours', { ...values, plan: preview.plan, action: 'publish' });
    } finally {
      setPreview(null);
    }
    finish(
      'availability?date=' + data.date,
      result.count + ' slots published. ' + result.skipped + ' past or overlapping times skipped.',
    );
  }
  const change = (action) => async (data) => {
    await send('hours', { action, ...data });
    finish('availability', action === 'block' ? 'Date blocked.' : 'Date reopened.');
  };
  return (
    <>
      <Heading
        title={
          mode === 'block'
            ? 'Block dates'
            : mode === 'manage'
              ? 'Manage availability'
              : 'Add availability'
        }
        subtitle="Monday–Friday · 08:00–17:30 MYT · Up to 90 days ahead"
      >
        <Link to="availability">Consultation hours</Link>
      </Heading>
      {mode === 'manage' ? (
        <div className="stack">
          <IndividualSlots slots={slots} />
          <RemoveRange today={today} finish={finish} />
        </div>
      ) : mode !== 'block' ? (
        <>
          <AvailabilityModes />
          <Panel tone="recurring-hours">
            <Form
              label={preview ? 'Publish availability' : 'Preview slots'}
              disabled={preview?.count === 0 || (period !== 'weekly' && !days.length)}
              submit={publish}
              invalidate={() => setPreview(null)}
            >
              <label>
                Schedule length
                <select className="input" value={period} onChange={(e) => setPeriod(e.target.value)}>
                  <option value="week">One week</option>
                  <option value="month">One month</option>
                  <option value="custom">Custom date range</option>
                  <option value="weekly">Same day each week</option>
                </select>
              </label>
              {period !== 'weekly' && (
                <div>
                  <h4>Available weekdays</h4>
                  <div className="day-options">
                    {['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map((name, i) => (
                      <button
                        key={name}
                        type="button"
                        aria-pressed={days.includes(i)}
                        onClick={() => {
                          setDays(days.includes(i) ? days.filter((d) => d !== i) : [...days, i]);
                          setPreview(null);
                        }}
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                  {!days.length && <p>Select at least one weekday.</p>}
                  <label>
                    <input
                      type="checkbox"
                      checked={split}
                      onChange={(e) => setSplit(e.target.checked)}
                    />{' '}
                    Set different hours for each weekday
                  </label>
                </div>
              )}
              <input
                type="hidden"
                name="repeat"
                value={period === 'weekly' ? 'weekly' : 'weekdays'}
              />
              <WindowFields
                today={today}
                weekly
                perDay={perDay}
                location={location}
                first={first}
                setFirst={(date) => {
                  setFirst(date);
                  if (date > until) setUntil(date);
                }}
                endDate={period === 'week' || period === 'month' ? (
                  <div>
                    <input type="hidden" name="until" value={last} />
                    {last && <span aria-live="polite">Ends {formatWeekdayDate(last)}</span>}
                  </div>
                ) : (
                  <label>
                    End date
                    <input required className="input" name="until" type="date"
                      min={first} max={shift(today, 90)} value={until}
                      onChange={(e) => setUntil(e.target.value)} />
                  </label>
                )}
              >
                {true}
              </WindowFields>
              <details className="optional-breaks">
                <summary>
                  Optional breaks
                  {gap > 0 && ' · ' + gap + ' min gap'}
                  {lunch && ' · Lunch enabled'}
                </summary>
                <div className="stack">
                  <label>
                    Gap between sessions
                    <select className="input" name="gap" value={gap}
                      onChange={(e) => setGap(Number(e.target.value))}>
                      {[0, 30, 60, 90, 120].map((n) => (
                        <option key={n} value={n}>
                          {n ? n + ' minutes' : 'None'}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <input type="checkbox" checked={lunch} onChange={(e) => setLunch(e.target.checked)} />{' '}
                    Include lunch break
                  </label>
                  {lunch && (
                    <div className="flex">
                      {['lunch_start', 'lunch_end'].map((name, n) => (
                        <label key={name}>
                          {n ? 'Resume at' : 'Break starts'}
                          <select name={name} className="input" defaultValue={n ? '13:00' : '12:00'}>
                            {Array.from(
                              { length: 20 },
                              (_, i) =>
                                String(8 + Math.floor(i / 2)).padStart(2, '0') + (i % 2 ? ':30' : ':00'),
                            ).map((time) => (
                              <option key={time}>{time}</option>
                            ))}
                          </select>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              </details>
              <BatchReview preview={preview} />
              <div className="note">
                Skips weekends, blocked dates, past times and existing slots. Only complete sessions
                are published.
              </div>
            </Form>
          </Panel>
        </>
      ) : (
        <div className="grid equal">
          <Panel title="Block a date">
            <Form
              submit={change('block')}
              disabled={!blockDate || !!affected.length || blocked.includes(blockDate)}
              label="Block date"
              tone="pale"
            >
              <p>
                Blocking hides availability and prevents new requests for this day. Unblocking
                restores open times.
              </p>
              <label>
                Date
                <input
                  className="input"
                  type="date"
                  name="date"
                  min={today}
                  max={shift(today, 90)}
                  required
                  value={blockDate}
                  onChange={(e) => selectBlock(e.target.value)}
                />
              </label>
              {blockDate && (
                <div className="note" aria-live="polite">
                  {blocked.includes(blockDate) ? (
                    'Already blocked.'
                  ) : (
                    <>
                      <strong>
                        {affected.length - waiting} confirmed · {waiting} pending · {open} open
                        slots
                      </strong>
                      {affected.length > 0 && (
                        <p>
                          Resolve pending requests and move or cancel confirmed appointments first.
                        </p>
                      )}
                      {affected.map((a) => (
                        <div key={a.id}>
                          <Link to={'appointment?id=' + a.id}>
                            {a.when.start_time.slice(0, 5)} · {a.student_name} ·{' '}
                            {a.booking_status === 'pending' ? 'Pending' : 'Confirmed'}
                          </Link>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              )}
            </Form>
          </Panel>
          <Panel title="Blocked dates">
            {!blocked.length && <p>No dates blocked.</p>}
            {blocked.map((date) => (
              <Form key={date} submit={change('unblock')} label="Unblock" tone="pale">
                <input type="hidden" name="date" value={date} />
                <p>{formatWeekdayDate(date)}</p>
              </Form>
            ))}
          </Panel>
        </div>
      )}
    </>
  );
}
export function LiveSession({ session, lecturer, finish, requests }) {
  const [snapshot, setSnapshot] = useState(null);
  const latest = snapshot?.source === session ? snapshot.data : session;
  const [code, setCode] = useState(null);
  const [now, setNow] = useState(Date.now);
  const [warning, setWarning] = useState('');
  const id = session.id;
  const path = 'attendance/' + id;
  const start = Date.parse(session.when.date + 'T' + session.when.start_time + '+08:00');
  const end = Date.parse(session.when.date + 'T' + session.when.end_time + '+08:00');
  const active = latest.status === 'scheduled' && now >= start - 600000;
  const verified = Boolean(latest.verified_at);
  const pending = requests.find((p) => p.original === id && p.state === 'pending');
  useEffect(() => {
    if (session.status !== 'scheduled') return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [session.status]);
  useEffect(() => {
    if (!active) return;
    let alive = true;
    async function sync() {
      try {
        const data = await apiRequest('/appointments/' + id + '/', { base: '/api/scheduling' });
        if (alive) {
          setSnapshot({ source: session, data });
          setWarning('');
        }
      } catch (e) {
        if (alive) setWarning(e.message);
      }
    }
    const timer = setInterval(sync, 8000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [active, id, session]);
  const act = (action) => async (values) => {
    const result = await send(path, { action, ...values });
    if (action === 'start') {
      setCode(result);
      setSnapshot({
        source: session,
        data: { ...latest, lecturer_checkin: new Date().toISOString() },
      });
    } else
      finish(
        'appointment?id=' + id,
        {
          checkin: 'Arrival recorded.',
          verify: 'Attendance verified.',
          end: 'Consultation ended.',
          report: 'Absence report recorded for review.',
          venue: 'Meeting details saved.',
        }[action],
      );
  };
  if (latest.status === 'cancelled') return null;
  const past = latest.status === 'ended' || now >= end;
  const live = active && !past;
  const report = lecturer ? latest.lecturer_report : latest.student_report;
  const canMove =
    latest.status === 'scheduled' &&
    !latest.lecturer_checkin &&
    !latest.student_checkin &&
    now < start;
  return (
    <>
      {latest.status === 'scheduled' && !past && (
        <Panel title="Meeting details">
          {latest.venue ? (
            (latest.when?.meeting_format || session.when.meeting_format) === 'online' &&
            latest.venue.startsWith('https://') ? (
              <a className="action" target="_blank" rel="noreferrer" href={latest.venue}>
                Join online meeting ↗
              </a>
            ) : (
              <h4>{latest.venue}</h4>
            )
          ) : (
            <p>Meeting details have not been provided yet.</p>
          )}
          {lecturer && (
            <details>
              <summary>Update meeting details</summary>
              <Form submit={act('venue')} label="Save details">
                <Venue format={session.when.meeting_format} initial={latest.venue} />
              </Form>
            </details>
          )}
          {canMove && (
            <div className="bottom">
              {pending ? (
                <Link to={'proposal?id=' + pending.id}>Review reschedule request</Link>
              ) : (
                <Link to={'request?move=' + id}>Request a new time</Link>
              )}
              <a className="action" href={'#cancel?id=' + id}>
                Cancel appointment
              </a>
            </div>
          )}
        </Panel>
      )}
      <Panel
        title="Attendance"
        action={
          <span className={'pill ' + (verified ? 'green' : '')}>
            {verified
              ? 'Verified'
              : latest.student_report || latest.lecturer_report
                ? 'Under review'
                : past
                  ? 'Unverified'
                  : 'Pending'}
          </span>
        }
      >
        {warning && <p role="alert">{warning}</p>}
        {['lecturer', 'student'].map((role) => (
          <div className="summary" key={role}>
            <span>{role === 'lecturer' ? 'Lecturer' : 'Student'} check-in</span>
            <strong>
              {latest[role + '_checkin']
                ? formatDateTime(latest[role + '_checkin'])
                : 'Not recorded'}
            </strong>
          </div>
        ))}
        {verified && (
          <p>
            Verified {formatDateTime(latest.verified_at)}. This meeting counts towards attendance.
          </p>
        )}
        {latest.ended_at && <p>Ended {formatDateTime(latest.ended_at)}</p>}
        {latest.status === 'scheduled' && !active && (
          <div className="note">Check-in opens 10 minutes before the scheduled start.</div>
        )}
        {live &&
          !verified &&
          (lecturer ? (
            <Form
              submit={act('start')}
              label={latest.lecturer_checkin ? 'Generate new code' : 'Start consultation'}
            >
              {code && Date.parse(code.expires) > now && (
                <div aria-live="polite">
                  <div className="attendance-code">{code.code}</div>
                  <p>Expires in {Math.ceil((Date.parse(code.expires) - now) / 1000)} seconds</p>
                </div>
              )}
              <p>
                Share the code with the student during the meeting. A new code invalidates the
                previous one.
              </p>
            </Form>
          ) : (
            <>
              {!latest.student_checkin && (
                <Form submit={act('checkin')} label="I’m here" tone="pale">
                  <p>Record your arrival even if your lecturer has not started the meeting.</p>
                </Form>
              )}
              <Form submit={act('verify')} label="Confirm attendance">
                <label>
                  Six-digit code from your lecturer
                  <input
                    className="input"
                    name="code"
                    pattern="[0-9]{6}"
                    inputMode="numeric"
                    maxLength={6}
                    required
                  />
                </label>
              </Form>
            </>
          ))}
        {live && verified && lecturer && <Form submit={act('end')} label="End consultation" />}
        {latest.status === 'incomplete' && !session.record && (
          <a
            className="action"
            href={'#' + (lecturer ? 'lecturer-summary' : 'student-reflection') + '?id=' + id}
            onClick={(e) => {
              e.preventDefault();
              finish('record?id=' + id, 'Session ended.');
            }}
          >
            Open consultation record
          </a>
        )}
        {latest.student_report && <p>Student report · {latest.student_report}</p>}
        {latest.lecturer_report && <p>Lecturer report · {latest.lecturer_report}</p>}
        {past && !verified && !report && ['scheduled', 'ended'].includes(latest.status) && (
          <Form
            submit={act('report')}
            label={lecturer ? 'Report student absence' : 'Report lecturer absence'}
            tone="pale"
          >
            <label>
              What happened? This report is visible to both participants.
              <textarea className="input" name="reason" maxLength={500} required />
            </label>
          </Form>
        )}
      </Panel>
    </>
  );
}
