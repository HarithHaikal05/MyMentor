const API_BASE = 'http://127.0.0.1:8000/api/notifications';

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || data.detail || `Request failed (${response.status})`);
  }
  return data;
}

export const notificationsApi = {
  getSemesters: () => request('/semesters/'),
  createSemester: (payload) =>
    request('/semesters/', { method: 'POST', body: JSON.stringify(payload) }),
  updateSemester: (id, payload) =>
    request(`/semesters/${id}/`, { method: 'PATCH', body: JSON.stringify(payload) }),

  getAlerts: (role) =>
    request(role ? `/alerts/?recipient_role=${encodeURIComponent(role)}` : '/alerts/'),
  markAlertRead: (id) =>
    request(`/alerts/${id}/mark_as_read/`, { method: 'POST' }),
  sendReminder: (payload) =>
    request('/alerts/send_reminder/', { method: 'POST', body: JSON.stringify(payload) }),

  getEscalations: () => request('/escalations/'),
  checkCompliance: (payload) =>
    request('/escalations/check_compliance/', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  confirmAndEscalate: (id, payload) =>
    request(`/escalations/${id}/confirm_and_escalate/`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  resolveEscalation: (id, payload) =>
    request(`/escalations/${id}/resolve/`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};