import { useMemo, useState } from 'react';
import { BellRing, CheckCircle2, Megaphone, Send, Users } from 'lucide-react';
import { notificationsApi } from '../modules/notifications/api';
import { Panel } from './shared';

export default function LecturerNotificationTools({ people = [], semester, onSent }) {
  const minSessions = semester?.min_sessions ?? 2;

  const incompleteMentees = useMemo(
    () => people.filter((p) => (p.count ?? 0) < minSessions),
    [people, minSessions],
  );

  const yearOptions = useMemo(() => {
    const counts = new Map();
    for (const p of people) {
      if (p.year_of_study != null && p.year_of_study !== '') {
        const y = Number(p.year_of_study);
        counts.set(y, (counts.get(y) || 0) + 1);
      }
    }
    return [...counts.entries()]
      .sort(([a], [b]) => a - b)
      .map(([year, count]) => ({ year, count }));
  }, [people]);

  const batchOptions = useMemo(() => {
    const counts = new Map();
    for (const p of people) {
      const b = (p.intake_batch || '').trim();
      if (b) {
        counts.set(b, (counts.get(b) || 0) + 1);
      }
    }
    return [...counts.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([batch, count]) => ({ batch, count }));
  }, [people]);

  const [reminding, setReminding] = useState(false);
  const [remindFeedback, setRemindFeedback] = useState(null);

  const [scope, setScope] = useState('all');
  const [selectedYear, setSelectedYear] = useState('');
  const [selectedBatch, setSelectedBatch] = useState('');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [sendingBroadcast, setSendingBroadcast] = useState(false);
  const [broadcastFeedback, setBroadcastFeedback] = useState(null);

  const effectiveYear = selectedYear || (yearOptions[0] ? String(yearOptions[0].year) : '');
  const effectiveBatch = selectedBatch || (batchOptions[0] ? batchOptions[0].batch : '');

  const previewRecipients = useMemo(() => {
    if (scope === 'year') {
      if (!effectiveYear) return [];
      return people.filter((p) => Number(p.year_of_study) === Number(effectiveYear));
    }
    if (scope === 'batch') {
      if (!effectiveBatch) return [];
      return people.filter(
        (p) => (p.intake_batch || '').trim().toLowerCase() === effectiveBatch.toLowerCase(),
      );
    }
    return people;
  }, [people, scope, effectiveYear, effectiveBatch]);

  async function handleRemindIncomplete() {
    setReminding(true);
    setRemindFeedback(null);
    try {
      const res = await notificationsApi.remindIncomplete();
      setRemindFeedback({ type: 'success', text: res.message });
      if (onSent) onSent();
    } catch (err) {
      setRemindFeedback({ type: 'error', text: err.message });
    } finally {
      setReminding(false);
    }
  }

  async function handleBroadcastSubmit(e) {
    e.preventDefault();
    setBroadcastFeedback(null);

    const trimmedTitle = title.trim();
    const trimmedMessage = message.trim();
    if (!trimmedTitle || !trimmedMessage) {
      setBroadcastFeedback({
        type: 'error',
        text: 'Please enter both a subject and a message.',
      });
      return;
    }

    const payload = {
      target_scope: scope,
      title: trimmedTitle,
      message: trimmedMessage,
    };
    if (scope === 'year') {
      payload.year_of_study = Number(effectiveYear);
    } else if (scope === 'batch') {
      payload.intake_batch = effectiveBatch;
    }

    setSendingBroadcast(true);
    try {
      const res = await notificationsApi.sendBroadcast(payload);
      setBroadcastFeedback({ type: 'success', text: res.message });
      setTitle('');
      setMessage('');
      if (onSent) onSent();
    } catch (err) {
      setBroadcastFeedback({ type: 'error', text: err.message });
    } finally {
      setSendingBroadcast(false);
    }
  }

  return (
    <div className="lec-notif-tools">
      <Panel title="Quick consultation reminder">
        <div className="lec-remind-header">
          <div className="lec-remind-copy">
            <span className="lec-tool-icon is-amber" aria-hidden="true">
              <BellRing size={20} />
            </span>
            <div>
              <strong>
                {incompleteMentees.length} of {people.length}{' '}
                {people.length === 1 ? 'mentee' : 'mentees'} below the {minSessions}-session target
              </strong>
              <p>
                Automatically sends an in-app alert and email reminder to every assigned student
                who has not met the semester minimum.
              </p>
            </div>
          </div>

          <button
            type="button"
            className="btn orange lec-remind-btn"
            disabled={reminding || incompleteMentees.length === 0}
            onClick={handleRemindIncomplete}
          >
            <BellRing size={16} />
            <span>
              {reminding
                ? 'Sending reminders…'
                : `Remind all below target (${incompleteMentees.length})`}
            </span>
          </button>
        </div>

        {incompleteMentees.length > 0 ? (
          <div className="lec-chip-list" aria-label="Mentees below target">
            {incompleteMentees.map((student) => {
              const tone = (student.count ?? 0) === 0 ? 'red' : 'amber';
              return (
                <span key={student.id} className={`pill ${tone}`}>
                  {student.name} · {student.count ?? 0}/{minSessions}
                </span>
              );
            })}
          </div>
        ) : (
          <div className="lec-all-met">
            <CheckCircle2 size={16} />
            <span>All assigned mentees have met the {minSessions}-session requirement.</span>
          </div>
        )}

        {remindFeedback && (
          <div
            className={`lec-tool-feedback is-${remindFeedback.type}`}
            role={remindFeedback.type === 'error' ? 'alert' : 'status'}
          >
            {remindFeedback.text}
          </div>
        )}
      </Panel>

      <Panel title="Send group announcement">
        <div className="lec-broadcast-intro">
          <span className="lec-tool-icon is-purple" aria-hidden="true">
            <Megaphone size={20} />
          </span>
          <p>
            Message all assigned mentees at once, or target a specific Year of study or USM
            intake batch (for example 231, 241, 251, 261).
          </p>
        </div>

        <form className="lec-broadcast-form" onSubmit={handleBroadcastSubmit}>
          <div className="lec-scope-row" role="tablist" aria-label="Announcement audience">
            {[
              { key: 'all', label: 'All mentees' },
              { key: 'year', label: 'By Year' },
              { key: 'batch', label: 'By Intake Batch' },
            ].map((item) => (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={scope === item.key}
                className={'btn lec-scope-btn ' + (scope === item.key ? '' : 'pale')}
                onClick={() => {
                  setScope(item.key);
                  setBroadcastFeedback(null);
                }}
              >
                {item.label}
              </button>
            ))}
          </div>

          {scope === 'year' && (
            <label className="lec-field">
              <span>Year of study</span>
              <select
                className="input"
                value={effectiveYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                disabled={yearOptions.length === 0}
              >
                {yearOptions.length === 0 ? (
                  <option value="">No year data recorded yet</option>
                ) : (
                  yearOptions.map(({ year, count }) => (
                    <option key={year} value={String(year)}>
                      Year {year} ({count} {count === 1 ? 'student' : 'students'})
                    </option>
                  ))
                )}
              </select>
            </label>
          )}

          {scope === 'batch' && (
            <label className="lec-field">
              <span>USM intake batch</span>
              <select
                className="input"
                value={effectiveBatch}
                onChange={(e) => setSelectedBatch(e.target.value)}
                disabled={batchOptions.length === 0}
              >
                {batchOptions.length === 0 ? (
                  <option value="">No intake batch recorded yet</option>
                ) : (
                  batchOptions.map(({ batch, count }) => (
                    <option key={batch} value={batch}>
                      Batch {batch} ({count} {count === 1 ? 'student' : 'students'})
                    </option>
                  ))
                )}
              </select>
            </label>
          )}

          <div className="lec-recipient-preview">
            <Users size={15} />
            <span>
              {previewRecipients.length > 0 ? (
                <>
                  Will notify <strong>{previewRecipients.length}</strong>{' '}
                  {previewRecipients.length === 1 ? 'student' : 'students'}:{' '}
                  {previewRecipients.map((s) => s.name).join(', ')}
                </>
              ) : (
                'No assigned mentees match this selection.'
              )}
            </span>
          </div>

          <label className="lec-field">
            <span>Subject</span>
            <input
              type="text"
              className="input"
              maxLength={200}
              placeholder="e.g. Group advising session for Year 4 mentees"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </label>

          <label className="lec-field">
            <span>Message</span>
            <textarea
              className="input lec-textarea"
              rows={3}
              placeholder="Write the details, venue, or date students should prepare for..."
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              required
            />
          </label>

          <div className="lec-broadcast-actions">
            <button
              type="submit"
              className="btn"
              disabled={sendingBroadcast || previewRecipients.length === 0}
            >
              <Send size={15} />
              <span>{sendingBroadcast ? 'Sending…' : 'Send announcement'}</span>
            </button>
          </div>

          {broadcastFeedback && (
            <div
              className={`lec-tool-feedback is-${broadcastFeedback.type}`}
              role={broadcastFeedback.type === 'error' ? 'alert' : 'status'}
            >
              {broadcastFeedback.text}
            </div>
          )}
        </form>
      </Panel>
    </div>
  );
}
