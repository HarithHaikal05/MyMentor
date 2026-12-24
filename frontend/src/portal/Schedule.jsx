import { useState } from 'react';
import { Venue } from './Workflow';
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
        <a href={'#' + back}>Go back</a>
      </div>
    </form>
  );
}
export function Cancel({ session, finish }) {
  return (
    <Panel title="Cancel appointment">
      <Event session={session} />
      <Submit
        label="Confirm cancellation"
        danger
        back={'appointment?id=' + session.id}
        action={async ({ reason }) => {
          await cancelAppointment(session.id, reason.trim());
          finish('appointments?show=cancelled', 'Appointment cancelled.');
        }}
      >
        <label>
          Reason for cancellation
          <textarea className="input" name="reason" required minLength={3} maxLength={500} />
        </label>
      </Submit>
    </Panel>
  );
}
export function Booking({ slots: available, user, finish }) {
  const [format, setFormat] = useState('');
  const slots = available.filter((s) => !format || s.meeting_format === format);
  const [date, setDate] = useState('');
  const [id, setId] = useState();
  const day = slots.filter((s) => s.date === (date || slots[0]?.date));
  const slot = id == null ? day[0] : day.find((s) => s.id === id);
  return (
    <>
      <Heading
        title="Book a consultation"
        subtitle={
          user.assigned_advisor && 'Choose a date and time with ' + user.assigned_advisor.name + '.'
        }
      >
        <Link to="request">Request appointment</Link>
      </Heading>
      {available.length > 0 && (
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
          <Link to="advisor">Check advisor details</Link>
        </Panel>
      ) : (
        <div className="grid equal">
          <div className="mm-scheduling">
            <Calendar
              selectedDate={slot?.date || date}
              availableDates={slots.map((s) => s.date)}
              onDateSelect={(value) => {
                setDate(value);
                setId(null);
              }}
            />
            <div className="note">Choose a highlighted date to see available times.</div>
          </div>
          <Panel title={formatWeekdayDate(slot?.date || date)}>
            {slot ? (
              <Submit
                back="appointments"
                label="Confirm booking"
                action={async ({ purpose }) => {
                  const a = await bookAppointment({ slot: slot.id, purpose: purpose.trim() });
                  finish('appointment?id=' + a.id, 'Your consultation is booked.');
                }}
              >
                <div className="flex">
                  {day.map((s) => (
                    <button
                      type="button"
                      key={s.id}
                      aria-pressed={s.id === slot.id}
                      className={'btn ' + (slot.id === s.id ? '' : 'pale')}
                      onClick={() => setId(s.id)}
                    >
                      {formatTime(s.start_time)}
                    </button>
                  ))}
                </div>
                <label>
                  Discussion topic
                  <textarea
                    name="purpose"
                    required
                    minLength={10}
                    maxLength={250}
                    className="input"
                    placeholder="What would you like to discuss?"
                  />
                </label>
                <div className="note">
                  <Timing slot={slot} />
                </div>
              </Submit>
            ) : (
              <p>That time is no longer available. Choose another date.</p>
            )}
          </Panel>
        </div>
      )}
    </>
  );
}
export function Availability({ slots, page, params, finish, today, blocked }) {
  const current = slots.find((s) => s.id === Number(params.id));
  const [format, setFormat] = useState(current?.meeting_format || 'in_person');
  const remove = page === 'remove';
  const [date, setDate] = useState(current?.date || today);
  if (page === 'availability')
    return (
      <>
        <Heading
          title="Consultation hours"
          subtitle="Upcoming consultation times in Malaysia time."
        >
          <div className="flex">
            <Link to="hours">Weekly hours & blocked dates</Link>
            <a href="#slot" className="btn">
              + Add a time slot
            </a>
          </div>
        </Heading>
        <Panel>
          {!slots.length && <p>No upcoming time slots.</p>}
          {slots.map((s) => (
            <div className="item" key={s.id}>
              <div className="grow">
                <h3>{formatWeekdayDate(s.date)}</h3>
                <Timing slot={s} />
              </div>
              {blocked.includes(s.date) ? (
                <span className="pill amber">Blocked</span>
              ) : s.is_booked ? (
                <span className="pill">Booked</span>
              ) : (
                <>
                  <Link to={'slot?id=' + s.id}>Edit</Link>
                  <a href={'#remove?id=' + s.id}>Remove</a>
                </>
              )}
            </div>
          ))}
        </Panel>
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
      <Heading title={current ? 'Edit time slot' : 'Add a time slot'}>
        <Link to="availability">Availability</Link>
      </Heading>
      <div className="grid equal">
        <div className="mm-scheduling">
          <Calendar
            allowAllDates
            availableDates={slots.map((s) => s.date)}
            selectedDate={date}
            onDateSelect={setDate}
          />
        </div>
        <Panel title={formatWeekdayDate(date)}>
          <Submit
            back="availability"
            label="Save time slot"
            action={async (fields) => {
              const values = { ...fields, date };
              if (current) await updateAvailability(current.id, values);
              else await createAvailability(values);
              finish('availability', 'Time slot saved.');
            }}
          >
            <div className="flex">
              {['start', 'end'].map((k) => (
                <label key={k} className="grow">
                  {k === 'start' ? 'Start' : 'End'} time
                  <input
                    className="input"
                    name={k + '_time'}
                    type="time"
                    required
                    defaultValue={current?.[k + '_time']?.slice(0, 5)}
                  />
                </label>
              ))}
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
