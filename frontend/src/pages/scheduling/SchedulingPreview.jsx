import { useState } from 'react';

import SchedulingLayout from '../../components/scheduling/SchedulingLayout';
import Calendar from '../../components/scheduling/Calendar';
import TimeSlot from '../../components/scheduling/TimeSlot';
import AdvisorCard from '../../components/scheduling/AdvisorCard';
import StatusBadge from '../../components/scheduling/StatusBadge';

const sampleSlots = [
  {
    id: 1,
    date: '2026-12-12',
    start_time: '10:00:00',
    end_time: '10:30:00',
  },
  {
    id: 2,
    date: '2026-12-12',
    start_time: '14:00:00',
    end_time: '14:30:00',
  },
  {
    id: 3,
    date: '2026-12-15',
    start_time: '09:00:00',
    end_time: '09:30:00',
  },
];

export default function SchedulingPreview() {
  const [selectedDate, setSelectedDate] =
    useState('2026-12-12');

  const [selectedSlot, setSelectedSlot] =
    useState('');

  const availableDates = [
    ...new Set(
      sampleSlots.map((slot) => slot.date)
    ),
  ];

  const filteredSlots = sampleSlots.filter(
    (slot) => slot.date === selectedDate
  );

  return (
    <SchedulingLayout
      role="student"
      userName="Ahmad Razak"
      activePage="Appointments"
      title="Book an appointment"
      description="Choose a date and an available time with your academic advisor."
      navigation={[
        { label: 'Overview', href: '#overview' },
        { label: 'Appointments', href: '#appointments' },
        { label: 'History', href: '#history' },
        { label: 'Notifications', href: '#notifications' },
      ]}
    >
      <div className="mm-two-column">
        <section className="mm-card mm-stack">
          <h2>Appointment details</h2>

          <div className="mm-field">
            <label htmlFor="preferred-date">
              Preferred date
            </label>

            <input
              id="preferred-date"
              type="date"
              className="mm-input"
              value={selectedDate}
              onChange={(event) => {
                setSelectedDate(event.target.value);
                setSelectedSlot('');
              }}
            />
          </div>

          <TimeSlot
            slots={filteredSlots}
            selectedSlot={selectedSlot}
            onSlotSelect={setSelectedSlot}
          />

          <div className="mm-field">
            <label htmlFor="meeting-format">
              Meeting format
            </label>

            <select
              id="meeting-format"
              className="mm-input"
            >
              <option>Online consultation</option>
              <option>In-person consultation</option>
            </select>
          </div>

          <div className="mm-field">
            <label htmlFor="topic">Topic</label>

            <input
              id="topic"
              className="mm-input"
              placeholder="Academic planning"
            />
          </div>

          <div>
            <button
              type="button"
              className="mm-button"
              disabled
            >
              Confirm booking
            </button>
          </div>

          <p className="mm-muted">
            Design preview only. Booking is not connected.
          </p>
        </section>

        <aside className="mm-stack">
          <AdvisorCard
            advisor={{
              name: 'Dr. Nadia',
              school: 'School of Computer Sciences',
            }}
          />

          <Calendar
            availableDates={availableDates}
            selectedDate={selectedDate}
            onDateSelect={(date) => {
              setSelectedDate(date);
              setSelectedSlot('');
            }}
          />
        </aside>
      </div>

      <section
        className="mm-card mm-stack"
        style={{ marginTop: '24px' }}
      >
        <h2>Appointment status preview</h2>

        <div className="mm-actions">
          <StatusBadge status="scheduled" />
          <StatusBadge status="incomplete" />
          <StatusBadge status="completed" />
          <StatusBadge status="cancelled" />
        </div>
      </section>
    </SchedulingLayout>
  );
}