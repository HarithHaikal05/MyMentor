import { useEffect, useMemo, useState } from 'react';
import { BellRing, Send, Users, X } from 'lucide-react';
import { notificationsApi } from '../modules/notifications/api';

export default function LecturerNotificationTools({
  people = [],
  semester,
  open = false,
  onClose,
  onSent,
}) {
  const minSessions = semester?.min_sessions ?? 2;

  const zeroMentees = useMemo(
    () => people.filter((p) => (p.count ?? 0) === 0),
    [people],
  );
  const partialMentees = useMemo(
    () => people.filter((p) => (p.count ?? 0) > 0 && (p.count ?? 0) < minSessions),
    [people, minSessions],
  );
  const incompleteMentees = useMemo(
    () => people.filter((p) => (p.count ?? 0) < minSessions),
    [people, minSessions],
  );
  const doneCount = Math.max(0, people.length - incompleteMentees.length);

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

  const [activeTab, setActiveTab] = useState('remind');
  const [remindFilter, setRemindFilter] = useState(() =>
    zeroMentees.length > 0 ? 'zero_only' : 'all_incomplete',
  );
  const [reminding, setReminding] = useState(false);
  const [remindFeedback, setRemindFeedback] = useState(null);

  const [scope, setScope] = useState('all');
  const [selectedYear, setSelectedYear] = useState('');
  const [selectedBatch, setSelectedBatch] = useState('');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [sendingBroadcast, setSendingBroadcast] = useState(false);
  const [broadcastFeedback, setBroadcastFeedback] = useState(null);

  useEffect(() => {
    if (!open) return undefined;
    function onKeyDown(event) {
      if (event.key === 'Escape' && onClose) onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const effectiveYear = selectedYear || (yearOptions[0] ? String(yearOptions[0].year) : '');
  const effectiveBatch = selectedBatch || (batchOptions[0] ? batchOptions[0].batch : '');

  const reminderOptions = [
    {
      key: 'zero_only',
      tone: 'red',
      label: "Haven't met at all",
      sub: `0 of ${minSessions} sessions completed`,
      list: zeroMentees,
    },
    {
      key: 'partial_only',
      tone: 'amber',
      label: 'Met once (1 left)',
      sub: `1 of ${minSessions} sessions completed`,
      list: partialMentees,
    },
    {
      key: 'all_incomplete',
      tone: 'purple',
      label: 'Everyone not finished',
      sub: `All students under ${minSessions} sessions`,
      list: incompleteMentees,
    },
  ];

  const activeRemindOption =
    reminderOptions.find((opt) => opt.key === remindFilter) || reminderOptions[0];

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

  if (!open) return null;

  async function handleRemindSubmit() {
    setReminding(true);
    setRemindFeedback(null);
    try {
      const res = await notificationsApi.remindIncomplete({ filter: remindFilter });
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
        text: 'Please enter both a title and a message.',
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
    <div
      className="inbox-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="outreach-modal-title"
      onClick={onClose}
    >
      <div
        className="inbox-modal lec-outreach-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="lec-modal-top">
          <div>
            <h2 id="outreach-modal-title" className="lec-modal-title">
              Notify students
            </h2>
            <p className="lec-modal-sub">
              Send a quick reminder or group update straight to your mentees.
            </p>
          </div>
          <button
            type="button"
            className="inbox-modal-close"
            aria-label="Close"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>

        <div className="lec-rail-tabs" role="tablist" aria-label="Mentee outreach">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'remind'}
            className={'lec-rail-tab' + (activeTab === 'remind' ? ' is-active' : '')}
            onClick={() => {
              setActiveTab('remind');
              setBroadcastFeedback(null);
            }}
          >
            Remind students
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'message'}
            className={'lec-rail-tab' + (activeTab === 'message' ? ' is-active' : '')}
            onClick={() => {
              setActiveTab('message');
              setRemindFeedback(null);
            }}
          >
            Message group
          </button>
        </div>

        {activeTab === 'remind' ? (
          <div className="lec-rail-body">
            <div className="lec-traffic-bar" aria-label="Semester consultation status">
              <span className="lec-traffic-item">
                <span className="lec-dot is-red" aria-hidden="true" />
                <strong>{zeroMentees.length}</strong> Never met (0/{minSessions})
              </span>
              <span className="lec-traffic-item">
                <span className="lec-dot is-amber" aria-hidden="true" />
                <strong>{partialMentees.length}</strong> Met once
              </span>
              <span className="lec-traffic-item">
                <span className="lec-dot is-green" aria-hidden="true" />
                <strong>{doneCount}</strong> Done
              </span>
            </div>

            <div className="lec-radio-stack" role="radiogroup" aria-label="Reminder group">
              {reminderOptions.map((opt) => {
                const selected = remindFilter === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    className={
                      'lec-option-card tone-' + opt.tone + (selected ? ' is-selected' : '')
                    }
                    onClick={() => {
                      setRemindFilter(opt.key);
                      setRemindFeedback(null);
                    }}
                  >
                    <div className="lec-option-left">
                      <span className={'lec-dot is-' + opt.tone} aria-hidden="true" />
                      <div className="lec-option-copy">
                        <strong>{opt.label}</strong>
                        <small>{opt.sub}</small>
                      </div>
                    </div>
                    <div className="lec-option-right">
                      <span className="lec-option-count">{opt.list.length}</span>
                      <span
                        className={'lec-radio-ring' + (selected ? ' is-checked' : '')}
                        aria-hidden="true"
                      />
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="lec-recipient-preview">
              <Users size={15} />
              <span>
                {activeRemindOption.list.length > 0 ? (
                  <>
                    Will notify <strong>{activeRemindOption.list.length}</strong>{' '}
                    {activeRemindOption.list.length === 1 ? 'student' : 'students'}:{' '}
                    {activeRemindOption.list.map((s) => s.name).join(', ')}
                  </>
                ) : (
                  'No students in this group need a reminder right now.'
                )}
              </span>
            </div>

            <button
              type="button"
              className="btn lec-rail-submit"
              disabled={reminding || activeRemindOption.list.length === 0}
              onClick={handleRemindSubmit}
            >
              <BellRing size={16} />
              <span>
                {reminding
                  ? 'Sending…'
                  : `Send reminder to ${activeRemindOption.list.length} ${
                      activeRemindOption.list.length === 1 ? 'student' : 'students'
                    }`}
              </span>
            </button>

            {remindFeedback && (
              <div
                className={`lec-tool-feedback is-${remindFeedback.type}`}
                role={remindFeedback.type === 'error' ? 'alert' : 'status'}
              >
                {remindFeedback.text}
              </div>
            )}
          </div>
        ) : (
          <form className="lec-rail-body" onSubmit={handleBroadcastSubmit}>
            <div className="lec-scope-row" role="tablist" aria-label="Message audience">
              {[
                { key: 'all', label: `All (${people.length})` },
                { key: 'year', label: 'Study year' },
                { key: 'batch', label: 'Intake batch' },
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
                <span>Study year</span>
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
                <span>Intake batch</span>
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
                    Will send to <strong>{previewRecipients.length}</strong>{' '}
                    {previewRecipients.length === 1 ? 'student' : 'students'}:{' '}
                    {previewRecipients.map((s) => s.name).join(', ')}
                  </>
                ) : (
                  'No students match this selection.'
                )}
              </span>
            </div>

            <label className="lec-field">
              <span>Title</span>
              <input
                type="text"
                className="input"
                maxLength={200}
                placeholder="e.g. Meeting for Year 4 students this Friday"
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
                placeholder="Write the date, place, or anything students should bring..."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                required
              />
            </label>

            <button
              type="submit"
              className="btn lec-rail-submit"
              disabled={sendingBroadcast || previewRecipients.length === 0}
            >
              <Send size={15} />
              <span>
                {sendingBroadcast
                  ? 'Sending…'
                  : `Send message to ${previewRecipients.length} ${
                      previewRecipients.length === 1 ? 'student' : 'students'
                    }`}
              </span>
            </button>

            {broadcastFeedback && (
              <div
                className={`lec-tool-feedback is-${broadcastFeedback.type}`}
                role={broadcastFeedback.type === 'error' ? 'alert' : 'status'}
              >
                {broadcastFeedback.text}
              </div>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
