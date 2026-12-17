import { useEffect, useMemo, useRef, useState } from 'react';
import { extractApiError } from './api';
import { analyzeConsultationSentiment } from '../sentiment/api';

const STATUS_CONFIG = {
  COMPLETED: {
    label: 'Completed',
    badgeClass: 'mm-status mm-status-completed',
  },
  PENDING_STUDENT: {
    label: 'Reflection due',
    badgeClass: 'mm-status mm-status-incomplete',
  },
  PENDING_LECTURER: {
    label: 'Summary due',
    badgeClass: 'mm-status mm-status-incomplete',
  },
  PENDING_BOTH: {
    label: 'Submissions due',
    badgeClass: 'mm-status mm-status-incomplete',
  },
};

export default function ConsultationHistory({
  appointments = [],
  role = 'student',
  onSelectRecord,
}) {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sentimentResult, setSentimentResult] = useState(null);
  const [sentimentLoading, setSentimentLoading] = useState(false);
  const [sentimentError, setSentimentError] = useState('');
  const dialogRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/consultation/history/', {
      headers: { Accept: 'application/json' },
      credentials: 'include',
    })
      .then(async (res) => {
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(extractApiError(errData, 'Unable to load consultation records.'));
        }
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        setRecords(Array.isArray(data) ? data : []);
        setError('');
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err.message || 'Unable to load consultation records.');
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (selectedRecord && !dialog.open) {
      setSentimentResult(null);
      setSentimentError('');
      dialog.showModal();
    } else if (!selectedRecord && dialog.open) {
      dialog.close();
    }
  }, [selectedRecord]);

  async function handleRunRecordSentiment(appointmentId) {
    setSentimentLoading(true);
    setSentimentError('');
    try {
      const result = await analyzeConsultationSentiment(appointmentId);
      setSentimentResult(result);
    } catch (err) {
      setSentimentError(err.message || 'Unable to run sentiment analysis.');
    } finally {
      setSentimentLoading(false);
    }
  }

  const appointmentMap = useMemo(() => {
    const map = {};
    appointments.forEach((apt) => {
      map[apt.id] = apt;
    });
    return map;
  }, [appointments]);

  function isActionNeededForRole(rec) {
    if (role === 'lecturer') {
      return rec.status === 'PENDING_LECTURER' || rec.status === 'PENDING_BOTH';
    }
    return rec.status === 'PENDING_STUDENT' || rec.status === 'PENDING_BOTH';
  }

  const filteredRecords = useMemo(() => {
    if (statusFilter === 'ALL') return records;
    if (statusFilter === 'ACTION_NEEDED') {
      return records.filter((rec) =>
        role === 'lecturer'
          ? rec.status === 'PENDING_LECTURER' || rec.status === 'PENDING_BOTH'
          : rec.status === 'PENDING_STUDENT' || rec.status === 'PENDING_BOTH'
      );
    }
    return records.filter((rec) => rec.status === statusFilter);
  }, [records, statusFilter, role]);

  const completedCount = records.filter((r) => r.status === 'COMPLETED').length;
  const actionNeededCount = records.filter((r) =>
    role === 'lecturer'
      ? r.status === 'PENDING_LECTURER' || r.status === 'PENDING_BOTH'
      : r.status === 'PENDING_STUDENT' || r.status === 'PENDING_BOTH'
  ).length;

  function formatAppointmentMeta(appointmentId) {
    const apt = appointmentMap[appointmentId];
    if (!apt) {
      return {
        title: `Consultation #${appointmentId}`,
        subtitle: 'Academic advising session',
      };
    }
    const purpose = apt.purpose || 'Academic advising session';
    if (role === 'lecturer') {
      const studentName = apt.student_name || '';
      return {
        title: purpose,
        subtitle: studentName
          ? `Student: ${studentName} · Session #${appointmentId}`
          : `Session #${appointmentId}`,
      };
    }
    const advisorName = apt.advisor_name || apt.lecturer_name || apt.advisor?.name || '';
    return {
      title: purpose,
      subtitle: advisorName
        ? `Advisor: ${advisorName} · Session #${appointmentId}`
        : `Session #${appointmentId}`,
    };
  }

  function handleActionClick(rec) {
    if (isActionNeededForRole(rec) && onSelectRecord) {
      onSelectRecord(rec.appointment_id);
    } else {
      setSelectedRecord(rec);
    }
  }

  return (
    <div className="mm-stack">
      <div className="mm-stat-grid">
        <div className="mm-card mm-stat-card">
          <p className="mm-stat-label">Total consultations</p>
          <strong className="mm-stat-value">{records.length}</strong>
          <span className="mm-field-hint">Recorded advising sessions</span>
        </div>

        <div className="mm-card mm-stat-card">
          <p className="mm-stat-label">Completed consultations</p>
          <strong className="mm-stat-value mm-stat-green">{completedCount}</strong>
          <span className="mm-field-hint">Summary &amp; reflection finalized</span>
        </div>

        <div className="mm-card mm-stat-card">
          <p className="mm-stat-label">Action needed</p>
          <strong className="mm-stat-value mm-stat-amber">{actionNeededCount}</strong>
          {actionNeededCount > 0 ? (
            <button
              type="button"
              className="mm-text-button"
              onClick={() => setStatusFilter('ACTION_NEEDED')}
            >
              {role === 'lecturer' ? 'Filter pending summaries' : 'Filter pending reflections'}
            </button>
          ) : (
            <span className="mm-field-hint">
              {role === 'lecturer' ? 'All summaries up to date' : 'All reflections up to date'}
            </span>
          )}
        </div>
      </div>

      <section className="mm-card mm-table-card" aria-labelledby="history-table-heading">
        <div className="mm-table-heading">
          <div>
            <h2 id="history-table-heading">Consultation records</h2>
            <p className="mm-section-description">
              {role === 'lecturer'
                ? 'Review past consultation summaries, mentee reflections, and session feedback.'
                : 'View advisor notes, follow-up answers, and your submitted reflections.'}
            </p>
          </div>

          <select
            aria-label="Filter consultation records by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="mm-input mm-filter"
          >
            <option value="ALL">All statuses</option>
            <option value="ACTION_NEEDED">Needs my action</option>
            <option value="PENDING_BOTH">Submissions due</option>
            <option value="PENDING_STUDENT">Reflection due</option>
            <option value="PENDING_LECTURER">Summary due</option>
            <option value="COMPLETED">Completed</option>
          </select>
        </div>

        {loading ? (
          <div className="mm-empty">Loading consultation records...</div>
        ) : error ? (
          <p className="mm-error" role="alert">
            {error}
          </p>
        ) : filteredRecords.length === 0 ? (
          <div className="mm-empty-state">
            <div className="mm-empty-icon" aria-hidden="true">
              📋
            </div>
            <h3>No consultation records found</h3>
            <p>
              {statusFilter === 'ALL'
                ? role === 'lecturer'
                  ? 'Once a consultation session ends, its summary and student reflection will appear here.'
                  : 'Once your advisor records a consultation summary or a session ends, it will appear here for review.'
                : 'No consultations match the selected status filter.'}
            </p>
            {statusFilter !== 'ALL' && (
              <button
                type="button"
                className="mm-button mm-button-secondary"
                onClick={() => setStatusFilter('ALL')}
              >
                Show all records
              </button>
            )}
          </div>
        ) : (
          <div className="mm-table-wrapper" tabIndex={0}>
            <table className="mm-table mm-appointment-table">
              <thead>
                <tr>
                  <th>Consultation</th>
                  <th>Last updated</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredRecords.map((rec) => {
                  const badge = STATUS_CONFIG[rec.status] || STATUS_CONFIG.PENDING_BOTH;
                  const meta = formatAppointmentMeta(rec.appointment_id);
                  const formattedDate = rec.updated_at
                    ? new Date(rec.updated_at).toLocaleDateString('en-GB', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })
                    : '—';
                  const actionable = isActionNeededForRole(rec) && Boolean(onSelectRecord);

                  return (
                    <tr key={rec.id}>
                      <td>
                        <div className="mm-table-primary">{meta.title}</div>
                        <p className="mm-table-secondary">{meta.subtitle}</p>
                      </td>
                      <td>
                        <strong>{formattedDate}</strong>
                      </td>
                      <td>
                        <span className={badge.badgeClass}>{badge.label}</span>
                      </td>
                      <td>
                        <div className="mm-actions mm-table-actions">
                          <button
                            type="button"
                            className="mm-text-button"
                            onClick={() => handleActionClick(rec)}
                          >
                            {actionable
                              ? role === 'lecturer'
                                ? 'Submit summary'
                                : 'Submit reflection'
                              : rec.status === 'COMPLETED'
                                ? 'View summary'
                                : 'View details'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <dialog
        ref={dialogRef}
        className="mm-modal"
        aria-labelledby="consultation-record-dialog-title"
        onClose={() => setSelectedRecord(null)}
        onClick={(e) => {
          if (e.target === dialogRef.current) setSelectedRecord(null);
        }}
      >
        {selectedRecord && (
          <div className="mm-stack">
            <div className="mm-detail-heading">
              <div>
                <p className="mm-breadcrumb">Consultation record</p>
                <h2 id="consultation-record-dialog-title">
                  {formatAppointmentMeta(selectedRecord.appointment_id).title}
                </h2>
              </div>
              <span
                className={
                  (STATUS_CONFIG[selectedRecord.status] || STATUS_CONFIG.PENDING_BOTH).badgeClass
                }
              >
                {(STATUS_CONFIG[selectedRecord.status] || STATUS_CONFIG.PENDING_BOTH).label}
              </span>
            </div>

            <dl className="mm-detail-list">
              <div>
                <dt>Lecturer&apos;s summary &amp; agreed actions</dt>
                <dd>{selectedRecord.lecturer_summary || 'No summary recorded yet.'}</dd>
              </div>

              {selectedRecord.follow_up_questions?.length > 0 && (
                <div>
                  <dt>Follow-up questions &amp; answers</dt>
                  <dd>
                    <div className="mm-stack" style={{ marginTop: '6px' }}>
                      {selectedRecord.follow_up_questions.map((q) => (
                        <div key={q.id} className="mm-info-message">
                          <strong>Q: {q.question_text}</strong>
                          <p>A: {q.student_answer || 'Pending student answer'}</p>
                        </div>
                      ))}
                    </div>
                  </dd>
                </div>
              )}

              <div>
                <dt>Student reflection</dt>
                <dd>{selectedRecord.student_reflection || 'No reflection submitted yet.'}</dd>
              </div>

              <div>
                <dt>Consultation evaluation feedback</dt>
                <dd>{selectedRecord.student_feedback || 'No feedback submitted yet.'}</dd>
              </div>
            </dl>

            {role === 'lecturer' && selectedRecord.student_feedback && (
              <div className="mm-sentiment-panel">
                <div className="mm-detail-heading">
                  <div>
                    <strong>VADER Sentiment Analysis</strong>
                    <p className="mm-table-secondary">
                      Evaluate student emotional tone and save to the At-Risk Overview.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="mm-button"
                    disabled={sentimentLoading}
                    onClick={() => handleRunRecordSentiment(selectedRecord.appointment_id)}
                  >
                    {sentimentLoading
                      ? 'Analyzing...'
                      : sentimentResult
                        ? 'Re-run Sentiment Analysis'
                        : 'Run Sentiment Analysis'}
                  </button>
                </div>

                {sentimentError && (
                  <p className="mm-error" role="alert">
                    {sentimentError}
                  </p>
                )}

                {sentimentResult && (
                  <div className="mm-sentiment-inline-result">
                    <span
                      className={
                        sentimentResult.label === 'Concerning'
                          ? 'mm-status mm-status-cancelled'
                          : sentimentResult.label === 'Positive'
                            ? 'mm-status mm-status-completed'
                            : 'mm-status mm-status-incomplete'
                      }
                    >
                      {sentimentResult.label}
                    </span>
                    <strong>
                      Compound score:{' '}
                      {sentimentResult.compound_score > 0 ? '+' : ''}
                      {sentimentResult.compound_score.toFixed(2)}
                    </strong>
                    <span className="mm-table-secondary">
                      (Pos {(sentimentResult.scores.positive * 100).toFixed(0)}% · Neu{' '}
                      {(sentimentResult.scores.neutral * 100).toFixed(0)}% · Neg{' '}
                      {(sentimentResult.scores.negative * 100).toFixed(0)}%)
                    </span>
                  </div>
                )}
              </div>
            )}

            <div className="mm-actions" style={{ justifyContent: 'flex-end' }}>
              {isActionNeededForRole(selectedRecord) && onSelectRecord && (
                <button
                  type="button"
                  className="mm-button"
                  onClick={() => {
                    const id = selectedRecord.appointment_id;
                    setSelectedRecord(null);
                    onSelectRecord(id);
                  }}
                >
                  {role === 'lecturer' ? 'Submit summary' : 'Complete reflection'}
                </button>
              )}
              <button
                type="button"
                className="mm-button mm-button-secondary"
                onClick={() => setSelectedRecord(null)}
              >
                Close
              </button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
