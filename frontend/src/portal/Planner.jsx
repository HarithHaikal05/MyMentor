import { useState } from 'react';
import { Panel, Link } from './shared';
import Calendar from '../components/scheduling/Calendar';
import { formatWeekdayDate } from '../lib/format';
import { apiRequest } from '../lib/api';
import './planner.css';

import { noticeHours, useScheduleTime, shift, workday, weekday, availableToStudents } from './workdays';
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
        {range ? 'Available from' : 'Start time'}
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
        {range ? 'Available until' : 'End time'}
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
        <Link to={'cancel?id=' + a.id}>Withdraw request</Link>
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
                  The {noticeHours}-hour booking deadline has passed for this slot.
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

function dailyActivity(slots, bookings, proposals, now) {
  const days = new Map();
  function add(date, status) {
    if (!days.has(date)) days.set(date, {});
    const day = days.get(date);
    day[status] = (day[status] || 0) + 1;
  }
  for (const slot of slots) {
    if (slot.private || slot.is_booked) continue;
    if (availableToStudents(slot, now)) add(slot.date, 'Available');
    else if (Date.parse(slot.date + 'T' + slot.start_time + '+08:00') > now)
      add(slot.date, 'Booking closed');
  }
  for (const a of bookings) {
    if (a.booking_status === 'accepted') add(a.when.date, 'Confirmed');
    if (a.booking_status === 'pending' && a.status === 'scheduled') add(a.when.date, 'Pending');
  }
  for (const p of proposals) {
    for (const date of new Set(p.options.map((w) => w.date))) add(date, 'Pending');
  }
  return days;
}

function Week({ date, select, activity }) {
  const monday = shift(date, -((new Date(date).getUTCDay() + 6) % 7));
  return (
    <Panel title={'Week of ' + formatWeekdayDate(monday)}>
      <div className="flex">
        {[
          [-7, 'Previous'],
          [7, 'Next'],
        ].map(([offset, label]) => (
          <button
            className="action"
            key={label}
            onClick={() => select(shift(date, offset))}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="week-days">
        {Array.from({ length: 5 }, (_, i) => {
          const d = shift(monday, i);
          const counts = Object.entries(activity.get(d) || {});
          return (
            <button key={d} aria-pressed={date === d} onClick={() => select(d)}>
              <strong>{formatWeekdayDate(d)}</strong>
              <small className="week-counts">
                {counts.length ? counts.map(([status, count]) => (
                  <span className={'plan-state ' + status} key={status}>
                    {count} {status.toLowerCase()}
                  </span>
                )) : 'No availability'}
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
  requests,
  sessions,
  initial = today,
  compact = false,
  finish,
}) {
  const [weekly, toggle] = useState(false);
  const [calendarKey, resetMonth] = useState(0);
  const [date, select] = useState(initial);
  const now = useScheduleTime();
  const bookings = sessions.filter((a) => a.status !== 'cancelled');
  const pendingRequests = requests.filter((p) => p.state === 'pending');
  const proposals = pendingRequests.flatMap((p) => p.options.map((w) => ({ ...w, p })));
  const decisions = pendingRequests.filter((p) => !p.mine);
  const waiting = bookings.filter((a) => a.status === 'scheduled' && a.booking_status === 'pending');
  const approvalCount = waiting.length + decisions.length;
  const activity = dailyActivity(slots, bookings, pendingRequests, now);
  const closed = !weekday(date);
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
        ? 'Weekend'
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
      {closed ? <p>No consultations on weekends.</p> : (
        <>
          <p>{compact ? 'Malaysia time · ' : ''}New requests require at least {noticeHours} hours’ notice.</p>
          <div className="day-plan">{rows}</div>
        </>
      )}
    </Panel>
  );
  if (compact) return timeline;
  return (
    <div className="stack availability-plan">
      <div className="flex">
        {['Month', 'Week'].map((v, i) => (
          <button
            key={v}
            className={'btn ' + (weekly === !!i ? '' : 'pale')}
            aria-pressed={weekly === !!i}
            onClick={() => {
              if (i) select(workday(date));
              toggle(!!i);
            }}
          >
            {v}
          </button>
        ))}
        <button className="action" onClick={() => {
          select(today);
          resetMonth((key) => key + 1);
          if (!weekday(today)) toggle(false);
        }}>
          Today
        </button>
      </div>
      <div className="grid equal">
        {weekly ? (
          <Week {...{ date, select, activity }} />
        ) : (
          <div className="mm-scheduling">
            <Calendar
              key={calendarKey}
              browse
              selectedDate={date}
              activity={activity}
              onDateSelect={select}
            />
          </div>
        )}
        <div className="stack">
          {timeline}
          {approvalCount === 0 ? (
            <p className="approval-empty">No requests awaiting approval.</p>
          ) : (
            <Panel title={'Awaiting approval · ' + approvalCount}>
              {waiting.map((a) => (
                <div className="item" key={a.id}>
                  <Link to={'appointment?id=' + a.id}>
                    {a.student_name} · {a.when.date} · {a.when.start_time.slice(0, 5)}
                  </Link>
                </div>
              ))}
              {decisions.map((p) => (
                <div className="item" key={p.id}>
                  <Link to={'proposal?id=' + p.id}>
                    {p.name} · {p.purpose}
                  </Link>
                </div>
              ))}
              <Link to="appointments?show=requests">View all requests</Link>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
