
import { useEffect, useState } from 'react';

import BookAppointment from './BookAppointment';
import MyAppointments from './MyAppointments';

import {
  demoStudent,
  demoAdvisor,
  demoSlots,
  demoAppointments,
} from './demoData';

function getCurrentPage() {
  return window.location.hash === '#book'
    ? 'book'
    : 'appointments';
}

export default function StudentScheduling() {
  const [page, setPage] = useState(getCurrentPage);

  const [appointments, setAppointments] =
    useState(demoAppointments);

  const [message, setMessage] = useState('');

  const navigation = [
    {
      label: 'Appointments',
      href: '#appointments',
    },
  ];

  useEffect(() => {
    function handleHashChange() {
      setPage(getCurrentPage());
    }

    window.addEventListener(
      'hashchange',
      handleHashChange
    );

    return () => {
      window.removeEventListener(
        'hashchange',
        handleHashChange
      );
    };
  }, []);

  async function handleBook(data) {
    const slot = demoSlots.find(
      (item) => item.id === Number(data.slot)
    );

    if (!slot || !slot.is_active) {
      throw new Error('Invalid availability slot.');
    }

    const start = new Date(
      `${slot.date}T${slot.start_time}+08:00`
    );

    if (start <= new Date()) {
      throw new Error(
        'This time slot is no longer available.'
      );
    }

    const alreadyBooked = appointments.some(
      (appointment) =>
        Number(appointment.slot) === slot.id &&
        appointment.status !== 'cancelled'
    );

    if (alreadyBooked) {
      throw new Error(
        'This time slot has already been booked.'
      );
    }

    const newAppointment = {
      id: Math.max(
        0,
        ...appointments.map((item) => item.id)
      ) + 1,

      student_name: demoStudent.name,
      lecturer_name: demoAdvisor.name,

      purpose: data.purpose,
      meeting_format: data.meeting_format,

      status: 'scheduled',
      cancellation_reason: '',

      slot: slot.id,
      slot_details: slot,

      created_at: new Date().toISOString(),
    };

    setAppointments((previous) => [
      newAppointment,
      ...previous,
    ]);

    setMessage('Appointment booked successfully (demo).');

    window.location.hash = '#appointments';
    setPage('appointments');
  }

  async function handleCancel(appointmentId, reason) {
    if (!reason.trim()) {
      throw new Error(
        'A cancellation reason is required.'
      );
    }

    const appointment = appointments.find(
      (item) => item.id === appointmentId
    );

    if (!appointment) {
      throw new Error('Appointment not found.');
    }

    if (appointment.status !== 'scheduled') {
      throw new Error(
        'Only scheduled appointments can be cancelled.'
      );
    }

    const slot = appointment.slot_details;

    const start = new Date(
      `${slot.date}T${slot.start_time}+08:00`
    );

    if (start <= new Date()) {
      throw new Error(
        'This appointment has already started.'
      );
    }

    setAppointments((previous) =>
      previous.map((item) =>
        item.id === appointmentId
          ? {
              ...item,
              status: 'cancelled',
              cancellation_reason: reason.trim(),
              cancelled_by: demoStudent.id,
              cancelled_at: new Date().toISOString(),
            }
          : item
      )
    );

    setMessage(
      'Appointment cancelled successfully (demo).'
    );
  }

  if (page === 'book') {
    return (
      <BookAppointment
        student={demoStudent}
        advisor={demoAdvisor}
        slots={demoSlots}
        appointments={appointments}
        navigation={navigation}
        onBook={handleBook}
      />
    );
  }

  return (
    <MyAppointments
      student={demoStudent}
      appointments={appointments}
      navigation={navigation}
      onCancel={handleCancel}
      message={message}
    />
  );
}
