
import { useEffect, useState } from 'react';

import ManageAvailability from './ManageAvailability';
import ManageAppointments from './ManageAppointments';

import {
  demoLecturer,
  lecturerSlots,
  lecturerAppointments,
} from './lecturerDemoData';

function getCurrentPage() {
  return window.location.hash === '#lecturer-appointments'
    ? 'appointments'
    : 'availability';
}

export default function LecturerScheduling() {
  const [page, setPage] = useState(getCurrentPage);

  const [slots, setSlots] = useState(lecturerSlots);

  const [appointments, setAppointments] =
    useState(lecturerAppointments);

  const [selectedBookingId, setSelectedBookingId] =
    useState(null);

  const [message, setMessage] = useState('');

  const navigation = [
    {
      label: 'Availability',
      href: '#availability',
    },
    {
      label: 'Appointments',
      href: '#lecturer-appointments',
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

  function isBooked(slotId) {
    return appointments.some(
      (appointment) =>
        Number(appointment.slot) === Number(slotId) &&
        appointment.status !== 'cancelled'
    );
  }

  async function handleSaveAvailability(data) {
    if (data.end_time <= data.start_time) {
      throw new Error(
        'End time must be after start time.'
      );
    }

    const start = new Date(
      `${data.date}T${data.start_time}+08:00`
    );

    if (start <= new Date()) {
      throw new Error(
        'Availability must be in the future.'
      );
    }

    if (data.id) {
      const existingSlot = slots.find(
        (slot) =>
          slot.id === data.id && slot.is_active
      );

      if (!existingSlot) {
        throw new Error('Time slot not found.');
      }

      const hasHistory = appointments.some(
        (appointment) =>
          Number(appointment.slot) === Number(data.id)
      );

      if (hasHistory) {
        throw new Error(
          'A slot with appointment history cannot be modified.'
        );
      }
    }

    const overlappingSlot = slots.some(
      (slot) =>
        slot.is_active &&
        slot.id !== data.id &&
        slot.date === data.date &&
        slot.start_time < data.end_time &&
        slot.end_time > data.start_time
    );

    if (overlappingSlot) {
      throw new Error(
        'This time overlaps with an existing availability slot.'
      );
    }

    if (data.id) {
      setSlots((previous) =>
        previous.map((slot) =>
          slot.id === data.id
            ? { ...slot, ...data }
            : slot
        )
      );

      return;
    }

    const newSlot = {
      ...data,

      id: Math.max(
        0,
        ...slots.map((slot) => slot.id),
        ...appointments.map(
          (appointment) => Number(appointment.slot)
        )
      ) + 1,

      lecturer: demoLecturer.id,
      is_active: true,
      created_at: new Date().toISOString(),
    };

    setSlots((previous) => [
      ...previous,
      newSlot,
    ]);
  }

  async function handleRemoveAvailability(slotId) {
    if (isBooked(slotId)) {
      throw new Error(
        'A booked availability slot cannot be removed.'
      );
    }

    setSlots((previous) =>
      previous.map((slot) =>
        slot.id === slotId
          ? { ...slot, is_active: false }
          : slot
      )
    );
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
              cancelled_by: demoLecturer.id,
              cancelled_at: new Date().toISOString(),
            }
          : item
      )
    );

    setMessage(
      'Appointment cancelled successfully (demo).'
    );
  }

  function handleViewBooking(appointmentId) {
    setSelectedBookingId(appointmentId);

    window.location.hash = '#lecturer-appointments';
    setPage('appointments');
  }

  if (page === 'appointments') {
    return (
      <ManageAppointments
        lecturer={demoLecturer}
        appointments={appointments}
        navigation={navigation}
        onCancel={handleCancel}
        initialAppointmentId={selectedBookingId}
        message={message}
      />
    );
  }

  return (
    <ManageAvailability
      lecturer={demoLecturer}
      slots={slots}
      appointments={appointments}
      navigation={navigation}
      onSave={handleSaveAvailability}
      onRemove={handleRemoveAvailability}
      onViewBooking={handleViewBooking}
    />
  );
}
