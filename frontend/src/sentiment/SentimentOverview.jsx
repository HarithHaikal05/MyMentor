import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Sparkles,
  AlertTriangle,
  Clock,
} from 'lucide-react';
import { initials } from '../lib/format';
import { Panel } from '../portal/shared';
import { analyzeConsultationSentiment, getSentimentOverview } from './api';

const SENTIMENT_PILL = {
  Positive: { label: 'Positive', tone: 'green' },
  Neutral: { label: 'Neutral', tone: '' },
  Concerning: { label: 'Concerning', tone: 'red' },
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
  const [selectedId, setSelectedId] = useState(null);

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
    if (selectedId != null) window.scrollTo(0, 0);
  }, [selectedId]);

  const summary = overview?.summary || {
    total_feedback: 0,
    analyzed_count: 0,
    pending_analysis_count: 0,
    concerning_count: 0,
    neutral_count: 0,
    positive_count: 0,
  };

  const records = useMemo(() => {
    const list = overview?.records || [];
    // Sort Concerning (most negative) first, then unanalyzed, then Neutral/Positive
    return [...list].sort((a, b) => {
      const rank = (item) => {
        if (item.sentiment?.label === 'Concerning') return 0;
        if (!item.sentiment) return 1;
        if (item.sentiment.label === 'Neutral') return 2;
        return 3;
      };
      const rDiff = rank(a) - rank(b);
      if (rDiff !== 0) return rDiff;
      if (a.sentiment && b.sentiment) {
        return a.sentiment.compound_score - b.sentiment.compound_score;
      }
      return 0;
    });
  }, [overview]);

  const selectedItem = useMemo(
    () => records.find((rec) => rec.appointment_id === selectedId) || null,
    [records, selectedId],
  );

  const filteredRecords = useMemo(() => {
    if (filter === 'ALL') return records;
    if (filter === 'PENDING') return records.filter((item) => !item.sentiment);
    return records.filter((item) => item.sentiment?.label === filter);
  }, [records, filter]);

  async function handleRunAnalysis(item) {
    setAnalyzingId(item.appointment_id);
    setBanner('');
    setError('');
    try {
      const sentiment = await analyzeConsultationSentiment(item.appointment_id);
      const refreshed = await getSentimentOverview();
      setOverview(refreshed);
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

  if (loading) {
    return (
      <Panel>
        <p role="status">Loading student feedback…</p>
      </Panel>
    );
  }

  // =========================================================================
  // DETAIL VIEW — Shown only after selecting a specific student submission
  // =========================================================================
  if (selectedItem) {
    const sentiment = selectedItem.sentiment;
    const pill = sentiment ? SENTIMENT_PILL[sentiment.label] || { label: sentiment.label, tone: '' } : null;
    const isRunning = analyzingId === selectedItem.appointment_id;

    return (
      <div className="stack">
        {banner && (
          <div className="note green" role="status">
            {banner}
          </div>
        )}
        {error && (
          <div className="note red" role="alert">
            {error}
          </div>
        )}

        <div className="flex sentiment-detail-bar">
          <button
            type="button"
            className="btn pale"
            onClick={() => {
              setBanner('');
              setError('');
              setSelectedId(null);
            }}
          >
            <ArrowLeft size={16} />
            Back to feedback
          </button>
        </div>

        <div className="grid">
          <div className="stack">
            <Panel
              title={selectedItem.student_name}
              action={
                pill ? (
                  <span className={'pill ' + pill.tone}>{pill.label}</span>
                ) : (
                  <span className="pill amber">Not analyzed</span>
                )
              }
            >
              <div className="flex sentiment-student-meta">
                <span className="avatar">{initials(selectedItem.student_name)}</span>
                <div>
                  <h3>{selectedItem.purpose}</h3>
                  <p>
                    {selectedItem.appointment_date ? formatDate(selectedItem.appointment_date) : 'Consultation'}
                    {selectedItem.student_email ? ` · ${selectedItem.student_email}` : ''}
                  </p>
                </div>
              </div>

              <div className="sentiment-quote-box">
                <div className="sentiment-label">Submitted student feedback</div>
                <p className="sentiment-quote">&ldquo;{selectedItem.student_feedback}&rdquo;</p>
              </div>

              <div className="bottom">
                <button
                  type="button"
                  className="btn"
                  disabled={isRunning}
                  onClick={() => handleRunAnalysis(selectedItem)}
                >
                  <Sparkles size={16} />
                  {isRunning
                    ? 'Analyzing…'
                    : sentiment
                      ? 'Re-run Sentiment Analysis'
                      : 'Run Sentiment Analysis'}
                </button>
              </div>
            </Panel>
          </div>

          <div className="stack side">
            <Panel
              tone={sentiment?.label === 'Concerning' ? 'plum stack' : 'stack'}
              title={sentiment?.label === 'Concerning' ? undefined : 'VADER sentiment breakdown'}
            >
              {sentiment?.label === 'Concerning' && (
                <div className="cap">
                  <AlertTriangle size={15} />
                  At-risk priority report
                </div>
              )}

              {sentiment ? (
                <>
                  <div className="sentiment-score-hero">
                    <span className="sentiment-score-num">
                      {formatScore(sentiment.compound_score)}
                    </span>
                    <span className="sentiment-score-scale">Compound polarity (-1.00 to +1.00)</span>
                  </div>

                  <div className="sentiment-metrics">
                    <div className="sentiment-metric">
                      <span>Positive</span>
                      <strong>{(sentiment.scores.positive * 100).toFixed(1)}%</strong>
                    </div>
                    <div className="sentiment-metric">
                      <span>Neutral</span>
                      <strong>{(sentiment.scores.neutral * 100).toFixed(1)}%</strong>
                    </div>
                    <div className="sentiment-metric">
                      <span>Negative</span>
                      <strong>{(sentiment.scores.negative * 100).toFixed(1)}%</strong>
                    </div>
                  </div>

                  <div className="sentiment-tokens-block">
                    <div className="sentiment-label">Preprocessed NLP tokens</div>
                    {sentiment.lemmatized_tokens?.length > 0 ? (
                      <div className="sentiment-tokens">
                        {sentiment.lemmatized_tokens.map((tok, idx) => (
                          <span key={`${tok}-${idx}`} className="sentiment-token">
                            {tok}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p>{sentiment.processed_text || '—'}</p>
                    )}
                  </div>

                  <div className="bottom">
                    <span className="flex sentiment-analyzed-meta">
                      <Clock size={15} />
                      Analyzed {formatDate(sentiment.analyzed_at)}
                      {sentiment.analyzed_by_name ? ` by ${sentiment.analyzed_by_name}` : ''}
                    </span>
                  </div>
                </>
              ) : (
                <div className="stack">
                  <p>
                    This submission has not been evaluated yet. Click{' '}
                    <strong>Run Sentiment Analysis</strong> to score the student&apos;s feedback
                    using VADER NLP.
                  </p>
                </div>
              )}
            </Panel>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // MAIN LIST VIEW — Clean summary + clickable student rows (details on click)
  // =========================================================================
  return (
    <div className="stack">
      {banner && (
        <div className="note green" role="status">
          {banner}
        </div>
      )}
      {error && (
        <div className="note red" role="alert">
          {error}
        </div>
      )}

      <Panel
        title={`${summary.total_feedback} feedback ${
          summary.total_feedback === 1 ? 'submission' : 'submissions'
        }`}
        action={
          summary.concerning_count > 0 && (
            <span className="pill red">
              {summary.concerning_count}{' '}
              {summary.concerning_count === 1 ? 'at-risk' : 'at-risk'}
            </span>
          )
        }
      >
        <div className="distribution" aria-hidden="true">
          <span style={{ flex: summary.positive_count, background: '#167561' }} />
          <span style={{ flex: summary.neutral_count, background: '#7c3aed' }} />
          <span style={{ flex: summary.concerning_count, background: '#d97706' }} />
          <span style={{ flex: summary.pending_analysis_count, background: '#c9c2d6' }} />
        </div>

        <div className="flex sentiment-filters">
          {[
            ['ALL', `All (${summary.total_feedback})`],
            ['Concerning', `Concerning (${summary.concerning_count})`],
            ['Positive', `Positive (${summary.positive_count})`],
            ['Neutral', `Neutral (${summary.neutral_count})`],
            ['PENDING', `Pending (${summary.pending_analysis_count})`],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={'btn ' + (filter === key ? '' : 'pale')}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </Panel>

      <Panel
        title="Student submissions"
        action={<span className="sentiment-list-hint">Select a student to view details</span>}
      >
        {filteredRecords.length === 0 ? (
          <p>
            {records.length === 0
              ? 'No student feedback has been submitted for your consultations yet.'
              : 'No submissions match the selected filter.'}
          </p>
        ) : (
          filteredRecords.map((item) => {
            const sentiment = item.sentiment;
            const pill = sentiment
              ? SENTIMENT_PILL[sentiment.label] || { label: sentiment.label, tone: '' }
              : null;

            return (
              <button
                key={item.appointment_id}
                type="button"
                className="item sentiment-row"
                onClick={() => {
                  setBanner('');
                  setError('');
                  setSelectedId(item.appointment_id);
                }}
              >
                <span className="avatar">{initials(item.student_name)}</span>
                <div className="grow">
                  <h3>{item.student_name}</h3>
                  <p>
                    {item.purpose}
                    {item.appointment_date ? ` · ${formatDate(item.appointment_date)}` : ''}
                  </p>
                </div>
                <div className="flex sentiment-row-right">
                  {sentiment ? (
                    <>
                      <span className="sentiment-row-score">
                        {formatScore(sentiment.compound_score)}
                      </span>
                      <span className={'pill ' + pill.tone}>{pill.label}</span>
                    </>
                  ) : (
                    <span className="pill amber">Pending</span>
                  )}
                  <ArrowRight size={17} aria-hidden="true" />
                </div>
              </button>
            );
          })
        )}
      </Panel>
    </div>
  );
}
