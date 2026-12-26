import { useState } from 'react';
import { Panel, Link } from './shared';
import Calendar from '../components/scheduling/Calendar';
import { formatWeekdayDate } from '../lib/format';
import { apiRequest } from '../lib/api';
import './planner.css';

import { shift, weekday, bookable } from './workdays';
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

export function Decision({ a, lecturer, finish }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function decide(action, reason) {
    setBusy(true);
    setError('');
    try {
      await apiRequest('/appointments/' + a.id + '/' + action + '/', {
        base: '/api/scheduling',
        method: 'POST',
        body: { reason },
      });
      finish(
        'appointment?id=' + a.id,
        action === 'accept' ? 'Booking accepted.' : 'Booking rejected.',
      );
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel title="Pending approval">
      {lecturer ? (
        <div className="stack">
          <p>Review the full day before confirming this booking.</p>
          <button className="btn" disabled={busy} onClick={() => decide('accept')}>
            Accept booking
          </button>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              decide('reject', e.target.elements.reason.value.trim());
            }}
          >
            <label>
              Reason for rejection
              <textarea required name="reason" maxLength={500} className="input" />
            </label>
            <button className="btn danger" disabled={busy}>
              Reject booking
            </button>
          </form>
          {error && <p role="alert">{error}</p>}
        </div>
      ) : (
        <>
          <p>Your advisor must accept this time before the consultation is confirmed.</p>
          <Link to={'cancel?id=' + a.id}>Cancel request</Link>
        </>
      )}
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
}) {
  const [date, select] = useState(initial);
  const [now] = useState(Date.now);
  const bookings = sessions.filter((a) => a.status !== 'cancelled');
  const proposals = requests
    .filter((p) => p.state === 'pending')
    .flatMap((p) => p.options.map((w) => ({ ...w, p })));
  const days = [
    ...new Set([...slots, ...bookings.map((a) => a.when), ...proposals].map((w) => w.date)),
  ];
  const closed = blocked.includes(date) || !weekday(date);
  const rows = times.slice(0, -1).map((t, i) => {
    const overlaps = (w) =>
      w.date === date && w.start_time.slice(0, 5) < times[i + 1] && w.end_time.slice(0, 5) > t;
    const a = bookings.find((a) => overlaps(a.when)),
      s = slots.find(overlaps);
    const pending = proposals.filter(overlaps);
    const state = a
      ? a.booking_status === 'pending' && a.status === 'scheduled'
        ? 'Pending'
        : 'Booked'
      : closed
        ? 'Blocked'
        : s
          ? bookable(s)
            ? 'Free'
            : 'Outside hours'
          : pending.length
            ? 'Pending'
            : 'Unpublished';
    const future = Date.parse(date + 'T' + t + ':00+08:00') > now;
    return (
      <div className="plan-row" key={t}>
        <time>{t}</time>
        <div>
          <span className={'plan-state ' + state}>{state}</span>
          {a ? (
            <a href={'#appointment?id=' + a.id}>{a.student_name} · View</a>
          ) : !closed && s && future ? (
            <>
              <a href={'#slot?id=' + s.id}>Modify</a>
              <a href={'#remove?id=' + s.id}>Remove</a>
            </>
          ) : (
            !closed &&
            future &&
            date <= shift(today, 90) && <a href={'#slot?date=' + date + '&start=' + t}>+ Add</a>
          )}
          {pending.map((w) => (
            <a key={w.p.id} href={'#proposal?id=' + w.p.id}>
              {w.p.name} · {w.p.mine ? 'Proposed' : 'Request'}
            </a>
          ))}
        </div>
      </div>
    );
  });
  const timeline = (
    <Panel title={formatWeekdayDate(date)}>
      <p>08:00 – 17:30 · Malaysia time</p>
      <div className="day-plan">
        {rows}
        <time>17:30</time>
      </div>
    </Panel>
  );
  if (compact) return timeline;
  return (
    <div className="grid equal">
      <div className="stack">
        <div className="mm-scheduling">
          <Calendar
            browse
            blocked={blocked}
            selectedDate={date}
            availableDates={days}
            onDateSelect={select}
          />
        </div>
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
