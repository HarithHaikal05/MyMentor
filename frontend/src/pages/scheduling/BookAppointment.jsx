
import { useState } from 'react';

import SchedulingLayout from '../../components/scheduling/SchedulingLayout';
import Calendar from '../../components/scheduling/Calendar';
import TimeSlot from '../../components/scheduling/TimeSlot';
import AdvisorCard from '../../components/scheduling/AdvisorCard';

export default function BookAppointment({
  student,
  advisor,
  slots = [],
  appointments = [],
  navigation,
  onBook,
}) {

  // =====================================
  // FILTER AVAILABLE SLOTS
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


  // =====================================
  // AVAILABLE DATES
  // =====================================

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
    useState('online');

  const [purpose, setPurpose] = useState('');

  const [error, setError] = useState('');

  const [submitting, setSubmitting] =
    useState(false);


  // =====================================
  // FILTER BY DATE AND MEETING FORMAT
  // =====================================

  const filteredSlots = availableSlots.filter(
    (slot) =>
      slot.date === selectedDate &&
      slot.meeting_format === meetingFormat
  );


  // =====================================
  // HANDLE DATE CHANGE
  // =====================================

  function handleDateChange(date) {
    setSelectedDate(date);
    setSelectedSlot('');
    setError('');
  }


  // =====================================
  // HANDLE MEETING FORMAT CHANGE
  // =====================================

  function handleMeetingFormatChange(format) {
    setMeetingFormat(format);
    setSelectedSlot('');
    setError('');
  }


  // =====================================
  // HANDLE TIME SLOT SELECTION
  // =====================================

  function handleSlotSelect(slotId) {
    setSelectedSlot(String(slotId ?? ''));
    setError('');
  }


  // =====================================
  // SUBMIT APPOINTMENT BOOKING
  // =====================================

  async function handleSubmit(event) {

    event.preventDefault();

    if (submitting) return;

    setError('');

    if (!availableDates.includes(selectedDate)) {
      setError('Please select an available date.');
      return;
    }

    const slot = filteredSlots.find(
      (item) =>
        String(item.id) === String(selectedSlot)
    );

    if (!slot) {
      setError('Please select an available time.');
      return;
    }

    if (!purpose.trim()) {
      setError('Please enter a consultation topic.');
      return;
    }

    setSubmitting(true);

    try {

      await onBook({
        slot: Number(slot.id),
        purpose: purpose.trim(),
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
        >

          <h2>Appointment details</h2>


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
              onChange={(event) =>
                handleDateChange(event.target.value)
              }
              required
              disabled={submitting}
            />

          </div>


          {/* AVAILABLE TIME */}

          <TimeSlot
            slots={filteredSlots}
            selectedSlot={selectedSlot}
            onSlotSelect={handleSlotSelect}
            disabled={submitting}
          />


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
              disabled={submitting}
              required
            >

              <option value="online">
                Online consultation
              </option>

              <option value="in_person">
                In-person consultation
              </option>

            </select>

          </div>


          {/* AVAILABILITY MESSAGE */}

          {availableSlots.length === 0 ? (

            <p role="status">
              Your academic advisor has no available
              consultation slots at the moment.
            </p>

          ) : filteredSlots.length === 0 ? (

            <p role="status">
              No available time slots for the selected
              date and meeting format. Please select
              another date or meeting format.
            </p>

          ) : null}


          {/* CONSULTATION TOPIC */}

          <div className="mm-field">

            <label htmlFor="topic">
              Topic
            </label>

            <input
              id="topic"
              type="text"
              className="mm-input"
              placeholder="Academic planning"
              value={purpose}
              onChange={(event) =>
                setPurpose(event.target.value)
              }
              maxLength={250}
              disabled={submitting}
              required
            />

          </div>


          {/* ERROR MESSAGE */}

          {error && (

            <p
              className="mm-error"
              role="alert"
            >
              {error}
            </p>

          )}


          {/* FORM ACTIONS */}

          <div className="mm-actions">

            <button
              type="submit"
              className="mm-button"
              disabled={
                submitting ||
                filteredSlots.length === 0 ||
                !selectedSlot
              }
            >

              {submitting
                ? 'Booking...'
                : 'Confirm booking'}

            </button>

            <a
              href="#appointments"
              className="mm-text-button"
            >
              Back to appointments
            </a>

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

        </aside>

      </div>

    </SchedulingLayout>
  );
}
