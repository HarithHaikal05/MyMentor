import { apiRequest } from '../../lib/api';

// Relative base so requests flow through the Vite proxy in development and
// same-origin deployment in production.
const API_BASE = '/api/notifications';

function request(path, options = {}) {
  return apiRequest(path, {
    base: API_BASE,
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
}

export const notificationsApi = {
  getSemesters: () => request('/semesters/'),

  createSemester: (payload) =>
    request('/semesters/', { method: 'POST', body: payload }),

  updateSemester: (id, payload) =>
    request(`/semesters/${id}/`, { method: 'PATCH', body: payload }),

  getAlerts: (role) =>
    request(role ? `/alerts/?recipient_role=${encodeURIComponent(role)}` : '/alerts/'),

  getUnreadCount: () => request('/alerts/unread_count/'),

  markAlertRead: (id) =>
    request(`/alerts/${id}/mark_as_read/`, { method: 'POST' }),

  markAllRead: () =>
    request('/alerts/mark_all_as_read/', { method: 'POST' }),

  sendReminder: (payload) =>
    request('/alerts/send_reminder/', { method: 'POST', body: payload }),

  remindIncomplete: (payload = {}) =>
    request('/alerts/remind_incomplete/', { method: 'POST', body: payload }),

  sendBroadcast: (payload) =>
    request('/alerts/broadcast/', { method: 'POST', body: payload }),

  getEscalations: () => request('/escalations/'),

  checkCompliance: (payload) =>
    request('/escalations/check_compliance/', { method: 'POST', body: payload }),

  confirmAndEscalate: (id, payload) =>
    request(`/escalations/${id}/confirm_and_escalate/`, { method: 'POST', body: payload }),

  adminEscalate: (id, payload) =>
    request(`/escalations/${id}/admin_escalate/`, { method: 'POST', body: payload }),

  resolveEscalation: (id, payload) =>
    request(`/escalations/${id}/resolve/`, { method: 'POST', body: payload }),
};
