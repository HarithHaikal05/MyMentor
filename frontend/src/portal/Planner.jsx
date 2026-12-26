import { useState, useEffect } from 'react';
import { Panel, Link } from './shared';
import Calendar from '../components/scheduling/Calendar';
import { formatWeekdayDate } from '../lib/format';
import { apiRequest } from '../lib/api';
import './planner.css';

import { shift, weekday, availableToStudents } from './workdays';
const times = Array.from(
  { length: 20 },
  (_, i) => String(8 + Math.floor(i / 2)).padStart(2, '0') + (i % 2 ? ':30' : ':00'),
);
export function TimeFields({ index = '', slot, range = false, startAt }) {
  const initial = slot?.start_time.slice(0, 5) || startAt;
  const [start, set] = useState(times.slice(0, -1).includes(initial) ? initial : '08:00');
  const ends = times.slice(times.indexOf(start) + 1, range ? undefined : times.indexOf(start) + 3);
  const [end, change] = useState(slot?.end_time.slice(0, 5) || (range ? '17:30' : ends[0]));
  return (
    <>
      <label className="grow">
        Start (MYT)
        <select
          className="input"
          name={'start_time' + index}
          value={start}
          onChange={(e) => {
            const v = e.target.value;
            set(v);
            if (!range || v >= end) change(times[times.indexOf(v) + 1]);
          }}
        >
          {times.slice(0, -1).map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
      <label className="grow">
        End (MYT)
        <select
          className="input"
          name={'end_time' + index}
          value={ends.includes(end) ? end : ends[0]}
          onChange={(e) => change(e.target.value)}
        >
          {ends.map((t, i) => (
            <option key={t} value={t}>
              {t}
              {range ? '' : i ? ' · 1 hour' : ' · 30 min'}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}

export function Decision({ a, lecturer, finish, quick = false }) {
  const [rejecting, setRejecting] = useState(false);
  const [reopen, setReopen] = useState(!a.when.private);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function decide(action, reason) {
    setBusy(true);
    setError('');
    try {
      await apiRequest('/appointments/' + a.id + '/' + action + '/', {
        base: '/api/scheduling',
        method: 'POST',
        body: { reason, reopen },
      });
      finish(
        quick ? window.location.hash.slice(1) : 'appointment?id=' + a.id,
        action === 'accept' ? 'Booking accepted.' : 'Booking rejected.',
      );
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (!lecturer)
    return (
      <Panel title="Pending approval">
        <p>
          Your advisor must approve this time. If they have not responded by the start time, the
          request expires.
        </p>
        <Link to={'cancel?id=' + a.id}>Cancel request</Link>
      </Panel>
    );
  const controls = (
    <div className="decision">
      {!rejecting ? (
        <div className="flex">
          <button className="btn" disabled={busy} onClick={() => decide('accept')}>
            Accept booking
          </button>
          <button className="btn pale" disabled={busy} onClick={() => setRejecting(true)}>
            Reject
          </button>
        </div>
      ) : (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            decide('reject', e.currentTarget.elements.reason.value.trim());
          }}
        >
          <label>
            Reason for rejection
            <textarea required name="reason" maxLength={500} className="input" />
          </label>
          {!a.when.private && (
            <fieldset>
              <legend>After rejection</legend>
              <label>
                <input
                  type="radio"
                  name="release"
                  checked={reopen}
                  onChange={() => setReopen(true)}
                />{' '}
                Keep this time available to other students
              </label>
              <label>
                <input
                  type="radio"
                  name="release"
                  checked={!reopen}
                  onChange={() => setReopen(false)}
                />{' '}
                Remove this time from my availability
              </label>
              {!availableToStudents({ ...a.when, is_booked: false }) && (
                <p>
                  The 24-hour booking deadline has passed. Students can still suggest a time with
                  two hours’ notice.
                </p>
              )}
            </fieldset>
          )}
          <div className="flex">
            <button className="btn danger" disabled={busy}>
              Reject booking
            </button>
            <button
              type="button"
              className="action"
              disabled={busy}
              onClick={() => setRejecting(false)}
            >
              Back
            </button>
          </div>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
  return quick ? controls : <Panel title="Pending approval">{controls}</Panel>;
}

function Week({ date, select, slots, blocked, bookings, proposals, today, now }) {
  const monday = shift(date, -((new Date(date).getUTCDay() + 6) % 7));
  return (
    <Panel title={'Week of ' + formatWeekdayDate(monday)}>
      <div className="flex">
        {[
          [-7, 'Previous'],
          [0, 'Today'],
          [7, 'Next'],
        ].map(([offset, label]) => (
          <button
            className="action"
            key={label}
            onClick={() => select(offset ? shift(date, offset) : today)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="week-days">
        {Array.from({ length: 5 }, (_, i) => {
          const d = shift(monday, i);
          const sessions = bookings.filter((a) => a.when.date === d);
          const waiting = sessions.filter(
            (a) => a.booking_status === 'pending' && a.status === 'scheduled',
          ).length;
          const open = slots.filter((s) => s.date === d && availableToStudents(s, now)).length;
          return (
            <button key={d} aria-pressed={date === d} onClick={() => select(d)}>
              <strong>{formatWeekdayDate(d)}</strong>
              <small>
                {blocked.includes(d) ? 'Blocked' : open + ' available'} ·{' '}
                {sessions.length - waiting} booked ·{' '}
                {waiting + proposals.filter((w) => w.date === d).length} pending
              </small>
            </button>
          );
        })}
      </div>
    </Panel>
  );
}

export function Planner({
  today,
  slots,
  blocked,
  requests,
  sessions,
  initial = today,
  compact = false,
  finish,
}) {
  const [weekly, toggle] = useState(false);
  const [date, select] = useState(initial);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const bookings = sessions.filter((a) => a.status !== 'cancelled');
  const proposals = requests
    .filter((p) => p.state === 'pending')
    .flatMap((p) => p.options.map((w) => ({ ...w, p })));
  const days = [
    ...new Set([...slots, ...bookings.map((a) => a.when), ...proposals].map((w) => w.date)),
  ];
  const closed = blocked.includes(date) || !weekday(date);
  const groups = [];
  times.slice(0, -1).forEach((t, i) => {
    const overlaps = (w) =>
      w.date === date && w.start_time.slice(0, 5) < times[i + 1] && w.end_time.slice(0, 5) > t;
    const a = bookings.find((a) => overlaps(a.when)),
      s = slots.find(overlaps);
    const pending = proposals.filter(overlaps);
    const state = a
      ? a.booking_status === 'pending' && a.status === 'scheduled'
        ? 'Pending'
        : 'Confirmed'
      : closed
        ? 'Blocked'
        : s
          ? availableToStudents(s, now)
            ? 'Available'
            : 'Booking closed'
          : pending.length
            ? 'Pending'
            : 'Not published';
    const future = Date.parse(date + 'T' + t + ':00+08:00') > now;
    const key = [state, a?.id, future, ...pending.map((w) => w.p.id)].join('/');
    const previous = groups.at(-1);
    if (previous?.key === key) {
      previous.end = times[i + 1];
      if (s && !previous.slots.includes(s)) previous.slots.push(s);
    } else
      groups.push({
        key,
        start: t,
        end: times[i + 1],
        a,
        state,
        future,
        pending,
        slots: s ? [s] : [],
      });
  });
  const rows = groups.map(({ start, end, state, a, future, pending, slots: free }) => (
    <div className="plan-row" key={date + start}>
      <time>
        {start}
        <br />
        {end}
      </time>
      <div>
        <span className={'plan-state ' + state}>
          {state}
          {state === 'Available' ? ' · ' + free.length : ''}
        </span>
        {a && <a href={'#appointment?id=' + a.id}>{a.student_name} · View</a>}
        {a && state === 'Pending' && !compact && (
          <>
            <p>{a.purpose}</p>
            <Decision a={a} lecturer finish={finish} quick />
          </>
        )}
        {!a &&
          !closed &&
          !free.some((s) => s.private || s.is_booked) &&
          future &&
          (free.length ? (
            <details>
              <summary>Manage slots</summary>
              {free.map((s) => (
                <div className="flex" key={s.id}>
                  {s.start_time.slice(0, 5)}–{s.end_time.slice(0, 5)}
                  <a href={'#slot?id=' + s.id}>Modify</a>
                  <a href={'#remove?id=' + s.id}>Remove</a>
                </div>
              ))}
            </details>
          ) : (
            date <= shift(today, 90) && (
              <a href={'#slot?date=' + date + '&start=' + start}>+ Add slot</a>
            )
          ))}
        {pending.map((w) => (
          <a key={w.p.id} href={'#proposal?id=' + w.p.id}>
            {w.p.name} · {w.p.mine ? 'Proposed' : 'Request'}
          </a>
        ))}
      </div>
    </div>
  ));
  const timeline = (
    <Panel title={formatWeekdayDate(date)}>
      <p>08:00 – 17:30 · Malaysia time · Standard bookings close 24 hours ahead</p>
      <div className="day-plan">{rows}</div>
    </Panel>
  );
  if (compact) return timeline;
  return (
    <div className="grid equal">
      <div className="stack">
        <div className="flex">
          {['Month', 'Week'].map((v, i) => (
            <button
              key={v}
              className={'btn ' + (weekly === !!i ? '' : 'pale')}
              aria-pressed={weekly === !!i}
              onClick={() => toggle(!!i)}
            >
              {v}
            </button>
          ))}
          {!weekly && (
            <button className="action" onClick={() => select(today)}>
              Today
            </button>
          )}
        </div>
        {weekly ? (
          <Week {...{ date, select, blocked, slots, bookings, proposals, today, now }} />
        ) : (
          <div className="mm-scheduling">
            <Calendar
              browse
              blocked={blocked}
              selectedDate={date}
              availableDates={days}
              onDateSelect={select}
            />
          </div>
        )}
        <Panel title="Awaiting approval">
          {!bookings.some((a) => a.status === 'scheduled' && a.booking_status === 'pending') &&
            !requests.some((p) => p.state === 'pending' && !p.mine) && (
              <p>No requests awaiting your decision.</p>
            )}
          {bookings
            .filter((a) => a.status === 'scheduled' && a.booking_status === 'pending')
            .map((a) => (
              <div className="item" key={a.id}>
                <Link to={'appointment?id=' + a.id}>
                  {a.student_name} · {a.when.date} · {a.when.start_time.slice(0, 5)}
                </Link>
              </div>
            ))}
          {requests
            .filter((p) => p.state === 'pending' && !p.mine)
            .map((p) => (
              <div className="item" key={p.id}>
                <Link to={'proposal?id=' + p.id}>
                  {p.name} · {p.purpose}
                </Link>
              </div>
            ))}
          <Link to="appointments?show=requests">View all requests</Link>
        </Panel>
      </div>
      {timeline}
    </div>
  );
}
