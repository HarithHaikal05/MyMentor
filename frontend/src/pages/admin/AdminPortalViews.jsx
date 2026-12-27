import { useEffect, useState } from 'react';
import {
  approveStudentAccount,
  assignStudentAdvisor,
  getAdminOverview,
} from '../../services/schedulingApi';

function useAdminOverview() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    getAdminOverview()
      .then((res) => {
        if (!cancelled) {
          setData(res);
          setError('');
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Unable to load admin overview.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return { data, setData, loading, error };
}

export function AdminProgramSetup() {
  const { data, setData, loading, error } = useAdminOverview();
  const [savingStudentId, setSavingStudentId] = useState(null);
  const [approvingStudentId, setApprovingStudentId] = useState(null);
  const [saveMessage, setSaveMessage] = useState('');
  const [saveError, setSaveError] = useState('');

  async function handleApprove(studentId) {
    setApprovingStudentId(studentId);
    setSaveMessage('');
    setSaveError('');

    try {
      await approveStudentAccount(studentId);
      setData((prev) => {
        if (!prev) return prev;

        const students = prev.students.map((student) =>
          student.id === studentId
            ? { ...student, email_verified: true }
            : student
        );

        return {
          ...prev,
          students,
          analytics: {
            ...prev.analytics,
            unverified_accounts:
              students.filter((student) => !student.email_verified).length +
              prev.lecturers.filter((lecturer) => !lecturer.email_verified).length,
          },
        };
      });
      setSaveMessage('Student account approved. They can now sign in.');
    } catch (err) {
      setSaveError(err.message || 'Failed to approve the student account.');
    } finally {
      setApprovingStudentId(null);
    }
  }

  async function handleAdvisorChange(studentId, value) {
    const advisorId = value ? Number(value) : null;
    setSavingStudentId(studentId);
    setSaveMessage('');
    setSaveError('');

    try {
      const updated = await assignStudentAdvisor(studentId, advisorId);
      setData((prev) => {
        if (!prev) return prev;
        const students = prev.students.map((s) =>
          s.id === studentId
            ? {
                ...s,
                assigned_advisor_id: updated.assigned_advisor_id,
                assigned_advisor_name: updated.assigned_advisor_name,
              }
            : s
        );
        const lecturers = prev.lecturers.map((lec) => ({
          ...lec,
          mentee_count: students.filter((s) => s.assigned_advisor_id === lec.id).length,
        }));
        return {
          ...prev,
          students,
          lecturers,
          analytics: {
            ...prev.analytics,
            unassigned_students: students.filter((s) => !s.assigned_advisor_id).length,
          },
        };
      });
      setSaveMessage('Advisor assignment updated.');
    } catch (err) {
      setSaveError(err.message || 'Failed to update advisor assignment.');
    } finally {
      setSavingStudentId(null);
    }
  }

  if (loading) return <div className="mm-card mm-empty">Loading program setup...</div>;
  if (error) return <p className="mm-error" role="alert">{error}</p>;

  const students = data?.students || [];
  const lecturers = data?.lecturers || [];

  return (
    <div className="mm-stack">
      {saveMessage && <div className="mm-success-message" role="status">{saveMessage}</div>}
      {saveError && <p className="mm-error" role="alert">{saveError}</p>}

      <section className="mm-card mm-table-card" aria-labelledby="admin-students-heading">
        <div className="mm-table-heading">
          <div>
            <h2 id="admin-students-heading">Students &amp; mentor assignments</h2>
            <p className="mm-section-description">
              Assign or update each student&apos;s academic advisor.
            </p>
          </div>
        </div>

        {students.length === 0 ? (
          <div className="mm-empty">No student accounts found.</div>
        ) : (
          <div className="mm-table-wrapper" tabIndex={0}>
            <table className="mm-table">
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Account</th>
                  <th>Consultations</th>
                  <th>Assigned advisor</th>
                </tr>
              </thead>
              <tbody>
                {students.map((student) => (
                  <tr key={student.id}>
                    <td>
                      <div className="mm-table-primary">{student.name}</div>
                      <p className="mm-table-secondary">{student.email || student.username}</p>
                    </td>
                    <td>
                      <div className="mm-admin-account-status">
                        <span
                          className={
                            student.email_verified
                              ? 'mm-status mm-status-completed'
                              : 'mm-status mm-status-incomplete'
                          }
                        >
                          {student.email_verified ? 'Approved' : 'Awaiting approval'}
                        </span>
                        {!student.email_verified && (
                          <button
                            type="button"
                            className="mm-button mm-button-secondary mm-button-small"
                            onClick={() => handleApprove(student.id)}
                            disabled={approvingStudentId === student.id}
                          >
                            {approvingStudentId === student.id ? 'Approving…' : 'Approve'}
                          </button>
                        )}
                      </div>
                    </td>
                    <td>
                      {student.completed_count} completed / {student.appointment_count} total
                    </td>
                    <td>
                      <select
                        aria-label={`Assigned advisor for ${student.name}`}
                        className="mm-input"
                        value={student.assigned_advisor_id ?? ''}
                        disabled={savingStudentId === student.id}
                        onChange={(e) => handleAdvisorChange(student.id, e.target.value)}
                      >
                        <option value="">Unassigned</option>
                        {lecturers.map((lec) => (
                          <option key={lec.id} value={lec.id}>
                            {lec.name}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="mm-card mm-table-card" aria-labelledby="admin-lecturers-heading">
        <div className="mm-table-heading">
          <div>
            <h2 id="admin-lecturers-heading">Academic advisors</h2>
            <p className="mm-section-description">
              Mentee load and consultation activity per lecturer.
            </p>
          </div>
        </div>

        {lecturers.length === 0 ? (
          <div className="mm-empty">No lecturer accounts found.</div>
        ) : (
          <div className="mm-table-wrapper" tabIndex={0}>
            <table className="mm-table">
              <thead>
                <tr>
                  <th>Lecturer</th>
                  <th>Assigned mentees</th>
                  <th>This month</th>
                  <th>Total appointments</th>
                </tr>
              </thead>
              <tbody>
                {lecturers.map((lec) => (
                  <tr key={lec.id}>
                    <td>
                      <div className="mm-table-primary">{lec.name}</div>
                      <p className="mm-table-secondary">{lec.email || lec.username}</p>
                    </td>
                    <td>{lec.mentee_count}</td>
                    <td>{lec.monthly_appointment_count}</td>
                    <td>{lec.appointment_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function sentimentBadgeClass(label) {
  if (label === 'Positive') return 'mm-status mm-status-completed';
  if (label === 'Neutral') return 'mm-status mm-status-incomplete';
  if (label === 'Concerning') return 'mm-status mm-status-cancelled';
  return 'mm-status mm-status-expired';
}

export function AdminAnalytics() {
  const { data, loading, error } = useAdminOverview();
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [recordLoading, setRecordLoading] = useState(false);
  const [recordError, setRecordError] = useState('');

  async function handleViewRecord(appointmentId) {
    setRecordLoading(true);
    setRecordError('');
    try {
      const res = await fetch(`/api/consultation/${appointmentId}/`, {
        headers: { Accept: 'application/json' },
        credentials: 'include',
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.detail || body.error || 'Unable to load consultation record.');
      }
      setSelectedRecord(body);
    } catch (err) {
      setSelectedRecord(null);
      setRecordError(err.message || 'Unable to load consultation record.');
    } finally {
      setRecordLoading(false);
    }
  }

  if (loading) return <div className="mm-card mm-empty">Loading analytics...</div>;
  if (error) return <p className="mm-error" role="alert">{error}</p>;

  const analytics = data?.analytics || {};
  const counts = analytics.appointments || {};
  const sentiment = analytics.sentiment || {};
  const recentFeedback = data?.recent_feedback || [];

  return (
    <div className="mm-stack">
      <div className="mm-stat-grid">
        <div className="mm-card mm-stat-card">
          <p className="mm-stat-label">Total appointments</p>
          <strong className="mm-stat-value">{counts.total ?? 0}</strong>
          <span className="mm-field-hint">
            {counts.scheduled ?? 0} scheduled · {counts.cancelled ?? 0} cancelled
          </span>
        </div>

        <div className="mm-card mm-stat-card">
          <p className="mm-stat-label">Completed consultations</p>
          <strong className="mm-stat-value mm-stat-green">{counts.completed ?? 0}</strong>
          <span className="mm-field-hint">{counts.incomplete ?? 0} awaiting submissions</span>
        </div>

        <div className="mm-card mm-stat-card">
          <p className="mm-stat-label">Program roster</p>
          <strong className="mm-stat-value">
            {analytics.total_students ?? 0} / {analytics.total_lecturers ?? 0}
          </strong>
          <span className="mm-field-hint">
            Students / Advisors ({analytics.unassigned_students ?? 0} unassigned)
          </span>
          {(analytics.unverified_accounts ?? 0) > 0 && (
            <span className="mm-field-hint">
              {analytics.unverified_accounts} account
              {analytics.unverified_accounts === 1 ? '' : 's'} awaiting approval
            </span>
          )}
        </div>

        <div className="mm-card mm-stat-card">
          <p className="mm-stat-label">Student sentiment</p>
          <strong className="mm-stat-value">{sentiment.concerning ?? 0} concerning</strong>
          <span className="mm-field-hint">
            {sentiment.positive ?? 0} positive · {sentiment.neutral ?? 0} neutral · {sentiment.analyzed ?? 0} analyzed
          </span>
        </div>
      </div>

      <section className="mm-card mm-table-card" aria-labelledby="admin-feedback-heading">
        <div className="mm-table-heading">
          <div>
            <h2 id="admin-feedback-heading">Recent student feedback</h2>
            <p className="mm-section-description">
              Qualitative post-consultation feedback submitted across the school.
            </p>
          </div>
        </div>

        {recentFeedback.length === 0 ? (
          <div className="mm-empty">No student consultation feedback submitted yet.</div>
        ) : (
          <div className="mm-table-wrapper" tabIndex={0}>
            <table className="mm-table">
              <thead>
                <tr>
                  <th>Session</th>
                  <th>Feedback</th>
                  <th>Sentiment</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {recentFeedback.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div className="mm-table-primary">{item.student_name}</div>
                      <p className="mm-table-secondary">
                        Advisor: {item.lecturer_name} · #{item.appointment_id}
                      </p>
                    </td>
                    <td>{item.student_feedback}</td>
                    <td>
                      <span className={sentimentBadgeClass(item.sentiment_label)}>
                        {item.sentiment_label || 'Not analyzed'}
                      </span>
                    </td>
                    <td>
                      <span
                        className={
                          item.status === 'COMPLETED'
                            ? 'mm-status mm-status-completed'
                            : 'mm-status mm-status-incomplete'
                        }
                      >
                        {item.status}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="mm-text-button"
                        disabled={recordLoading}
                        onClick={() => handleViewRecord(item.appointment_id)}
                      >
                        View record
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {(recordLoading || recordError || selectedRecord) && (
        <section className="mm-card mm-stack" aria-labelledby="admin-record-heading">
          <div className="mm-detail-heading">
            <h2 id="admin-record-heading">
              {selectedRecord
                ? `Consultation record #${selectedRecord.appointment_id}`
                : 'Consultation record'}
            </h2>
            <button
              type="button"
              className="mm-button mm-button-secondary mm-button-small"
              onClick={() => {
                setSelectedRecord(null);
                setRecordError('');
              }}
            >
              Close
            </button>
          </div>

          {recordLoading && <p className="mm-section-description">Loading consultation record...</p>}
          {recordError && <p className="mm-error" role="alert">{recordError}</p>}

          {selectedRecord && !recordLoading && (
            <dl className="mm-detail-list">
              <div>
                <dt>Student / Advisor</dt>
                <dd>
                  {selectedRecord.student_name} · {selectedRecord.lecturer_name}
                </dd>
              </div>
              <div>
                <dt>Advisor summary</dt>
                <dd style={{ whiteSpace: 'pre-line' }}>
                  {selectedRecord.lecturer_summary || 'Not submitted yet.'}
                </dd>
              </div>
              <div>
                <dt>Student reflection</dt>
                <dd style={{ whiteSpace: 'pre-line' }}>
                  {selectedRecord.student_reflection || 'Not submitted yet.'}
                </dd>
              </div>
              <div>
                <dt>Student feedback</dt>
                <dd style={{ whiteSpace: 'pre-line' }}>
                  {selectedRecord.student_feedback || 'Not submitted yet.'}
                </dd>
              </div>
              {selectedRecord.follow_up_questions?.length > 0 && (
                <div>
                  <dt>Follow-up questions</dt>
                  <dd className="mm-stack" style={{ gap: 8 }}>
                    {selectedRecord.follow_up_questions.map((q) => (
                      <div key={q.id}>
                        <strong>{q.question_text}</strong>
                        <p className="mm-table-secondary">
                          {q.student_answer || 'Awaiting response'}
                        </p>
                      </div>
                    ))}
                  </dd>
                </div>
              )}
            </dl>
          )}
        </section>
      )}
    </div>
  );
}
