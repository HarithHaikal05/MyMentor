import FeedbackMessage from '../../components/scheduling/FeedbackMessage';

import { useState } from 'react';

import SchedulingLayout from '../../components/scheduling/SchedulingLayout';
import Calendar from '../../components/scheduling/Calendar';
import TimeSlot from '../../components/scheduling/TimeSlot';
import { formatTime } from '../../lib/format';
import AdvisorCard from '../../components/scheduling/AdvisorCard';

function formatDate(date) {
  if (!date) return 'Not selected';

  return new Date(`${date}T00:00:00`)
    .toLocaleDateString('en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
}

export default function BookAppointment({
  student,
  advisor,
  slots = [],
  appointments = [],
  navigation,
  onBook,
}) {
  // =====================================
  // AVAILABLE SLOTS
  // =====================================

  const availableSlots = slots.filter((slot) => {
    const start = new Date(
      `${slot.date}T${slot.start_time}+08:00`
    );

    const isBooked = appointments.some(
      (appointment) =>
        Number(appointment.slot) === Number(slot.id) &&
        appointment.status !== 'cancelled'
    );

    return (
      slot.is_active &&
      !slot.is_booked &&
      !isBooked &&
      start > new Date()
    );
  });

  const availableDates = [
    ...new Set(
      availableSlots.map((slot) => slot.date)
    ),
  ].sort();

  // =====================================
  // FORM STATE
  // =====================================

  const [selectedDate, setSelectedDate] = useState(
    availableDates[0] || ''
  );

  const [selectedSlot, setSelectedSlot] =
    useState('');

  const [meetingFormat, setMeetingFormat] =
    useState(
      availableSlots.find(
        (slot) => slot.date === availableDates[0]
      )?.meeting_format || 'online'
    );

  const [purpose, setPurpose] = useState('');
  const [error, setError] = useState('');
  const [topicError, setTopicError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // =====================================
  // FILTER BY DATE AND FORMAT
  // =====================================

  const filteredSlots = availableSlots
    .filter(
      (slot) =>
        slot.date === selectedDate &&
        slot.meeting_format === meetingFormat
    )
    .sort((a, b) =>
      a.start_time.localeCompare(b.start_time)
    );

  const chosenSlot = filteredSlots.find(
    (slot) =>
      String(slot.id) === String(selectedSlot)
  );

  const availableFormats = new Set(
    availableSlots
      .filter((slot) => slot.date === selectedDate)
      .map((slot) => slot.meeting_format)
  );

  // =====================================
  // FORM HANDLERS
  // =====================================

  function handleDateChange(date) {
    setSelectedDate(date);
    setSelectedSlot('');
    setError('');

    const dateSlots = availableSlots.filter(
      (slot) => slot.date === date
    );

    const currentFormatAvailable = dateSlots.some(
      (slot) =>
        slot.meeting_format === meetingFormat
    );

    if (
      !currentFormatAvailable &&
      dateSlots.length > 0
    ) {
      setMeetingFormat(dateSlots[0].meeting_format);
    }
  }

  function handleMeetingFormatChange(format) {
    setMeetingFormat(format);
    setSelectedSlot('');
    setError('');
  }

  function handleSlotSelect(slotId) {
    setSelectedSlot(String(slotId ?? ''));
    setError('');
  }

  // =====================================
  // BOOK APPOINTMENT
  // =====================================

  async function handleSubmit(event) {
    event.preventDefault();

    if (submitting) return;

    setError('');

    if (!availableDates.includes(selectedDate)) {
      setError('Please select an available date.');
      return;
    }

    if (!chosenSlot) {
      setError('Please select an available time.');
      return;
    }

    const trimmedPurpose = purpose.trim();

    if (!trimmedPurpose) {
      setTopicError(
        'Add a short topic so your advisor knows what to prepare.'
      );
      document.getElementById('topic')?.focus();
      return;
    }

    if (trimmedPurpose.length < 10) {
      setTopicError(
        'Please add a little more detail (at least 10 characters).'
      );
      document.getElementById('topic')?.focus();
      return;
    }

    if (trimmedPurpose.length > 250) {
      setTopicError(
        'The consultation topic must not exceed 250 characters.'
      );
      document.getElementById('topic')?.focus();
      return;
    }

    setTopicError('');
    setSubmitting(true);

    try {
      await onBook({
        slot: Number(chosenSlot.id),
        purpose: trimmedPurpose,
      });
    } catch (err) {
      setError(
        err.message || 'Unable to book appointment.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  // =====================================
  // PAGE INTERFACE
  // =====================================

  return (
    <SchedulingLayout
      role="student"
      userName={student.name}
      activePage="Appointments"
      title="Book an appointment"
      description="Choose a date and an available time with your academic advisor."
      navigation={navigation}
    >
      <div className="mm-two-column">

        <form
          className="mm-card mm-stack"
          onSubmit={handleSubmit}
          aria-busy={submitting}
        >
          <div>
            <h2>Appointment details</h2>

            <p className="mm-section-description">
              Select your preferred consultation
              schedule and provide a discussion topic.
            </p>
          </div>

          {/* PREFERRED DATE */}

          <div className="mm-field">
            <label htmlFor="preferred-date">
              Preferred date
            </label>

            <input
              id="preferred-date"
              type="date"
              className="mm-input"
              value={selectedDate}
              min={availableDates[0]}
              max={
                availableDates[
                  availableDates.length - 1
                ]
              }
              onChange={(event) =>
                handleDateChange(event.target.value)
              }
              required
              disabled={
                submitting ||
                availableDates.length === 0
              }
            />

            <p className="mm-field-hint">
              You can also select an available date
              from the calendar.
            </p>
          </div>

          {/* MEETING FORMAT */}

          <div className="mm-field">
            <label htmlFor="meeting-format">
              Meeting format
            </label>

            <select
              id="meeting-format"
              className="mm-input"
              value={meetingFormat}
              onChange={(event) =>
                handleMeetingFormatChange(
                  event.target.value
                )
              }
              disabled={
                submitting ||
                availableFormats.size === 0
              }
              required
            >
              <option
                value="online"
                disabled={
                  !availableFormats.has('online')
                }
              >
                Online consultation
              </option>

              <option
                value="in_person"
                disabled={
                  !availableFormats.has('in_person')
                }
              >
                In-person consultation
              </option>
            </select>
          </div>

          {/* AVAILABLE TIME */}

          <TimeSlot
            slots={filteredSlots}
            selectedSlot={selectedSlot}
            onSlotSelect={handleSlotSelect}
            disabled={
              submitting ||
              filteredSlots.length === 0
            }
          />

          {filteredSlots.length > 0 && (
            <p
              className="mm-field-hint"
              role="status"
            >
              {filteredSlots.length}{' '}
              {filteredSlots.length === 1
                ? 'time slot available'
                : 'time slots available'}
              . All times are in Malaysia Time (MYT).
            </p>
          )}

          {/* AVAILABILITY MESSAGE */}

          {availableSlots.length === 0 ? (
            <div
              className="mm-info-message"
              role="status"
            >
              Your academic advisor has no available
              consultation slots at the moment.
              Please check again later.
            </div>
          ) : filteredSlots.length === 0 ? (
            <div
              className="mm-info-message"
              role="status"
            >
              No available time slots for the
              selected date and meeting format.
              Please choose another available date.
            </div>
          ) : null}

          {/* CONSULTATION TOPIC */}

          <div className="mm-field">
            <label htmlFor="topic">
              Consultation topic
            </label>

            <textarea
              id="topic"
              className="mm-input mm-topic-input"
              placeholder="For example, academic planning, course registration or study progress."
              value={purpose}
              onChange={(event) => {
                setPurpose(event.target.value);
                setTopicError('');
                setError('');
              }}
              maxLength={250}
              rows={4}
              disabled={submitting}
              aria-invalid={topicError ? 'true' : undefined}
              aria-describedby={
                topicError ? 'topic-hint topic-error' : 'topic-hint'
              }
              required
            />

            <div className="mm-field-meta">
              <span
                id="topic-hint"
                className="mm-field-hint"
              >
                Briefly describe what you would
                like to discuss (10–250 characters).
              </span>

              <span className="mm-character-count">
                {purpose.length}/250
              </span>
            </div>

            {topicError && (
              <p className="mm-field-error" id="topic-error" role="alert">
                {topicError}
              </p>
            )}
          </div>

          {/* BOOKING SUMMARY */}

          {chosenSlot && (
            <section
              className="mm-booking-summary"
              aria-label="Booking summary"
            >
              <h3>Booking summary</h3>

              <dl className="mm-summary-list">
                <div>
                  <dt>Academic advisor</dt>
                  <dd>{advisor.name}</dd>
                </div>

                <div>
                  <dt>Date</dt>
                  <dd>{formatDate(selectedDate)}</dd>
                </div>

                <div>
                  <dt>Time</dt>
                  <dd>
                    {formatTime(chosenSlot.start_time)}
                    {' – '}
                    {formatTime(chosenSlot.end_time)}
                  </dd>
                </div>

                <div>
                  <dt>Meeting format</dt>
                  <dd>
                    {meetingFormat === 'online'
                      ? 'Online consultation'
                      : 'In-person consultation'}
                  </dd>
                </div>
              </dl>
            </section>
          )}

          {/* ERROR MESSAGE */}

          <FeedbackMessage type="error" title="Unable to book appointment" message={error} />

          {/* FORM ACTIONS */}

          <div className="mm-actions mm-booking-actions">
            <button
              type="submit"
              className="mm-button"
              disabled={submitting}
            >
              {submitting
                ? 'Booking...'
                : 'Confirm booking'}
            </button>

            {!submitting && (
              <a
                href="#appointments"
                className="mm-text-button"
              >
                Back to appointments
              </a>
            )}
          </div>
        </form>

        {/* BOOKING SIDEBAR */}

        <aside className="mm-stack mm-booking-sidebar">
          <AdvisorCard advisor={advisor} />

          <Calendar
            availableDates={availableDates}
            selectedDate={selectedDate}
            onDateSelect={(date) => {
              if (!submitting) {
                handleDateChange(date);
              }
            }}
          />

          <div className="mm-info-message">
            <strong>Before booking</strong>

            <p>
              Make sure you are available at the
              selected time. You can cancel your
              appointment before the consultation
              begins.
            </p>
          </div>
        </aside>

      </div>
    </SchedulingLayout>
  );
}
