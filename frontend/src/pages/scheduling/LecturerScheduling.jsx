import LoadingIndicator from '../../components/scheduling/LoadingIndicator';
import SchedulingLayout from '../../components/scheduling/SchedulingLayout';

import {
  useCallback,
  useEffect,
  useState,
} from 'react';

import ManageAvailability from './ManageAvailability';
import ManageAppointments from './ManageAppointments';
import ConsultationHistory from '../../consultation/ConsultationHistory';
import LecturerSummaryForm from '../../consultation/LecturerSummaryForm';
import SentimentOverview from '../../sentiment/SentimentOverview';
import {
  LecturerMenteeTracking,
  NotificationsScreen,
} from '../../modules/notifications/Module4App';

import {
  getAvailabilitySlots,
  getAppointments,
  createAvailability,
  updateAvailability,
  removeAvailability,
  cancelAppointment,
} from '../../services/schedulingApi';


function getCurrentPage() {
  if (window.location.hash === '#lecturer-appointments') {
    return 'appointments';
  }
  if (window.location.hash === '#lecturer-summary') {
    return 'summary';
  }
  if (window.location.hash === '#lecturer-history') {
    return 'history';
  }
  if (window.location.hash === '#lecturer-sentiment') {
    return 'sentiment';
  }
  if (window.location.hash === '#lecturer-mentees') {
    return 'mentees';
  }
  if (window.location.hash === '#lecturer-notifications') {
    return 'notifications';
  }
  return 'availability';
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

  const [
    selectedSummaryId,
    setSelectedSummaryId,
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
    {
      label: 'Consultation summary',
      href: '#lecturer-summary',
    },
    {
      label: 'Consultation history',
      href: '#lecturer-history',
    },
    {
      label: 'Sentiment analysis',
      href: '#lecturer-sentiment',
    },
    {
      label: 'Mentees',
      href: '#lecturer-mentees',
    },
    {
      label: 'Notifications',
      href: '#lecturer-notifications',
    },
  ];


  useEffect(() => {

    function handleHashChange() {
      const nextPage = getCurrentPage();
      setPage(nextPage);
      if (nextPage !== 'appointments') {
        setSelectedBookingId(null);
      }
      if (nextPage !== 'summary') {
        setSelectedSummaryId(null);
      }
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

    // eslint-disable-next-line react-hooks/set-state-in-effect
    initialize();

  }, [initialize]);


  // =====================================
  // REFRESH AFTER SUCCESSFUL WRITE
  // =====================================

  async function refreshAfterWrite() {

    setError('');

    try {

      await loadData();

    } catch {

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
  // MODULE 2 — CONSULTATION SUMMARY
  // =====================================

  if (page === 'summary') {

    return (
      <SchedulingLayout
        role="lecturer"
        userName={user.name}
        activePage="Consultation summary"
        title="Submit consultation summary"
        description="Record the discussion, agreed action items, and follow-up questions for your mentee."
        navigation={navigation}
      >
        <LecturerSummaryForm
          appointments={appointments}
          initialAppointmentId={selectedSummaryId}
          onSubmitted={async () => {
            setSelectedSummaryId(null);
            setMessage('Consultation summary submitted successfully.');
            await refreshAfterWrite();
            window.location.hash = '#lecturer-appointments';
            setPage('appointments');
          }}
          onCancel={() => {
            setSelectedSummaryId(null);
            window.location.hash = '#lecturer-appointments';
            setPage('appointments');
          }}
        />
      </SchedulingLayout>
    );

  }


  // =====================================
  // MODULE 2 — CONSULTATION HISTORY
  // =====================================

  if (page === 'history') {

    return (
      <SchedulingLayout
        role="lecturer"
        userName={user.name}
        activePage="Consultation history"
        title="Consultation history"
        description="Review past consultation summaries, student reflections, and feedback."
        navigation={navigation}
      >
        <ConsultationHistory
          appointments={appointments}
          role="lecturer"
          onSelectRecord={(id) => {
            setSelectedSummaryId(id);
            window.location.hash = '#lecturer-summary';
            setPage('summary');
          }}
        />
      </SchedulingLayout>
    );

  }


  // =====================================
  // MODULE 3 — SENTIMENT WORD ANALYSIS
  // =====================================

  if (page === 'sentiment') {

    return (
      <SchedulingLayout
        role="lecturer"
        userName={user.name}
        activePage="Sentiment analysis"
        title="Sentiment analysis"
        description="Analyze student post-consultation feedback with VADER NLP and monitor at-risk students."
        navigation={navigation}
      >
        <SentimentOverview />
      </SchedulingLayout>
    );

  }


  // =====================================
  // MODULE 4 — LECTURER MENTEE TRACKING
  // =====================================

  if (page === 'mentees') {

    return (
      <SchedulingLayout
        role="lecturer"
        userName={user.name}
        activePage="Mentees"
        title="Mentee tracking"
        description="Track the semester's consultation requirement for each assigned student."
        navigation={navigation}
      >
        <div className="m4-embedded">
          <LecturerMenteeTracking />
        </div>
      </SchedulingLayout>
    );

  }


  // =====================================
  // MODULE 4 — LECTURER NOTIFICATIONS
  // =====================================

  if (page === 'notifications') {

    return (
      <SchedulingLayout
        role="lecturer"
        userName={user.name}
        activePage="Notifications"
        title="Notifications"
        description="See your consultation reminders and mentee follow-up alerts."
        navigation={navigation}
      >
        <div className="m4-embedded">
          <NotificationsScreen
            role="LECTURER"
            portalLabel="Lecturer portal"
            subtitle="See your consultation reminders and mentee follow-up alerts."
            onReviewAlert={() => {
              window.location.hash = '#lecturer-mentees';
              setPage('mentees');
            }}
          />
        </div>
      </SchedulingLayout>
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
        onOpenSummary={(apt) => {
          setSelectedSummaryId(apt.id);
          window.location.hash = '#lecturer-summary';
          setPage('summary');
        }}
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