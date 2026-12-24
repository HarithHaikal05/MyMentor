import { useEffect, useMemo, useState } from 'react';
import { extractApiError, postConsultationJson } from './api';

const MIN_SUMMARY_LENGTH = 5;
const MAX_SUMMARY_LENGTH = 5000;
const MIN_QUESTION_LENGTH = 5;
const MAX_QUESTION_LENGTH = 500;
const MAX_QUESTIONS = 10;

function formatAppointmentOption(apt, recordStatus) {
  const studentName = apt.student_name || 'Student';
  const topic = apt.purpose || `Appointment #${apt.id}`;
  const dateStr = apt.slot_details?.date ? ` · ${apt.slot_details.date}` : '';
  const suffix = recordStatus === 'PENDING_STUDENT' ? ' (awaiting student)' : '';
  return `${studentName} · ${topic}${dateStr}${suffix}`;
}

export default function LecturerSummaryForm({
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
      const aSubmitted = statusByAppointmentId[a.id] === 'PENDING_STUDENT' ? 1 : 0;
      const bSubmitted = statusByAppointmentId[b.id] === 'PENDING_STUDENT' ? 1 : 0;
      return aSubmitted - bSubmitted;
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
  const [summary, setSummary] = useState('');
  const [questions, setQuestions] = useState(['']);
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
        setSummary(data.lecturer_summary || '');
        setQuestions(
          data.follow_up_questions?.length
            ? data.follow_up_questions.map((q) => q.question_text)
            : ['']
        );
        setFetchError('');
        setError('');
        setFieldErrors({});
        setLoadedAppointmentId(targetId);
      })
      .catch((err) => {
        if (cancelled) return;
        setRecord(null);
        setSummary('');
        setQuestions(['']);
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

  const handleQuestionChange = (index, value) => {
    const updated = [...questions];
    updated[index] = value;
    setQuestions(updated);
    setFieldErrors((previous) => {
      const key = `question-${index}`;
      if (!previous[key]) return previous;
      const next = { ...previous };
      delete next[key];
      return next;
    });
  };

  const addQuestion = () => {
    if (questions.length >= MAX_QUESTIONS) return;
    setQuestions([...questions, '']);
  };

  const removeQuestion = (index) => {
    setQuestions(questions.filter((_, i) => i !== index));
    setFieldErrors({});
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedAppointmentId) {
      setError('Please select a consultation appointment first.');
      return;
    }

    const nextErrors = {};
    const trimmedSummary = summary.trim();

    if (!trimmedSummary) {
      nextErrors.summary = 'Write a short summary of the consultation.';
    } else if (trimmedSummary.length < MIN_SUMMARY_LENGTH) {
      nextErrors.summary = `Please write at least ${MIN_SUMMARY_LENGTH} characters.`;
    }

    const trimmedQuestions = questions.map((q) => q.trim());
    const filledQuestions = trimmedQuestions.filter(Boolean);

    if (filledQuestions.length > MAX_QUESTIONS) {
      nextErrors.questions = `Please add no more than ${MAX_QUESTIONS} follow-up questions.`;
    }

    const seen = new Set();
    trimmedQuestions.forEach((question, index) => {
      if (!question) return;

      if (question.length < MIN_QUESTION_LENGTH) {
        nextErrors[`question-${index}`] =
          `Each question needs at least ${MIN_QUESTION_LENGTH} characters.`;
      } else if (question.length > MAX_QUESTION_LENGTH) {
        nextErrors[`question-${index}`] =
          `Please keep each question to ${MAX_QUESTION_LENGTH} characters or fewer.`;
      }

      const key = question.toLowerCase();
      if (seen.has(key)) {
        nextErrors.questions = 'Please remove duplicate follow-up questions.';
      }
      seen.add(key);
    });

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setError('');

      if (nextErrors.summary) {
        document.getElementById('lecturer-summary-text')?.focus();
      } else {
        const questionKey = Object.keys(nextErrors).find((key) =>
          key.startsWith('question-')
        );
        if (questionKey) {
          document.getElementById(`follow-up-question-${questionKey.replace('question-', '')}`)?.focus();
        } else {
          document.getElementById('follow-up-questions')?.focus();
        }
      }
      return;
    }

    setFieldErrors({});
    setError('');
    setSubmitting(true);

    try {
      const res = await postConsultationJson(`/api/consultation/${selectedAppointmentId}/lecturer/`, {
        lecturer_summary: summary,
        follow_up_questions: filledQuestions,
      });

      if (res.ok) {
        const data = await res.json();
        await onSubmitted?.(data);
      } else {
        const data = await res.json().catch(() => ({}));
        setError(extractApiError(data, 'Failed to submit consultation summary.'));
      }
    } catch {
      setError('Network error while submitting consultation summary. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (eligibleAppointments.length === 0) {
    return (
      <section className="mm-card mm-empty-state">
        <div className="mm-empty-icon" aria-hidden="true">
          📝
        </div>
        <h3>No consultations awaiting a summary</h3>
        <p>
          Once a scheduled appointment ends, it will appear here so you can record your discussion
          summary and optional follow-up questions.
        </p>
        <a href="#lecturer-appointments" className="mm-button">
          View appointments
        </a>
      </section>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="mm-card mm-stack">
      <div>
        <h2>Consultation summary</h2>
        <p className="mm-section-description">
          Record the discussion, agreed action items, and optional follow-up questions for your
          mentee.
        </p>
      </div>

      {(fetchError || error) && (
        <p className="mm-error" role="alert">
          {fetchError || error}
        </p>
      )}

      {isLoading && <p className="mm-section-description">Loading consultation record...</p>}

      {!isLoading && activeRecord?.lecturer_submitted_at && (
        <div className="mm-info-message">
          <strong>Summary already submitted</strong>
          <p>
            You have already submitted your summary for this session and it is awaiting the
            student&apos;s reflection. You can still update it until the consultation is completed.
          </p>
        </div>
      )}

      {!isLoading && activeRecord?.student_submitted_at && (
        <div className="mm-info-message">
          <strong>Early student reflection received</strong>
          <p>
            The student already submitted their reflection. If you add follow-up questions below,
            the session will remain open until they answer them.
          </p>
        </div>
      )}

      <div className="mm-field">
        {eligibleAppointments.length > 1 ? (
          <>
            <label htmlFor="lecturer-summary-appointment">Consultation session</label>
            <select
              id="lecturer-summary-appointment"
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

      <div className="mm-field">
        <label htmlFor="lecturer-summary-text">
          Discussion and agreed actions <span aria-hidden="true">*</span>
        </label>
        <textarea
          id="lecturer-summary-text"
          rows={4}
          value={summary}
          onChange={(e) => {
            setSummary(e.target.value);
            setFieldErrors((previous) => {
              if (!previous.summary) return previous;
              const next = { ...previous };
              delete next.summary;
              return next;
            });
          }}
          placeholder="Write a summary of the consultation..."
          className="mm-input"
          disabled={isLoading || Boolean(fetchError)}
          aria-invalid={fieldErrors.summary ? 'true' : undefined}
          aria-describedby={fieldErrors.summary ? 'lecturer-summary-error' : 'lecturer-summary-hint'}
          maxLength={MAX_SUMMARY_LENGTH}
        />
        <div className="mm-field-meta">
          <span className="mm-field-hint" id="lecturer-summary-hint">
            Note what was discussed and the actions you both agreed to.
          </span>
          <span className="mm-character-count">
            {summary.length}/{MAX_SUMMARY_LENGTH}
          </span>
        </div>
        {fieldErrors.summary && (
          <p className="mm-field-error" id="lecturer-summary-error" role="alert">
            {fieldErrors.summary}
          </p>
        )}
      </div>

      <div className="mm-field" id="follow-up-questions" tabIndex={-1}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <label>Follow-up questions (optional)</label>
          <button
            type="button"
            onClick={addQuestion}
            className="mm-text-button"
            disabled={isLoading || Boolean(fetchError) || questions.length >= MAX_QUESTIONS}
          >
            + Add another question
          </button>
        </div>

        <p className="mm-field-hint">
          Add up to {MAX_QUESTIONS} questions for your mentee to answer after the session.
        </p>

        {fieldErrors.questions && (
          <p className="mm-field-error" role="alert">
            {fieldErrors.questions}
          </p>
        )}

        <div className="mm-stack">
          {questions.map((q, idx) => (
            <div key={idx} style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <textarea
                  id={`follow-up-question-${idx}`}
                  rows={2}
                  value={q}
                  onChange={(e) => handleQuestionChange(idx, e.target.value)}
                  placeholder="Add an optional follow-up question for the student..."
                  aria-label={`Follow-up question ${idx + 1}`}
                  className="mm-input"
                  disabled={isLoading || Boolean(fetchError)}
                  maxLength={MAX_QUESTION_LENGTH}
                  aria-invalid={fieldErrors[`question-${idx}`] ? 'true' : undefined}
                  aria-describedby={
                    fieldErrors[`question-${idx}`] ? `follow-up-question-error-${idx}` : undefined
                  }
                />
                <div className="mm-field-meta">
                  <span className="mm-field-hint">
                    Question {idx + 1}
                  </span>
                  <span className="mm-character-count">
                    {q.length}/{MAX_QUESTION_LENGTH}
                  </span>
                </div>
                {fieldErrors[`question-${idx}`] && (
                  <p
                    className="mm-field-error"
                    id={`follow-up-question-error-${idx}`}
                    role="alert"
                  >
                    {fieldErrors[`question-${idx}`]}
                  </p>
                )}
              </div>
              {questions.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeQuestion(idx)}
                  className="mm-text-button mm-text-danger"
                  style={{ paddingTop: '12px' }}
                  disabled={isLoading || Boolean(fetchError)}
                >
                  Remove
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="mm-actions">
        <button
          type="submit"
          className="mm-button"
          disabled={submitting || isLoading || Boolean(fetchError)}
        >
          {submitting ? 'Submitting...' : 'Submit summary'}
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
