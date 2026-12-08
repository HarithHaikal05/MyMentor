import LoadingIndicator from '../../components/scheduling/LoadingIndicator';

import {
  useCallback,
  useEffect,
  useState,
} from 'react';

import ManageAvailability from './ManageAvailability';
import ManageAppointments from './ManageAppointments';

import {
  getAvailabilitySlots,
  getAppointments,
  createAvailability,
  updateAvailability,
  removeAvailability,
  cancelAppointment,
} from '../../services/schedulingApi';


function getCurrentPage() {
  return window.location.hash ===
    '#lecturer-appointments'
    ? 'appointments'
    : 'availability';
}


export default function LecturerScheduling({
  user,
}) {

  const [page, setPage] = useState(getCurrentPage);

  const [slots, setSlots] = useState([]);

  const [appointments, setAppointments] =
    useState([]);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState('');

  const [message, setMessage] = useState('');

  const [
    selectedBookingId,
    setSelectedBookingId,
  ] = useState(null);


  // =====================================
  // NAVIGATION
  // =====================================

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


  // =====================================
  // LOAD DATABASE RECORDS
  // =====================================

  const loadData = useCallback(async () => {

    const [
      slotRecords,
      appointmentRecords,
    ] = await Promise.all([
      getAvailabilitySlots(),
      getAppointments(),
    ]);

    setSlots(slotRecords);

    setAppointments(appointmentRecords);

  }, []);


  const initialize = useCallback(async () => {

    setLoading(true);
    setError('');

    try {

      await loadData();

    } catch (err) {

      setError(
        err.message ||
        'Unable to retrieve scheduling records.'
      );

    } finally {

      setLoading(false);

    }

  }, [loadData]);


  useEffect(() => {

    initialize();

  }, [initialize]);


  // =====================================
  // REFRESH AFTER SUCCESSFUL WRITE
  // =====================================

  async function refreshAfterWrite() {

    setError('');

    try {

      await loadData();

    } catch (err) {

      setError(
        'The change was saved, but records could not ' +
        'be refreshed. Please reload the page.'
      );

    }

  }


  // =====================================
  // CREATE / UPDATE AVAILABILITY
  // =====================================

  async function handleSaveAvailability(data) {

    setMessage('');
    setError('');

    if (data.id) {

      await updateAvailability(
        data.id,
        data
      );

      setMessage(
        'Time slot updated successfully.'
      );

    } else {

      await createAvailability(data);

      setMessage(
        'Time slot added successfully.'
      );

    }

    await refreshAfterWrite();

  }


  // =====================================
  // REMOVE AVAILABILITY
  // =====================================

  async function handleRemoveAvailability(slotId) {

    setMessage('');
    setError('');

    await removeAvailability(slotId);

    setMessage(
      'Time slot removed successfully.'
    );

    await refreshAfterWrite();

  }


  // =====================================
  // CANCEL APPOINTMENT
  // =====================================

  async function handleCancel(
    appointmentId,
    reason
  ) {

    setMessage('');
    setError('');

    await cancelAppointment(
      appointmentId,
      reason
    );

    setMessage(
      'Appointment cancelled successfully.'
    );

    await refreshAfterWrite();

  }


  // =====================================
  // VIEW BOOKING
  // =====================================

  function handleViewBooking(appointmentId) {

    setSelectedBookingId(appointmentId);

    window.location.hash =
      '#lecturer-appointments';

    setPage('appointments');

  }


  // =====================================
  // LOADING STATE
  // =====================================

  if (loading) {
    return <LoadingIndicator message="Loading your consultation schedule..." />;
  }


  // =====================================
  // ERROR STATE
  // =====================================

  if (error) {

    return (
      <div className="mm-page-state">

        <h2>Unable to load records</h2>

        <p className="mm-error" role="alert">
          {error}
        </p>

        <button
          type="button"
          className="mm-button"
          onClick={initialize}
        >
          Try again
        </button>

      </div>
    );

  }


  // =====================================
  // LECTURER APPOINTMENTS
  // =====================================

  if (page === 'appointments') {

    return (
      <ManageAppointments
        lecturer={user}
        appointments={appointments}
        navigation={navigation}
        onCancel={handleCancel}
        initialAppointmentId={
          selectedBookingId
        }
        message={message}
      />
    );

  }


  // =====================================
  // LECTURER AVAILABILITY
  // =====================================

  return (
    <ManageAvailability
      lecturer={user}
      slots={slots}
      appointments={appointments}
      navigation={navigation}
      onSave={handleSaveAvailability}
      onRemove={handleRemoveAvailability}
      onViewBooking={handleViewBooking}
    />
  );

}
