import { useEffect, useMemo, useState } from 'react';
import { analyzeConsultationSentiment, getSentimentOverview } from './api';

const SENTIMENT_BADGE = {
  Positive: {
    label: 'Positive',
    className: 'mm-status mm-status-completed',
  },
  Neutral: {
    label: 'Neutral',
    className: 'mm-status mm-status-incomplete',
  },
  Concerning: {
    label: 'Concerning',
    className: 'mm-status mm-status-cancelled',
  },
};

function formatScore(score) {
  if (typeof score !== 'number' || Number.isNaN(score)) return '—';
  const sign = score > 0 ? '+' : '';
  return `${sign}${score.toFixed(2)}`;
}

function formatDate(dateStr) {
  if (!dateStr) return '—';
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export default function SentimentOverview() {
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [banner, setBanner] = useState('');
  const [filter, setFilter] = useState('ALL');
  const [analyzingId, setAnalyzingId] = useState(null);
  const [selectedItem, setSelectedItem] = useState(null);
  const [expandedStudents, setExpandedStudents] = useState({});

  useEffect(() => {
    let active = true;
    getSentimentOverview()
      .then((data) => {
        if (active) setOverview(data);
      })
      .catch((err) => {
        if (active) setError(err.message || 'Unable to load sentiment overview.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (selectedItem) window.scrollTo(0, 0);
  }, [selectedItem]);

  async function handleRunAnalysis(item) {
    setAnalyzingId(item.appointment_id);
    setBanner('');
    setError('');

    try {
      const sentiment = await analyzeConsultationSentiment(item.appointment_id);
      const refreshed = await getSentimentOverview();
      setOverview(refreshed);

      const updatedItem = refreshed.records.find(
        (rec) => rec.appointment_id === item.appointment_id,
      ) || {
        ...item,
        sentiment,
      };
      if (selectedItem?.appointment_id === item.appointment_id) {
        setSelectedItem(updatedItem);
      }

      setBanner(
        `Sentiment analysis completed for ${item.student_name}: ${sentiment.label} (${formatScore(
          sentiment.compound_score,
        )}).`,
      );
    } catch (err) {
      setError(err.message || 'Failed to run sentiment analysis.');
    } finally {
      setAnalyzingId(null);
    }
  }

  const summary = overview?.summary || {
    total_feedback: 0,
    analyzed_count: 0,
    pending_analysis_count: 0,
    concerning_count: 0,
    neutral_count: 0,
    positive_count: 0,
  };
  const atRiskStudents = useMemo(() => {
    const byStudent = new Map();
    for (const item of overview?.at_risk || []) {
      const key = item.student_id ?? item.student_email ?? item.student_name;
      if (!byStudent.has(key)) {
        byStudent.set(key, { ...item, studentKey: key, otherSessions: [] });
      } else {
        byStudent.get(key).otherSessions.push(item);
      }
    }
    return Array.from(byStudent.values());
  }, [overview]);
  const records = useMemo(() => overview?.records || [], [overview]);

  const filteredRecords = useMemo(() => {
    if (filter === 'ALL') return records;
    if (filter === 'PENDING') {
      return records.filter((item) => !item.sentiment);
    }
    return records.filter((item) => item.sentiment?.label === filter);
  }, [records, filter]);

  if (loading) {
    return <div className="mm-card mm-empty">Loading sentiment analysis overview...</div>;
  }

  return (
    <div className="mm-stack">
      {banner && (
        <div className="mm-success-message" role="status">
          {banner}
        </div>
      )}
      {error && (
        <p className="mm-error" role="alert">
          {error}
        </p>
      )}

      {selectedItem ? (
        <section className="mm-card">
          <div className="mm-stack">
            <div className="mm-detail-heading">
              <div>
                <p className="mm-breadcrumb">VADER sentiment report</p>
                <h2 id="sentiment-dialog-title">
                  {selectedItem.student_name} — {selectedItem.purpose}
                </h2>
              </div>
              {selectedItem.sentiment && (
                <span
                  className={
                    SENTIMENT_BADGE[selectedItem.sentiment.label]?.className || 'mm-status'
                  }
                >
                  {selectedItem.sentiment.label}
                </span>
              )}
            </div>

            <dl className="mm-detail-list">
              <div>
                <dt>Submitted student feedback</dt>
                <dd>{selectedItem.student_feedback}</dd>
              </div>

              {selectedItem.sentiment && (
                <>
                  <div>
                    <dt>VADER polarity score (-1.00 to +1.00)</dt>
                    <dd>
                      <strong>{formatScore(selectedItem.sentiment.compound_score)}</strong>{' '}
                      <span className="mm-table-secondary">
                        (Positive: {(selectedItem.sentiment.scores.positive * 100).toFixed(1)}% ·
                        Neutral: {(selectedItem.sentiment.scores.neutral * 100).toFixed(1)}% ·
                        Negative: {(selectedItem.sentiment.scores.negative * 100).toFixed(1)}%)
                      </span>
                    </dd>
                  </div>

                  <div>
                    <dt>NLP preprocessed tokens (lemmatized, stop-words removed)</dt>
                    <dd>
                      {selectedItem.sentiment.lemmatized_tokens?.length > 0 ? (
                        <div className="mm-sentiment-tokens">
                          {selectedItem.sentiment.lemmatized_tokens.map((tok, idx) => (
                            <span key={`${tok}-${idx}`} className="mm-token-chip">
                              {tok}
                            </span>
                          ))}
                        </div>
                      ) : (
                        selectedItem.sentiment.processed_text || '—'
                      )}
                    </dd>
                  </div>

                  <div>
                    <dt>Last analyzed</dt>
                    <dd>
                      {formatDate(selectedItem.sentiment.analyzed_at)}
                      {selectedItem.sentiment.analyzed_by_name
                        ? ` by ${selectedItem.sentiment.analyzed_by_name}`
                        : ''}
                    </dd>
                  </div>
                </>
              )}
            </dl>

            <div className="mm-actions" style={{ justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="mm-button"
                disabled={analyzingId === selectedItem.appointment_id}
                onClick={() => handleRunAnalysis(selectedItem)}
              >
                {analyzingId === selectedItem.appointment_id
                  ? 'Analyzing...'
                  : 'Re-run Sentiment Analysis'}
              </button>
              <button
                type="button"
                className="mm-button mm-button-secondary"
                onClick={() => setSelectedItem(null)}
              >
                Back to feedback
              </button>
            </div>
          </div>
        </section>
      ) : (
        <>
          <section className="panel stack">
            <h2>
              {summary.total_feedback} feedback{' '}
              {summary.total_feedback === 1 ? 'submission' : 'submissions'}
            </h2>
            <div className="distribution" aria-hidden="true">
              <span style={{ flex: summary.positive_count, background: '#167561' }} />
              <span style={{ flex: summary.neutral_count, background: '#885bb6' }} />
              <span style={{ flex: summary.concerning_count, background: '#bb5116' }} />
              <span style={{ flex: summary.pending_analysis_count, background: '#dfdae8' }} />
            </div>
            <div className="flex">
              {['Positive', 'Neutral', 'Concerning', 'PENDING'].map((name, i) => (
                <button
                  key={name}
                  className={'btn ' + (filter === name ? '' : 'pale')}
                  onClick={() => setFilter(filter === name ? 'ALL' : name)}
                >
                  {
                    [
                      summary.positive_count,
                      summary.neutral_count,
                      summary.concerning_count,
                      summary.pending_analysis_count,
                    ][i]
                  }{' '}
                  {i === 3 ? 'Pending' : name}
                </button>
              ))}
            </div>
          </section>
          {/* At-Risk Sentiment Overview */}
          <section
            className={`mm-card mm-table-card ${atRiskStudents.length > 0 ? 'mm-at-risk-card' : ''}`}
            aria-labelledby="at-risk-heading"
          >
            <div className="mm-table-heading">
              <div>
                <h2 id="at-risk-heading">At-risk sentiment overview</h2>
                <p className="mm-section-description">
                  Priority student feedback categorized as Concerning by VADER NLP, ranked from most
                  urgent score first.
                </p>
              </div>
              {atRiskStudents.length > 0 && (
                <span className="mm-status mm-status-cancelled">
                  {atRiskStudents.length}{' '}
                  {atRiskStudents.length === 1 ? 'student needs attention' : 'students need attention'}
                </span>
              )}
            </div>

            {atRiskStudents.length === 0 ? (
              <div className="mm-empty">
                No at-risk student feedback flagged yet. Click &ldquo;Run Sentiment Analysis&rdquo;
                on any submitted feedback below to evaluate student sentiment.
              </div>
            ) : (
              <div className="mm-at-risk-list">
                {atRiskStudents.map((item) => {
                  const isExpanded = Boolean(expandedStudents[item.studentKey]);
                  const extraCount = item.otherSessions.length;

                  return (
                    <article key={item.studentKey} className="mm-at-risk-item">
                      <div className="mm-at-risk-item-top">
                        <div>
                          <div className="mm-table-primary">{item.student_name}</div>
                          <p className="mm-table-secondary">
                            {item.purpose}
                            {item.appointment_date ? ` · ${formatDate(item.appointment_date)}` : ''}
                            {extraCount > 0 ? ` · ${extraCount + 1} concerning sessions` : ''}
                          </p>
                        </div>
                        <div className="mm-actions">
                          <span className="mm-sentiment-score mm-sentiment-score-concerning">
                            Score: {formatScore(item.sentiment.compound_score)}
                          </span>
                          <span className="mm-status mm-status-cancelled">Concerning</span>
                        </div>
                      </div>

                      <p className="mm-at-risk-quote">&ldquo;{item.student_feedback}&rdquo;</p>

                      <div className="mm-actions">
                        <button
                          type="button"
                          className="mm-text-button"
                          onClick={() => setSelectedItem(item)}
                        >
                          Inspect NLP breakdown
                        </button>
                        {extraCount > 0 && (
                          <button
                            type="button"
                            className="mm-text-button"
                            aria-expanded={isExpanded}
                            onClick={() =>
                              setExpandedStudents((prev) => ({
                                ...prev,
                                [item.studentKey]: !prev[item.studentKey],
                              }))
                            }
                          >
                            {isExpanded
                              ? 'Hide other sessions'
                              : `Show ${extraCount} more ${extraCount === 1 ? 'session' : 'sessions'}`}
                          </button>
                        )}
                      </div>

                      {isExpanded && extraCount > 0 && (
                        <div
                          className="mm-stack"
                          style={{
                            borderTop: '1px solid #ece8f3',
                            paddingTop: 12,
                            marginTop: 12,
                          }}
                        >
                          {item.otherSessions.map((extra) => (
                            <div key={extra.appointment_id} className="mm-stack" style={{ gap: 6 }}>
                              <div className="mm-at-risk-item-top">
                                <p className="mm-table-secondary">
                                  {extra.purpose}
                                  {extra.appointment_date
                                    ? ` · ${formatDate(extra.appointment_date)}`
                                    : ''}
                                </p>
                                <span className="mm-sentiment-score mm-sentiment-score-concerning">
                                  Score: {formatScore(extra.sentiment.compound_score)}
                                </span>
                              </div>
                              <p className="mm-at-risk-quote">&ldquo;{extra.student_feedback}&rdquo;</p>
                              <div className="mm-actions">
                                <button
                                  type="button"
                                  className="mm-text-button"
                                  onClick={() => setSelectedItem(extra)}
                                >
                                  Inspect NLP breakdown
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* All Student Feedback Submissions */}
          <section className="mm-card mm-table-card" aria-labelledby="sentiment-records-heading">
            <div className="mm-table-heading">
              <div>
                <h2 id="sentiment-records-heading">Student feedback submissions</h2>
                <p className="mm-section-description">
                  Review post-consultation feedback and run VADER sentiment evaluation per session.
                </p>
              </div>

              <select
                aria-label="Filter feedback by sentiment category"
                className="mm-input mm-filter"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="ALL">All feedback ({records.length})</option>
                <option value="Concerning">Concerning ({summary.concerning_count})</option>
                <option value="Neutral">Neutral ({summary.neutral_count})</option>
                <option value="Positive">Positive ({summary.positive_count})</option>
                <option value="PENDING">Not analyzed ({summary.pending_analysis_count})</option>
              </select>
            </div>

            {filteredRecords.length === 0 ? (
              <div className="mm-empty">
                {records.length === 0
                  ? 'No student feedback has been submitted for your consultations yet.'
                  : 'No submissions match the selected sentiment filter.'}
              </div>
            ) : (
              <div className="mm-table-wrapper" tabIndex={0}>
                <table className="mm-table mm-appointment-table">
                  <thead>
                    <tr>
                      <th>Student &amp; session</th>
                      <th>Student feedback</th>
                      <th>Sentiment</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRecords.map((item) => {
                      const sentiment = item.sentiment;
                      const badge = sentiment ? SENTIMENT_BADGE[sentiment.label] : null;
                      const isRunning = analyzingId === item.appointment_id;

                      return (
                        <tr key={item.appointment_id}>
                          <td>
                            <div className="mm-table-primary">{item.student_name}</div>
                            <p className="mm-table-secondary">
                              {item.purpose}
                              {item.appointment_date
                                ? ` · ${formatDate(item.appointment_date)}`
                                : ''}
                            </p>
                          </td>
                          <td>
                            <p className="mm-sentiment-excerpt">{item.student_feedback}</p>
                          </td>
                          <td>
                            {sentiment ? (
                              <div className="mm-sentiment-cell">
                                <span className={badge?.className || 'mm-status'}>
                                  {badge?.label || sentiment.label}
                                </span>
                                <span className="mm-table-secondary">
                                  Score: {formatScore(sentiment.compound_score)}
                                </span>
                              </div>
                            ) : (
                              <span className="mm-status mm-status-expired">Not analyzed</span>
                            )}
                          </td>
                          <td>
                            <div className="mm-actions mm-table-actions">
                              <button
                                type="button"
                                className={sentiment ? 'mm-text-button' : 'mm-button'}
                                disabled={isRunning}
                                onClick={() => handleRunAnalysis(item)}
                              >
                                {isRunning
                                  ? 'Analyzing...'
                                  : sentiment
                                    ? 'Re-run analysis'
                                    : 'Run Sentiment Analysis'}
                              </button>
                              {sentiment && (
                                <button
                                  type="button"
                                  className="mm-text-button"
                                  onClick={() => setSelectedItem(item)}
                                >
                                  Details
                                </button>
                              )}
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
        </>
      )}
    </div>
  );
}
