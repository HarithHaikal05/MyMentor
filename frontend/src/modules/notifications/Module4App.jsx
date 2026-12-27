import { useCallback, useEffect, useMemo, useState } from 'react';
import { notificationsApi } from './api';
import { groupAlertsByPeriod } from './alertGroups';
import './Module4.css';

function formatShortDate(dateStr) {
  if (!dateStr) return 'Not set';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatDayMonth(dateStr) {
  if (!dateStr) return { main: '—', sub: 'Not configured' };
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return { main: dateStr, sub: '' };
  return {
    main: date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
    sub: String(date.getFullYear()),
  };
}

function formatReceived(isoDate) {
  if (!isoDate) return '—';
  const date = new Date(isoDate);
  const today = new Date();
  const diffDays = Math.floor(
    (new Date(today.toDateString()) - new Date(date.toDateString())) / 86400000
  );
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return formatShortDate(isoDate);
}

/* 1 & 3. Student + Lecturer Notifications Screen */
export function NotificationsScreen({ role, portalLabel, subtitle, onReviewAlert }) {
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState(null);
  const [openGroups, setOpenGroups] = useState({});

  const groupedAlerts = useMemo(() => groupAlertsByPeriod(alerts), [alerts]);
  const totalUnread = useMemo(
    () => alerts.reduce((count, item) => count + (item.is_read ? 0 : 1), 0),
    [alerts]
  );

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    try {
      const data = await notificationsApi.getAlerts(role);
      setAlerts(data);
      const groups = groupAlertsByPeriod(data);
      setOpenGroups(groups.length > 0 ? { [groups[0].key]: true } : {});
    } catch (err) {
      setStatusMsg({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }, [role]);

  useEffect(() => {
    // Initial data load on mount / role change.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadAlerts();
  }, [loadAlerts]);

  function toggleGroup(key) {
    setOpenGroups((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  }

  async function handleMarkRead(id) {
    try {
      await notificationsApi.markAlertRead(id);
      setAlerts((prev) =>
        prev.map((item) => (item.id === id ? { ...item, is_read: true } : item))
      );
    } catch (err) {
      setStatusMsg({ type: 'error', text: err.message });
    }
  }

  async function handleMarkAllRead() {
    setStatusMsg(null);
    try {
      await notificationsApi.markAllRead();
      setAlerts((prev) => prev.map((item) => ({ ...item, is_read: true })));
    } catch (err) {
      setStatusMsg({ type: 'error', text: err.message });
    }
  }

  async function handleReviewAlertClick(item) {
    if (!item.is_read) {
      await handleMarkRead(item.id);
    }
    if (onReviewAlert) {
      onReviewAlert();
    }
  }

  return (
    <div>
      <div className="m4-breadcrumb">{portalLabel} / Notifications</div>
      <div className="m4-header-row">
        <div>
          <h1 className="m4-title">Notifications</h1>
          <p className="m4-subtitle">{subtitle}</p>
        </div>
      </div>

      {statusMsg && (
        <div className={`m4-banner m4-banner-${statusMsg.type}`}>{statusMsg.text}</div>
      )}

      <div className="m4-card">
        <div className="m4-card-header">
          <h2 className="m4-card-title">Recent notifications</h2>
          {totalUnread > 0 && (
            <button
              type="button"
              className="m4-link-btn"
              onClick={handleMarkAllRead}
            >
              Mark all as read
            </button>
          )}
        </div>
        {loading ? (
          <div className="m4-empty">Loading notifications...</div>
        ) : groupedAlerts.length === 0 ? (
          <div className="m4-empty">
            No notifications yet. New updates for your appointments, reflections,
            and compliance status will appear here automatically.
          </div>
        ) : (
          <div className="m4-group-list">
            {groupedAlerts.map((group) => {
              const isOpen = Boolean(openGroups[group.key]);
              return (
                <section key={group.key} className="m4-group">
                  <button
                    type="button"
                    className="m4-group-toggle"
                    aria-expanded={isOpen}
                    onClick={() => toggleGroup(group.key)}
                  >
                    <span className="m4-group-title-wrap">
                      <svg
                        className={`m4-group-chevron${isOpen ? ' open' : ''}`}
                        viewBox="0 0 16 16"
                        width="16"
                        height="16"
                        aria-hidden="true"
                      >
                        <path
                          d="M6 3.5 10.5 8 6 12.5"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.6"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      <span className="m4-group-label">{group.label}</span>
                    </span>
                    <span className="m4-group-meta">
                      {group.unreadCount > 0 && (
                        <span className="m4-badge m4-badge-amber">
                          {group.unreadCount} unread
                        </span>
                      )}
                      <span className="m4-group-count">
                        {group.items.length}
                      </span>
                    </span>
                  </button>

                  {isOpen && (
                    <div className="m4-table-wrap">
                      <table className="m4-table">
                      <thead>
                        <tr>
                          <th>Notification</th>
                          <th>Received</th>
                          <th>Status</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {group.items.map((item) => (
                          <tr key={item.id}>
                            <td>
                              <div className="m4-cell-strong">{item.title}</div>
                              <div className="m4-cell-sub">{item.message}</div>
                            </td>
                            <td>{formatReceived(item.created_at)}</td>
                            <td>
                              <span
                                className={`m4-badge ${
                                  item.is_read ? 'm4-badge-green' : 'm4-badge-amber'
                                }`}
                              >
                                {item.is_read ? 'Read' : 'Unread'}
                              </span>
                            </td>
                            <td>
                              {item.notification_type === 'NON_COMPLIANCE' && onReviewAlert ? (
                                <button
                                  type="button"
                                  className="m4-link-btn"
                                  onClick={() => handleReviewAlertClick(item)}
                                >
                                  Review alert
                                </button>
                              ) : !item.is_read ? (
                                <button
                                  type="button"
                                  className="m4-link-btn"
                                  onClick={() => handleMarkRead(item.id)}
                                >
                                  Mark as read
                                </button>
                              ) : (
                                <span className="m4-cell-sub">Done</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/* 2. Lecturer Portal — Mentee Tracking Screen */
export function LecturerMenteeTracking({ user, people = [] } = {}) {
  const [semester, setSemester] = useState(null);
  const [escalations, setEscalations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showRemindMenu, setShowRemindMenu] = useState(false);
  const [remindingBulk, setRemindingBulk] = useState(false);
  const [statusMsg, setStatusMsg] = useState(null);
  const [selectedCase, setSelectedCase] = useState(null);
  const [advisorNotes, setAdvisorNotes] = useState('');
  const [showCheckForm, setShowCheckForm] = useState(false);
  const [selectedStudentId, setSelectedStudentId] = useState(
    () => (people[0]?.id ? String(people[0].id) : '')
  );
  const [checkForm, setCheckForm] = useState({
    student_name: '',
    student_email: '',
    advisor_name: user?.name || '',
    advisor_email: user?.email || '',
    completed_sessions: 0,
  });

  async function loadData() {
    setLoading(true);
    try {
      const [semesters, escList] = await Promise.all([
        notificationsApi.getSemesters(),
        notificationsApi.getEscalations(),
      ]);
      const active = semesters.find((s) => s.is_active) || semesters[0] || null;
      setSemester(active);
      setEscalations(escList);
    } catch (err) {
      setStatusMsg({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // Initial data load on mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadData();
  }, []);

  async function handleRunCheck(e) {
    e.preventDefault();
    setStatusMsg(null);
    try {
      const payload =
        people.length > 0 && selectedStudentId
          ? { student_id: Number(selectedStudentId) }
          : {
              ...checkForm,
              completed_sessions: Number(checkForm.completed_sessions),
            };
      const res = await notificationsApi.checkCompliance(payload);
      setStatusMsg({ type: 'success', text: res.message });
      setShowCheckForm(false);
      await loadData();
    } catch (err) {
      setStatusMsg({ type: 'error', text: err.message });
    }
  }

  async function handleEscalateToDean() {
    if (!selectedCase) return;
    setStatusMsg(null);
    try {
      await notificationsApi.confirmAndEscalate(selectedCase.id, {
        advisor_notes: advisorNotes,
      });
      setStatusMsg({
        type: 'success',
        text: `Escalation for ${selectedCase.student_name} confirmed and sent to the Dean.`,
      });
      setSelectedCase(null);
      setAdvisorNotes('');
      await loadData();
    } catch (err) {
      setStatusMsg({ type: 'error', text: err.message });
    }
  }

  async function handleResolve() {
    if (!selectedCase) return;
    setStatusMsg(null);
    try {
      await notificationsApi.resolveEscalation(selectedCase.id, {
        advisor_notes: advisorNotes,
      });
      setStatusMsg({
        type: 'success',
        text: `Case for ${selectedCase.student_name} marked as resolved.`,
      });
      setSelectedCase(null);
      setAdvisorNotes('');
      await loadData();
    } catch (err) {
      setStatusMsg({ type: 'error', text: err.message });
    }
  }

  const minSessions = semester?.min_sessions ?? 2;
  const zeroCount = people.filter((p) => (p.count ?? 0) === 0).length;
  const partialCount = people.filter(
    (p) => (p.count ?? 0) > 0 && (p.count ?? 0) < minSessions
  ).length;
  const incompleteCount = zeroCount + partialCount;

  async function handleRemindGroup(filterKey) {
    setRemindingBulk(true);
    setStatusMsg(null);
    try {
      const res = await notificationsApi.remindIncomplete({ filter: filterKey });
      setStatusMsg({ type: 'success', text: res.message });
      setShowRemindMenu(false);
    } catch (err) {
      setStatusMsg({ type: 'error', text: err.message });
    } finally {
      setRemindingBulk(false);
    }
  }

  const deadline = formatDayMonth(semester?.end_date);
  const pendingCount = escalations.filter((e) => e.status === 'PENDING_ADVISOR').length;

  function renderStatusBadge(item) {
    if (item.status === 'PENDING_ADVISOR') {
      return <span className="m4-badge m4-badge-red">Review needed</span>;
    }
    if (item.status === 'SENT_TO_DEAN') {
      return <span className="m4-badge m4-badge-purple">Escalated to Dean</span>;
    }
    return <span className="m4-badge m4-badge-green">Resolved</span>;
  }

  return (
    <div>
      <div className="m4-breadcrumb">Lecturer portal / Mentees</div>
      <div className="m4-header-row">
        <div>
          <h1 className="m4-title">Mentee tracking</h1>
          <p className="m4-subtitle">
            Track the semester&apos;s consultation requirement for each assigned student.
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button
            type="button"
            className="m4-btn m4-btn-secondary"
            disabled={remindingBulk}
            onClick={() => {
              setShowCheckForm(false);
              setShowRemindMenu((v) => !v);
            }}
          >
            {showRemindMenu ? 'Close reminders' : 'Remind students'}
          </button>
          <button
            className="m4-btn"
            onClick={() => {
              setShowRemindMenu(false);
              setShowCheckForm((v) => !v);
            }}
          >
            {showCheckForm ? 'Close check' : 'Check a student'}
          </button>
        </div>
      </div>

      {showRemindMenu && (
        <div className="m4-card">
          <div className="m4-card-header">
            <h2 className="m4-card-title">Who would you like to remind?</h2>
          </div>
          <div className="m4-form" style={{ gap: 12 }}>
            <p className="m4-subtitle" style={{ margin: 0 }}>
              Choose one group below to send a quick in-app and email reminder.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button
                type="button"
                className="m4-btn m4-btn-secondary"
                disabled={remindingBulk || zeroCount === 0}
                onClick={() => handleRemindGroup('zero_only')}
              >
                {remindingBulk ? 'Sending...' : `Haven't met at all (${zeroCount})`}
              </button>
              <button
                type="button"
                className="m4-btn m4-btn-secondary"
                disabled={remindingBulk || partialCount === 0}
                onClick={() => handleRemindGroup('partial_only')}
              >
                {remindingBulk ? 'Sending...' : `Met once, 1 left (${partialCount})`}
              </button>
              <button
                type="button"
                className="m4-btn"
                disabled={remindingBulk || incompleteCount === 0}
                onClick={() => handleRemindGroup('all_incomplete')}
              >
                {remindingBulk ? 'Sending...' : `Everyone not finished (${incompleteCount})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {statusMsg && (
        <div className={`m4-banner m4-banner-${statusMsg.type}`}>{statusMsg.text}</div>
      )}

      <div className="m4-kpi-grid">
        <div className="m4-kpi-card">
          <div className="m4-kpi-label">Minimum consultations</div>
          <div className="m4-kpi-value">{semester?.min_sessions ?? 2}</div>
          <div className="m4-kpi-sub">Per student</div>
        </div>
        <div className="m4-kpi-card">
          <div className="m4-kpi-label">Semester deadline</div>
          <div className="m4-kpi-value">{deadline.main}</div>
          <div className="m4-kpi-sub">{deadline.sub}</div>
        </div>
        <div className="m4-kpi-card">
          <div className="m4-kpi-label">Pending review</div>
          <div className="m4-kpi-value">{pendingCount}</div>
          <div className="m4-kpi-sub">{pendingCount === 1 ? 'Student' : 'Students'}</div>
        </div>
      </div>

      {showCheckForm && (
        <div className="m4-card">
          <div className="m4-card-header">
            <h2 className="m4-card-title">Check Student Compliance</h2>
          </div>
          <form className="m4-form" onSubmit={handleRunCheck}>
            {people.length > 0 ? (
              <div className="m4-field">
                <label>Assigned student</label>
                <select
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  required
                >
                  {people.map((student) => (
                    <option key={student.id} value={student.id}>
                      {student.name} ({student.email}) — {student.count} completed
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="m4-form-grid">
                <div className="m4-field">
                  <label>Student name</label>
                  <input
                    value={checkForm.student_name}
                    onChange={(e) =>
                      setCheckForm({ ...checkForm, student_name: e.target.value })
                    }
                    required
                  />
                </div>
                <div className="m4-field">
                  <label>Student email</label>
                  <input
                    type="email"
                    value={checkForm.student_email}
                    onChange={(e) =>
                      setCheckForm({ ...checkForm, student_email: e.target.value })
                    }
                    required
                  />
                </div>
                <div className="m4-field">
                  <label>Completed sessions</label>
                  <input
                    type="number"
                    min="0"
                    value={checkForm.completed_sessions}
                    onChange={(e) =>
                      setCheckForm({ ...checkForm, completed_sessions: e.target.value })
                    }
                    required
                  />
                </div>
              </div>
            )}
            <div>
              <button type="submit" className="m4-btn">
                Check against active semester
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="m4-card">
        <div className="m4-card-header">
          <h2 className="m4-card-title">Mentee progress</h2>
        </div>
        {loading ? (
          <div className="m4-empty">Loading mentee progress...</div>
        ) : escalations.length === 0 ? (
          <div className="m4-empty">
            No flagged mentees yet. Configure an active semester under Administration
            &rarr; Settings, then click &ldquo;Run compliance check&rdquo;.
          </div>
        ) : (
          <div className="m4-table-wrap">
            <table className="m4-table">
            <thead>
              <tr>
                <th>Student</th>
                <th>Consultations</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {escalations.map((item) => (
                <tr key={item.id}>
                  <td>
                    <div className="m4-cell-strong">{item.student_name}</div>
                    <div className="m4-cell-sub">{item.student_email}</div>
                  </td>
                  <td>
                    {item.completed_sessions} of {item.min_sessions}
                  </td>
                  <td>{renderStatusBadge(item)}</td>
                  <td>
                    <button
                      className="m4-link-btn"
                      onClick={() => {
                        setSelectedCase(item);
                        requestAnimationFrame(() =>
                          document.querySelector('.m4-modal-actions')?.scrollIntoView({ block: 'center' })
                        );
                        setAdvisorNotes(item.advisor_notes || '');
                      }}
                    >
                      {item.status === 'PENDING_ADVISOR'
                        ? 'Review escalation'
                        : 'View progress'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </div>

      {selectedCase && (
        <div className="panel">
          <div className="stack">
            <h3>Review Escalation — {selectedCase.student_name}</h3>
            <p className="m4-subtitle">
              {selectedCase.semester_name} &middot; {selectedCase.completed_sessions} of{' '}
              {selectedCase.min_sessions} compulsory consultations completed.
            </p>
            <div className="m4-field" style={{ marginTop: 16 }}>
              <label>Advisor notes</label>
              <textarea
                rows={3}
                placeholder="Add context before escalating to the Dean or resolving..."
                value={advisorNotes}
                onChange={(e) => setAdvisorNotes(e.target.value)}
              />
            </div>
            <div className="m4-modal-actions">
              <button
                className="m4-btn-secondary"
                onClick={() => setSelectedCase(null)}
              >
                Cancel
              </button>
              <button className="m4-btn-secondary" onClick={handleResolve}>
                Mark resolved
              </button>
              {selectedCase.status === 'PENDING_ADVISOR' && (
                <button className="m4-btn-danger" onClick={handleEscalateToDean}>
                  Confirm &amp; escalate to Dean
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* 4. Administration — Semester Settings Screen */
export function AdminSemesterSettings() {
  const [semesterId, setSemesterId] = useState(null);
  const [form, setForm] = useState({
    semester_name: 'Semester 1 · 2026/2027',
    start_date: '2026-10-12',
    end_date: '2027-01-22',
    min_sessions: 2,
    reminder_deadline: '2027-01-15',
    is_active: true,
  });
  const [statusMsg, setStatusMsg] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    async function loadSemester() {
      try {
        const list = await notificationsApi.getSemesters();
        const active = list.find((s) => s.is_active) || list[0];
        if (active) {
          setSemesterId(active.id);
          setForm({
            semester_name: active.semester_name,
            start_date: active.start_date,
            end_date: active.end_date,
            min_sessions: active.min_sessions,
            reminder_deadline: active.reminder_deadline || '',
            is_active: active.is_active,
          });
        }
      } catch (err) {
        setStatusMsg({ type: 'error', text: err.message });
      }
    }
    loadSemester();
  }, []);

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    const payload = {
      ...form,
      min_sessions: Number(form.min_sessions),
      reminder_deadline: form.reminder_deadline || null,
    };

    try {
      if (semesterId) {
        await notificationsApi.updateSemester(semesterId, payload);
      } else {
        const created = await notificationsApi.createSemester(payload);
        setSemesterId(created.id);
      }
      setStatusMsg({ type: 'success', text: 'Semester settings saved to PostgreSQL.' });
    } catch (err) {
      setStatusMsg({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="m4-breadcrumb">Administration / Settings</div>
      <div className="m4-header-row">
        <div>
          <h1 className="m4-title">Semester settings</h1>
          <p className="m4-subtitle">
            Set semester dates, consultation requirements and reminder deadlines.
          </p>
        </div>
      </div>

      {statusMsg && (
        <div className={`m4-banner m4-banner-${statusMsg.type}`}>{statusMsg.text}</div>
      )}

      <div className="m4-card">
        <div className="m4-card-header">
          <h2 className="m4-card-title">{form.semester_name}</h2>
        </div>
        <form className="m4-form" onSubmit={handleSave}>
          <div className="m4-field">
            <label>Semester name</label>
            <input
              value={form.semester_name}
              onChange={(e) => setForm({ ...form, semester_name: e.target.value })}
              required
            />
          </div>
          <div className="m4-field">
            <label>Semester start</label>
            <input
              type="date"
              value={form.start_date}
              onChange={(e) => setForm({ ...form, start_date: e.target.value })}
              required
            />
          </div>
          <div className="m4-field">
            <label>Semester end</label>
            <input
              type="date"
              value={form.end_date}
              onChange={(e) => setForm({ ...form, end_date: e.target.value })}
              required
            />
          </div>
          <div className="m4-field">
            <label>Minimum consultations per student</label>
            <input
              type="number"
              min="1"
              value={form.min_sessions}
              onChange={(e) => setForm({ ...form, min_sessions: e.target.value })}
              required
            />
          </div>
          <div className="m4-field">
            <label>Reminder deadline</label>
            <input
              type="date"
              value={form.reminder_deadline}
              onChange={(e) => setForm({ ...form, reminder_deadline: e.target.value })}
            />
          </div>
          <div>
            <button type="submit" className="m4-btn" disabled={saving}>
              {saving ? 'Saving...' : 'Save settings'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* 5. Administration — Escalations Queue Screen */
export function AdminEscalations() {
  const [cases, setCases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    notificationsApi
      .getEscalations()
      .then(setCases)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  function getDecisionBadge(status) {
    if (status === 'PENDING_ADMIN') {
      return <span className="m4-badge m4-badge-amber">Advisor confirmed</span>;
    }
    if (status === 'SENT_TO_DEAN') {
      return <span className="m4-badge m4-badge-green">Approved</span>;
    }
    if (status === 'RESOLVED') {
      return <span className="m4-badge m4-badge-purple">Resolved</span>;
    }
    return <span className="m4-badge m4-badge-amber">Pending review</span>;
  }

  function getNoticeBadge(status) {
    if (status === 'PENDING_ADMIN') {
      return <span className="m4-badge m4-badge-amber">Pending admin</span>;
    }
    if (status === 'SENT_TO_DEAN') {
      return <span className="m4-badge m4-badge-green">Sent</span>;
    }
    if (status === 'RESOLVED') {
      return <span className="m4-badge m4-badge-purple">Closed</span>;
    }
    return <span className="m4-badge m4-badge-amber">Pending</span>;
  }

  return (
    <div>
      <div className="m4-breadcrumb">Administration / Escalations</div>
      <div className="m4-header-row">
        <div>
          <h1 className="m4-title">Escalations</h1>
          <p className="m4-subtitle">
            Review consultation cases and check the status of escalation notices.
          </p>
        </div>
      </div>

      {error && <div className="m4-banner m4-banner-error">{error}</div>}

      <div className="m4-card">
        <div className="m4-card-header">
          <h2 className="m4-card-title">Escalation queue</h2>
        </div>
        {loading ? (
          <div className="m4-empty">Loading escalation queue...</div>
        ) : cases.length === 0 ? (
          <div className="m4-empty">No escalation cases recorded yet.</div>
        ) : (
          <div className="m4-table-wrap">
            <table className="m4-table">
            <thead>
              <tr>
                <th>Student</th>
                <th>Advisor decision</th>
                <th>Notice status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {cases.map((item) => (
                <tr key={item.id}>
                  <td>
                    <div className="m4-cell-strong">{item.student_name}</div>
                    <div className="m4-cell-sub">
                      Advisor: {item.advisor_name} &middot; {item.completed_sessions} of{' '}
                      {item.min_sessions} consultations
                    </div>
                  </td>
                  <td>{getDecisionBadge(item.status)}</td>
                  <td>{getNoticeBadge(item.status)}</td>
                  <td>
                    <button className="m4-link-btn" onClick={() => setSelected(item)}>
                      {item.status === 'SENT_TO_DEAN' ? 'View notice' : 'Open case'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </div>

      {selected && (
        <div className="m4-modal-backdrop" onClick={() => setSelected(null)}>
          <div className="m4-modal" onClick={(e) => e.stopPropagation()}>
            <h3>Escalation Case — {selected.student_name}</h3>
            <p className="m4-subtitle">
              {selected.semester_name} &middot; Advisor: {selected.advisor_name} (
              {selected.advisor_email})
            </p>
            <div style={{ marginTop: 14, fontSize: 14, lineHeight: 1.6 }}>
              <div>
                <strong>Consultations completed:</strong> {selected.completed_sessions} of{' '}
                {selected.min_sessions}
              </div>
              <div>
                <strong>Status:</strong> {selected.status}
              </div>
              <div>
                <strong>Advisor notes:</strong>{' '}
                {selected.advisor_notes || 'No advisor notes recorded yet.'}
              </div>
              <div>
                <strong>Last updated:</strong> {formatShortDate(selected.updated_at)}
              </div>
            </div>
            <div className="m4-modal-actions">
              <button className="m4-btn" onClick={() => setSelected(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* Standalone Module 4 Portal Shell (for dev & demo before team router integration) */
export default function Module4App() {
  const [role, setRole] = useState('LECTURER');
  const [page, setPage] = useState('mentees');

  const portalMeta = {
    STUDENT: { label: 'Student portal', initials: 'AR', tabs: [{ id: 'notifications', label: 'Notifications' }] },
    LECTURER: {
      label: 'Lecturer portal',
      initials: 'NN',
      tabs: [
        { id: 'mentees', label: 'Mentees' },
        { id: 'notifications', label: 'Notifications' },
      ],
    },
    ADMIN: {
      label: 'Administration',
      initials: 'AD',
      tabs: [
        { id: 'settings', label: 'Settings' },
        { id: 'escalations', label: 'Escalations' },
      ],
    },
  };

  function switchRole(nextRole) {
    setRole(nextRole);
    setPage(portalMeta[nextRole].tabs[0].id);
  }

  const current = portalMeta[role];

  return (
    <div className="m4-shell">
      <div className="m4-role-bar">
        <span>Module 4 Preview Switcher (before SSO login integration)</span>
        <div className="m4-role-switcher">
          {['STUDENT', 'LECTURER', 'ADMIN'].map((r) => (
            <button
              key={r}
              className={`m4-role-btn ${role === r ? 'active' : ''}`}
              onClick={() => switchRole(r)}
            >
              {portalMeta[r].label}
            </button>
          ))}
        </div>
      </div>

      <header className="m4-topbar">
        <div className="m4-brand">
          <span className="m4-brand-title">MyMentor</span>
          <span className="m4-portal-tag">{current.label}</span>
        </div>
        <nav className="m4-nav">
          {current.tabs.map((tab) => (
            <button
              key={tab.id}
              className={`m4-nav-item ${page === tab.id ? 'active' : ''}`}
              onClick={() => setPage(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </nav>
        <div className="m4-user-area">
          <span>USM Academic Mentoring</span>
          <div className="m4-avatar">{current.initials}</div>
        </div>
      </header>

      <main className="m4-main">
        {role === 'STUDENT' && (
          <NotificationsScreen
            role="STUDENT"
            portalLabel="Student portal"
            subtitle="Keep up with appointment reminders and feedback requests."
          />
        )}
        {role === 'LECTURER' && page === 'mentees' && <LecturerMenteeTracking />}
        {role === 'LECTURER' && page === 'notifications' && (
          <NotificationsScreen
            role="LECTURER"
            portalLabel="Lecturer portal"
            subtitle="See your consultation reminders and mentee follow-up alerts."
            onReviewAlert={() => setPage('mentees')}
          />
        )}
        {role === 'ADMIN' && page === 'settings' && <AdminSemesterSettings />}
        {role === 'ADMIN' && page === 'escalations' && <AdminEscalations />}
      </main>

      <footer className="m4-footer">
        <strong>MyMentor</strong>
        <span>Universiti Sains Malaysia / Academic mentoring</span>
      </footer>
    </div>
  );
}