import { Planner, TimeFields } from './Planner';
import { bookingNotice, workday, availableToStudents, useScheduleTime } from './workdays';
import { useState } from 'react';
import { AvailabilityModes, Venue } from './Workflow';
import Calendar from '../components/scheduling/Calendar';
import {
  bookAppointment,
  cancelAppointment,
  createAvailability,
  updateAvailability,
  removeAvailability,
} from '../services/schedulingApi';
import { formatWeekdayDate, formatTime } from '../lib/format';
import { Heading, Link, Panel, Timing, Event } from './shared';

function Submit({ children, action, label, back, danger }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await action(Object.fromEntries(new FormData(e.currentTarget)));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }
  return (
    <form className="stack" onSubmit={submit}>
      {children}
      {error && (
        <p role="alert" className="note red">
          {error}
        </p>
      )}
      <div className="flex">
        <button disabled={busy} className={'btn ' + (danger ? 'danger' : '')}>
          {busy ? 'Saving…' : label}
        </button>
        {back && <a href={'#' + back}>Go back</a>}
      </div>
    </form>
  );
}
export function Cancel({ session, finish }) {
  const pending = session.booking_status === 'pending';
  return (
    <Panel title={pending ? 'Withdraw request' : 'Cancel appointment'}>
      <Event session={session} />
      <Submit
        label={pending ? 'Withdraw request' : 'Confirm cancellation'}
        danger
        back={'appointment?id=' + session.id}
        action={async ({ reason }) => {
          await cancelAppointment(session.id, reason.trim());
          finish('appointments?show=cancelled', pending ? 'Request withdrawn.' : 'Appointment cancelled.');
        }}
      >
        <label>
          {pending ? 'Reason for withdrawal' : 'Reason for cancellation'}
          <textarea className="input" name="reason" required minLength={3} maxLength={500} />
        </label>
      </Submit>
    </Panel>
  );
}
export function Booking({ slots: published, user, finish }) {
  const now = useScheduleTime();
  const [checkedAt, setCheckedAt] = useState(0);
  const available = published.filter((s) => availableToStudents(s, Math.max(now, checkedAt)));
  const multipleFormats = new Set(available.map((s) => s.meeting_format)).size > 1;
  const [review, setReview] = useState(null);
  const [topic, setTopic] = useState('');
  const [format, setFormat] = useState('');
  const slots = available.filter((s) => !multipleFormats || !format || s.meeting_format === format);
  const [date, setDate] = useState('');
  const [id, setId] = useState();
  const day = slots.filter((s) => s.date === (date || slots[0]?.date));
  const slot = day.find((s) => s.id === id);
  if (review && slot?.id === review.id)
    return (
      <>
        <Heading title="Review booking" />
        <Panel title={user.assigned_advisor?.name}>
          <Submit
            label="Submit booking request"
            back="appointments"
            action={async () => {
              if (!availableToStudents(review)) {
                setCheckedAt(Date.now());
                return;
              }
              const a = await bookAppointment({ slot: review.id, purpose: topic.trim() });
              finish('appointment?id=' + a.id, 'Request sent. Awaiting lecturer approval.');
            }}
          >
            <div>
              <h3>{formatWeekdayDate(review.date)}</h3>
              <Timing slot={review} />
            </div>
            <div>
              <h4>Discussion topic</h4>
              <p>{topic}</p>
            </div>
            <div className="note">
              Your lecturer must approve this request. You can track it in Appointments → Pending.
            </div>
            <button type="button" className="action" onClick={() => setReview(null)}>
              Edit date, time or topic
            </button>
          </Submit>
        </Panel>
      </>
    );
  return (
    <>
      <Heading
        title="Book a consultation"
        subtitle={
          user.assigned_advisor && 'Choose a date and time with ' + user.assigned_advisor.name + '.'
        }
      />
      {review && <p role="alert">This time is no longer available. Please choose another time.</p>}
      {multipleFormats && (
        <div className="tabs flex">
          {[
            ['', 'All formats'],
            ['online', 'Online'],
            ['in_person', 'In person'],
          ].map(([value, label]) => (
            <button
              type="button"
              key={value}
              aria-pressed={format === value}
              className={'btn ' + (format === value ? '' : 'pale')}
              onClick={() => {
                setFormat(value);
                setDate('');
                setId(null);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {!slots.length ? (
        <Panel title="No available times">
          <p>{bookingNotice}</p>
          {!user.assigned_advisor && <Link to="advisor">Check advisor details</Link>}
        </Panel>
      ) : (
        <div className="grid equal">
          <div className="mm-scheduling">
            <Calendar
              selectedDate={day[0]?.date || date}
              availableDates={slots.map((s) => s.date)}
              onDateSelect={(value) => {
                setDate(value);
                setId(null);
              }}
            />
            <div className="note">{bookingNotice}</div>
          </div>
          <Panel title={formatWeekdayDate(day[0]?.date || date)}>
            <div className="flex booking-times" role="group" aria-label="Available times in Malaysia">
              {day.map((s) => (
                <button
                  type="button"
                  key={s.id}
                  aria-pressed={s.id === id}
                  className={'btn ' + (id === s.id ? '' : 'pale')}
                  onClick={() => {
                    setReview(null);
                    setId(s.id);
                  }}
                >
                  {formatTime(s.start_time)} – {formatTime(s.end_time)}
                </button>
              ))}
            </div>
            {slot ? (
              <Submit back="appointments" label="Review booking" action={() => setReview(slot)}>
                <div className="note">
                  <Timing slot={slot} />
                </div>
                <label>
                  Discussion topic
                  <textarea
                    name="purpose"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    required
                    minLength={10}
                    maxLength={250}
                    className="input"
                    placeholder="What would you like to discuss?"
                  />
                </label>
              </Submit>
            ) : (
              <p>{day.length ? 'Select a time to continue.' : 'Choose another available date.'}</p>
            )}
          </Panel>
        </div>
      )}
      {user.assigned_advisor && (
        <div className="bottom flex">
          <strong>Can't find a suitable time?</strong>
          <a className={slots.length ? 'action' : 'btn'} href="#request">Suggest another time</a>
        </div>
      )}
    </>
  );
}
export function Availability(props) {
  const { slots, page, params, finish, today } = props;
  const current = slots.find((s) => s.id === Number(params.id));
  const [format, setFormat] = useState(current?.meeting_format || 'in_person');
  const remove = page === 'remove';
  const [date, setDate] = useState(current?.date || params.date || workday(today));
  if (page === 'availability')
    return (
      <>
        <Heading
          title="Availability"
          subtitle="Monday–Friday · 08:00–17:30 MYT"
        >
          <div className="flex">
            <a href="#hours" className="btn">
              + Add availability
            </a>
            <a href="#hours?mode=manage" className="action">
              Manage
            </a>
          </div>
        </Heading>
        <Planner {...props} initial={params.date || workday(today)} />
      </>
    );
  if (((params.id || remove) && !current) || current?.is_booked)
    return <Link to="availability">Return to available slots</Link>;
  if (remove)
    return (
      <Panel title="Remove this time slot?">
        <Submit
          label="Remove slot"
          back="availability"
          danger
          action={async () => {
            await removeAvailability(current.id);
            finish('availability', 'Time slot removed.');
          }}
        >
          <h3>{formatWeekdayDate(date)}</h3>
          <Timing slot={current} />
        </Submit>
      </Panel>
    );
  return (
    <>
      <Heading
        title={current ? 'Edit time slot' : 'Add availability'}
        subtitle="Monday–Friday · 08:00–17:30 MYT · Up to 90 days ahead"
      >
        <Link to="availability">Back to availability</Link>
      </Heading>
      {!current && <AvailabilityModes single />}
      <div className="grid equal">
        <div className="mm-scheduling">
          <Calendar
            allowAllDates
            availableDates={slots.map((s) => s.date)}
            selectedDate={date}
            onDateSelect={setDate}
          />
        </div>
        <Panel title={formatWeekdayDate(date)} tone="single-slot">
          <Submit
            label="Save time slot"
            action={async (fields) => {
              const values = { ...fields, date };
              if (current) await updateAvailability(current.id, values);
              else await createAvailability(values);
              finish('availability?date=' + date, 'Time slot saved.');
            }}
          >
            <div className="slot-times">
              <TimeFields slot={current} startAt={params.start} />
            </div>
            <label>
              Meeting format
              <select
                className="input"
                name="meeting_format"
                value={format}
                onChange={(e) => setFormat(e.target.value)}
              >
                <option value="in_person">In person</option>
                <option value="online">Online</option>
              </select>
            </label>
            <Venue
              key={format}
              format={format}
              initial={current?.meeting_format === format ? current.venue : ''}
            />
          </Submit>
        </Panel>
      </div>
    </>
  );
}
