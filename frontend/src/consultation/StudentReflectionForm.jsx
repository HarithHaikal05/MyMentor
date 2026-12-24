import { useEffect, useMemo, useState } from 'react';
import { extractApiError, postConsultationJson } from './api';

const MIN_REFLECTION_LENGTH = 5;
const MAX_REFLECTION_LENGTH = 3000;
const MIN_FEEDBACK_LENGTH = 3;
const MAX_FEEDBACK_LENGTH = 2000;
const MAX_ANSWER_LENGTH = 2000;

function formatAppointmentOption(apt, recordStatus) {
  const topic = apt.purpose || `Appointment #${apt.id}`;
  const advisorName = apt.lecturer_name ? ` · ${apt.lecturer_name}` : '';
  const dateStr = apt.slot_details?.date ? ` · ${apt.slot_details.date}` : '';
  const suffix = recordStatus === 'PENDING_LECTURER' ? ' (awaiting advisor)' : '';
  return `${topic}${advisorName}${dateStr}${suffix}`;
}

export default function StudentReflectionForm({
  appointments = [],
  initialAppointmentId = null,
  onSubmitted,
  onCancel,
}) {
  const [statusByAppointmentId, setStatusByAppointmentId] = useState({});

  useEffect(() => {
    let cancelled = false;
    fetch('/api/consultation/history/', {
      headers: { Accept: 'application/json' },
      credentials: 'include',
    })
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (cancelled || !Array.isArray(data)) return;
        const map = {};
        data.forEach((rec) => {
          map[rec.appointment_id] = rec.status;
        });
        setStatusByAppointmentId(map);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const eligibleAppointments = useMemo(() => {
    const incomplete = appointments.filter(
      (apt) => apt.status === 'incomplete' && apt.attendance_status !== 'not_attended'
    );
    return [...incomplete].sort((a, b) => {
      const aWaiting = statusByAppointmentId[a.id] === 'PENDING_LECTURER' ? 1 : 0;
      const bWaiting = statusByAppointmentId[b.id] === 'PENDING_LECTURER' ? 1 : 0;
      return aWaiting - bWaiting;
    });
  }, [appointments, statusByAppointmentId]);

  const [userSelectedId, setUserSelectedId] = useState(null);
  const selectedAppointmentId = useMemo(() => {
    if (
      userSelectedId &&
      eligibleAppointments.some((apt) => String(apt.id) === String(userSelectedId))
    ) {
      return userSelectedId;
    }
    if (
      initialAppointmentId &&
      eligibleAppointments.some((apt) => String(apt.id) === String(initialAppointmentId))
    ) {
      return initialAppointmentId;
    }
    return eligibleAppointments[0]?.id || '';
  }, [userSelectedId, initialAppointmentId, eligibleAppointments]);

  const [record, setRecord] = useState(null);
  const [loadedAppointmentId, setLoadedAppointmentId] = useState('');
  const [fetchError, setFetchError] = useState('');
  const [reflection, setReflection] = useState('');
  const [feedback, setFeedback] = useState('');
  const [answers, setAnswers] = useState({});
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const isLoading =
    Boolean(selectedAppointmentId) && loadedAppointmentId !== String(selectedAppointmentId);

  useEffect(() => {
    if (!selectedAppointmentId) return;

    const targetId = String(selectedAppointmentId);
    let cancelled = false;

    fetch(`/api/consultation/${targetId}/`, { credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(extractApiError(errData, 'Unable to load consultation record.'));
        }
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        setRecord(data);
        setReflection(data.student_reflection || '');
        setFeedback(data.student_feedback || '');
        const initialAnswers = {};
        (data.follow_up_questions || []).forEach((q) => {
          initialAnswers[q.id] = q.student_answer || '';
        });
        setAnswers(initialAnswers);
        setFetchError('');
        setError('');
        setFieldErrors({});
        setLoadedAppointmentId(targetId);
      })
      .catch((err) => {
        if (cancelled) return;
        setRecord(null);
        setReflection('');
        setFeedback('');
        setAnswers({});
        setFetchError(err.message || 'Unable to load consultation record.');
        setLoadedAppointmentId(targetId);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedAppointmentId]);

  const activeRecord =
    record && String(record.appointment_id) === String(selectedAppointmentId) ? record : null;

  const selectedAppointment = eligibleAppointments.find(
    (apt) => String(apt.id) === String(selectedAppointmentId)
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedAppointmentId) {
      setError('Please select a consultation appointment first.');
      return;
    }

    const nextErrors = {};
    const trimmedReflection = reflection.trim();
    const trimmedFeedback = feedback.trim();

    if (!trimmedReflection) {
      nextErrors.reflection = 'Write a short reflection before submitting.';
    } else if (trimmedReflection.length < MIN_REFLECTION_LENGTH) {
      nextErrors.reflection = `Please write at least ${MIN_REFLECTION_LENGTH} characters.`;
    }

    if (!trimmedFeedback) {
      nextErrors.feedback = 'Share a little feedback before submitting.';
    } else if (trimmedFeedback.length < MIN_FEEDBACK_LENGTH) {
      nextErrors.feedback = `Please write at least ${MIN_FEEDBACK_LENGTH} characters.`;
    }

    const questions = activeRecord?.follow_up_questions || [];
    questions.forEach((q) => {
      const value = (answers[q.id] || '').trim();
      if (!value) {
        nextErrors[`answer-${q.id}`] = 'Please answer this follow-up question.';
      } else if (value.length > MAX_ANSWER_LENGTH) {
        nextErrors[`answer-${q.id}`] = `Please keep this answer to ${MAX_ANSWER_LENGTH} characters or fewer.`;
      }
    });

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setError('');

      const firstKey = Object.keys(nextErrors)[0];
      const targetId = firstKey.startsWith('answer-')
        ? `follow-up-answer-${firstKey.replace('answer-', '')}`
        : firstKey === 'reflection'
          ? 'student-reflection-text'
          : 'student-feedback-text';

      document.getElementById(targetId)?.focus();
      return;
    }

    setFieldErrors({});
    setError('');
    setSubmitting(true);

    try {
      const formattedAnswers = questions.map((q) => ({
        question_id: Number(q.id),
        student_answer: answers[q.id],
      }));

      const res = await postConsultationJson(`/api/consultation/${selectedAppointmentId}/student/`, {
        student_reflection: reflection,
        student_feedback: feedback,
        answers: formattedAnswers,
      });

      if (res.ok) {
        const data = await res.json();
        await onSubmitted?.(data);
      } else {
        const errData = await res.json().catch(() => ({}));
        setError(extractApiError(errData, 'Failed to submit reflection.'));
      }
    } catch {
      setError('Network error while submitting reflection. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (eligibleAppointments.length === 0) {
    return (
      <section className="mm-card mm-empty-state">
        <div className="mm-empty-icon" aria-hidden="true">
          ✍️
        </div>
        <h3>No consultations awaiting reflection</h3>
        <p>
          Once a scheduled consultation ends, it will appear here so you can submit your reflection
          and feedback.
        </p>
        <a href="#appointments" className="mm-button">
          View appointments
        </a>
      </section>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="mm-card mm-stack">
      <div>
        <h2>Your reflection</h2>
        <p className="mm-section-description">
          Record what you learned, answer any follow-up questions, and share feedback on the
          session.
        </p>
      </div>

      {(fetchError || error) && (
        <p className="mm-error" role="alert">
          {fetchError || error}
        </p>
      )}

      {isLoading && <p className="mm-section-description">Loading consultation record...</p>}

      {!isLoading && !fetchError && activeRecord?.student_submitted_at && (
        <div className="mm-info-message">
          <strong>
            {activeRecord.status === 'PENDING_STUDENT'
              ? 'Follow-up answers needed'
              : 'Reflection already submitted'}
          </strong>
          <p>
            {activeRecord.status === 'PENDING_STUDENT'
              ? 'Your advisor added follow-up questions. Answer them below to complete this session.'
              : 'You already submitted your reflection and it is awaiting your advisor’s summary. You can still update it until the consultation is completed.'}
          </p>
        </div>
      )}

      <div className="mm-field">
        {eligibleAppointments.length > 1 ? (
          <>
            <label htmlFor="student-reflection-appointment">Consultation session</label>
            <select
              id="student-reflection-appointment"
              className="mm-input"
              value={selectedAppointmentId}
              onChange={(e) => setUserSelectedId(e.target.value)}
            >
              {eligibleAppointments.map((apt) => (
                <option key={apt.id} value={apt.id}>
                  {formatAppointmentOption(apt, statusByAppointmentId[apt.id])}
                </option>
              ))}
            </select>
          </>
        ) : (
          <>
            <label>Consultation session</label>
            <div className="mm-input" style={{ background: 'var(--mm-background)' }}>
              {selectedAppointment
                ? formatAppointmentOption(
                    selectedAppointment,
                    statusByAppointmentId[selectedAppointment.id]
                  )
                : `Appointment #${selectedAppointmentId}`}
            </div>
          </>
        )}
      </div>

      {!isLoading && !fetchError && (
        activeRecord?.lecturer_submitted_at ? (
          <div className="mm-field">
            <label>Lecturer&apos;s summary</label>
            <div
              className="mm-input"
              style={{ background: 'var(--mm-background)', whiteSpace: 'pre-line' }}
            >
              {activeRecord.lecturer_summary}
            </div>
          </div>
        ) : (
          <div className="mm-info-message">
            <strong>Advisor summary pending</strong>
            <p>
              Your advisor has not submitted their consultation summary yet. You can still submit
              your reflection and feedback now.
            </p>
          </div>
        )
      )}

      <div className="mm-field">
        <label htmlFor="student-reflection-text">
          What did you take away from the consultation? <span aria-hidden="true">*</span>
        </label>
        <textarea
          id="student-reflection-text"
          rows={4}
          value={reflection}
          onChange={(e) => {
            setReflection(e.target.value);
            setFieldErrors((previous) => {
              if (!previous.reflection) return previous;
              const next = { ...previous };
              delete next.reflection;
              return next;
            });
          }}
          placeholder="Write your reflection..."
          className="mm-input"
          disabled={isLoading || Boolean(fetchError)}
          aria-invalid={fieldErrors.reflection ? 'true' : undefined}
          aria-describedby={
            fieldErrors.reflection ? 'student-reflection-error' : 'student-reflection-hint'
          }
          maxLength={MAX_REFLECTION_LENGTH}
        />
        <div className="mm-field-meta">
          <span className="mm-field-hint" id="student-reflection-hint">
            A sentence or two is enough. You can update this until the consultation is completed.
          </span>
          <span className="mm-character-count">
            {reflection.length}/{MAX_REFLECTION_LENGTH}
          </span>
        </div>
        {fieldErrors.reflection && (
          <p className="mm-field-error" id="student-reflection-error" role="alert">
            {fieldErrors.reflection}
          </p>
        )}
      </div>

      {!isLoading && !fetchError && activeRecord?.follow_up_questions?.length > 0 && (
        <div className="mm-stack">
          {activeRecord.follow_up_questions.map((q) => (
            <div key={q.id} className="mm-field">
              <label htmlFor={`follow-up-answer-${q.id}`}>
                {q.question_text} <span aria-hidden="true">*</span>
              </label>
              <textarea
                id={`follow-up-answer-${q.id}`}
                rows={3}
                value={answers[q.id] || ''}
                onChange={(e) => {
                  setAnswers({ ...answers, [q.id]: e.target.value });
                  setFieldErrors((previous) => {
                    const key = `answer-${q.id}`;
                    if (!previous[key]) return previous;
                    const next = { ...previous };
                    delete next[key];
                    return next;
                  });
                }}
                placeholder="Describe your next steps..."
                className="mm-input"
                maxLength={MAX_ANSWER_LENGTH}
                aria-invalid={fieldErrors[`answer-${q.id}`] ? 'true' : undefined}
                aria-describedby={
                  fieldErrors[`answer-${q.id}`] ? `follow-up-error-${q.id}` : undefined
                }
              />
              <span className="mm-character-count">
                {(answers[q.id] || '').length}/{MAX_ANSWER_LENGTH}
              </span>
              {fieldErrors[`answer-${q.id}`] && (
                <p className="mm-field-error" id={`follow-up-error-${q.id}`} role="alert">
                  {fieldErrors[`answer-${q.id}`]}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="mm-field">
        <label htmlFor="student-feedback-text">
          Consultation evaluation feedback <span aria-hidden="true">*</span>
        </label>
        <textarea
          id="student-feedback-text"
          rows={3}
          value={feedback}
          onChange={(e) => {
            setFeedback(e.target.value);
            setFieldErrors((previous) => {
              if (!previous.feedback) return previous;
              const next = { ...previous };
              delete next.feedback;
              return next;
            });
          }}
          placeholder="Share your feedback on how helpful this consultation was..."
          className="mm-input"
          disabled={isLoading || Boolean(fetchError)}
          aria-invalid={fieldErrors.feedback ? 'true' : undefined}
          aria-describedby={
            fieldErrors.feedback ? 'student-feedback-error' : 'student-feedback-hint'
          }
          maxLength={MAX_FEEDBACK_LENGTH}
        />
        <div className="mm-field-meta">
          <span className="mm-field-hint" id="student-feedback-hint">
            What worked well, and what could be clearer next time?
          </span>
          <span className="mm-character-count">
            {feedback.length}/{MAX_FEEDBACK_LENGTH}
          </span>
        </div>
        {fieldErrors.feedback && (
          <p className="mm-field-error" id="student-feedback-error" role="alert">
            {fieldErrors.feedback}
          </p>
        )}
      </div>

      <div className="mm-actions">
        <button
          type="submit"
          className="mm-button"
          disabled={submitting || isLoading || Boolean(fetchError)}
        >
          {submitting ? 'Submitting...' : 'Submit reflection'}
        </button>
        {onCancel && (
          <button
            type="button"
            className="mm-button mm-button-secondary"
            onClick={onCancel}
            disabled={submitting}
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
