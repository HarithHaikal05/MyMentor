import LoadingIndicator from '../../components/scheduling/LoadingIndicator';
import SchedulingLayout from '../../components/scheduling/SchedulingLayout';

import {
  useCallback,
  useEffect,
  useState,
} from 'react';

import BookAppointment from './BookAppointment';
import MyAppointments from './MyAppointments';
import ConsultationHistory from '../../consultation/ConsultationHistory';
import StudentReflectionForm from '../../consultation/StudentReflectionForm';
import { NotificationsScreen } from '../../modules/notifications/Module4App';

import {
  getAvailabilitySlots,
  getAppointments,
  bookAppointment,
  cancelAppointment,
} from '../../services/schedulingApi';


// =====================================
// NAVIGATION
// =====================================

function getCurrentPage() {
  if (window.location.hash === '#book') {
    return 'book';
  }
  if (window.location.hash === '#consultation-history') {
    return 'history';
  }
  if (window.location.hash === '#student-reflection') {
    return 'reflection';
  }
  if (window.location.hash === '#student-notifications') {
    return 'notifications';
  }
  return 'appointments';
}


export default function StudentScheduling({
  user,
}) {

  const [page, setPage] = useState(getCurrentPage);

  const [slots, setSlots] = useState([]);

  const [appointments, setAppointments] =
    useState([]);

  const [selectedConsultationId, setSelectedConsultationId] =
    useState(null);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState('');

  const [message, setMessage] = useState('');


  const advisor = user.assigned_advisor;


  const navigation = [
    {
      label: 'Appointments',
      href: '#appointments',
    },
    {
      label: 'Consultation history',
      href: '#consultation-history',
    },
    {
      label: 'Submit reflection',
      href: '#student-reflection',
    },
    {
      label: 'Notifications',
      href: '#student-notifications',
    },
  ];


  useEffect(() => {

    function handleHashChange() {
      const nextPage = getCurrentPage();
      setPage(nextPage);
      if (nextPage !== 'reflection') {
        setSelectedConsultationId(null);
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
  // RETRIEVE DATABASE RECORDS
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
  // REFRESH AFTER DATABASE CHANGES
  // =====================================

  async function refreshAfterWrite() {

    try {

      await loadData();

    } catch {

      setError(
        'Your changes were saved, but the records ' +
        'could not be refreshed. Please reload the page.'
      );

    }

  }


  // =====================================
  // BOOK APPOINTMENT
  // =====================================

  async function handleBook(data) {

    setMessage('');
    setError('');

    const appointment = await bookAppointment({
      slot: data.slot,
      purpose: data.purpose,
    });

    setMessage(
      'Appointment booked successfully.'
    );

    await refreshAfterWrite();

    window.location.hash = '#appointments';

    setPage('appointments');

    return appointment;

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

    const appointment = await cancelAppointment(
      appointmentId,
      reason
    );

    setMessage(
      'Appointment cancelled successfully.'
    );

    await refreshAfterWrite();

    return appointment;

  }


  // =====================================
  // LOADING STATE
  // =====================================

  if (loading) {
    return <LoadingIndicator message="Loading your appointments..." />;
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
  // MODULE 2 — CONSULTATION HISTORY
  // =====================================

  if (page === 'history') {

    return (
      <SchedulingLayout
        role="student"
        userName={user.name}
        activePage="Consultation history"
        title="Consultation history"
        description="Review completed sessions, revisit your advisor's feedback, and submit pending reflections."
        navigation={navigation}
        headerAction={(
          <a
            href="#student-reflection"
            className="mm-button"
            onClick={() => setSelectedConsultationId(null)}
          >
            Submit reflection
          </a>
        )}
      >
        <ConsultationHistory
          appointments={appointments}
          role="student"
          onSelectRecord={(id) => {
            setSelectedConsultationId(id);
            window.location.hash = '#student-reflection';
            setPage('reflection');
          }}
        />
      </SchedulingLayout>
    );

  }


  // =====================================
  // MODULE 2 — SUBMIT REFLECTION
  // =====================================

  if (page === 'reflection') {

    return (
      <SchedulingLayout
        role="student"
        userName={user.name}
        activePage="Submit reflection"
        title="Submit reflection"
        description="Review your advisor's consultation summary and record your key takeaways and next steps."
        navigation={navigation}
      >
        <StudentReflectionForm
          appointments={appointments}
          initialAppointmentId={selectedConsultationId}
          onSubmitted={async () => {
            setSelectedConsultationId(null);
            await refreshAfterWrite();
            window.location.hash = '#consultation-history';
            setPage('history');
          }}
          onCancel={() => {
            setSelectedConsultationId(null);
            window.location.hash = '#consultation-history';
            setPage('history');
          }}
        />
      </SchedulingLayout>
    );

  }


  // =====================================
  // MODULE 4 — STUDENT NOTIFICATIONS
  // =====================================

  if (page === 'notifications') {

    return (
      <SchedulingLayout
        role="student"
        userName={user.name}
        activePage="Notifications"
        title="Notifications"
        description="Keep up with appointment reminders and feedback requests."
        navigation={navigation}
      >
        <div className="m4-embedded">
          <NotificationsScreen
            role="STUDENT"
            portalLabel="Student portal"
            subtitle="Keep up with appointment reminders and feedback requests."
          />
        </div>
      </SchedulingLayout>
    );

  }


  // =====================================
  // BOOK APPOINTMENT PAGE
  // =====================================

  if (page === 'book') {

    if (!advisor) {

      return (
        <div className="mm-page-state">

          <h2>No academic advisor assigned</h2>

          <p>
            Please contact your administrator
            to request an academic advisor.
          </p>

          <button
            type="button"
            className="mm-button"
            onClick={() => {
              window.location.hash =
                '#appointments';
            }}
          >
            Back to appointments
          </button>

        </div>
      );

    }

    return (
      <BookAppointment
        student={user}
        advisor={advisor}
        slots={slots}
        appointments={appointments}
        navigation={navigation}
        onBook={handleBook}
      />
    );

  }


  // =====================================
  // MY APPOINTMENTS PAGE
  // =====================================

  return (
    <MyAppointments
      student={user}
      appointments={appointments}
      navigation={navigation}
      onCancel={handleCancel}
      onOpenReflection={(apt) => {
        setSelectedConsultationId(apt.id);
        window.location.hash = '#student-reflection';
        setPage('reflection');
      }}
      message={message}
    />
  );

}