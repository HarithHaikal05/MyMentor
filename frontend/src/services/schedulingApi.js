import { apiRequest } from '../lib/api';
import { clearTabToken, getTabToken, setTabToken } from './tabAuth';

const API_BASE = '/api/scheduling';
const AUTH_BASE = '/api/accounts';

const DOMAIN_FALLBACK = 'usm.my,student.usm.my';

function readSignupDomains() {
  const configured =
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SIGNUP_EMAIL_DOMAINS) ||
    DOMAIN_FALLBACK;

  return configured
    .split(',')
    .map((domain) => domain.trim())
    .filter(Boolean);
}

export const SIGNUP_EMAIL_DOMAINS = readSignupDomains();


// =====================================
// BASE API REQUEST
// =====================================

function request(endpoint, options = {}, base = API_BASE) {
  return apiRequest(endpoint, { ...options, base });
}


// =====================================
// AUTHENTICATION
// =====================================

export async function initializeCsrf() {
  return request('/auth/csrf/', {}, AUTH_BASE);
}


async function safeJsonCall(endpoint, options = {}) {
  await initializeCsrf();
  return request(endpoint, options, AUTH_BASE);
}


export async function loginUser(username, password, expectedRole = null) {
  const body = { username, password };
  if (expectedRole) {
    body.expected_role = expectedRole;
  }

  const data = await safeJsonCall('/auth/login/', {
    method: 'POST',
    body,
  });

  if (data && data.auth_token) {
    setTabToken(data.auth_token);
  }

  return data;
}


export async function getCurrentUser() {
  if (!getTabToken()) {
    return null;
  }

  try {
    return await request('/auth/me/', {}, AUTH_BASE);
  } catch (err) {
    if (err.status === 401 || err.status === 403) {
      clearTabToken();
    }
    throw err;
  }
}


export async function logoutUser() {
  await initializeCsrf();

  try {
    return await request('/auth/logout/', {
      method: 'POST',
    }, AUTH_BASE);
  } finally {
    clearTabToken();
  }
}


export async function signUp(payload) {
  return safeJsonCall('/auth/signup/', {
    method: 'POST',
    body: payload,
  });
}


export async function verifyEmail(token) {
  return safeJsonCall('/auth/verify-email/', {
    method: 'POST',
    body: { token },
  });
}


export async function resendVerificationEmail(email) {
  return safeJsonCall('/auth/resend-verification/', {
    method: 'POST',
    body: { email },
  });
}


export async function requestPasswordReset(email) {
  return safeJsonCall('/auth/password-reset/', {
    method: 'POST',
    body: { email },
  });
}


export async function confirmPasswordReset(payload) {
  return safeJsonCall('/auth/password-reset/confirm/', {
    method: 'POST',
    body: payload,
  });
}


export async function changePassword(payload) {
  return safeJsonCall('/auth/change-password/', {
    method: 'POST',
    body: payload,
  });
}


export async function getAdminOverview() {
  return request('/admin/overview/', {}, AUTH_BASE);
}


export async function assignStudentAdvisor(studentId, assignedAdvisorId) {
  await initializeCsrf();

  return request(`/admin/students/${studentId}/advisor/`, {
    method: 'PATCH',
    body: { assigned_advisor_id: assignedAdvisorId },
  }, AUTH_BASE);
}


export async function approveStudentAccount(studentId) {
  await initializeCsrf();

  return request(`/admin/students/${studentId}/verify/`, {
    method: 'POST',
  }, AUTH_BASE);
}


// =====================================
// AVAILABILITY
// =====================================

export async function getAvailabilitySlots() {
  const data = await request('/slots/');

  return Array.isArray(data) ? data : data.results;
}


export async function getAvailabilitySlot(id) {
  return request(`/slots/${id}/`);
}


export async function createAvailability(data) {
  return request('/slots/', {
    method: 'POST',
    body: {
      date: data.date,
      start_time: data.start_time,
      end_time: data.end_time,
      meeting_format: data.meeting_format,
      venue: data.venue,
    },
  });
}


export async function updateAvailability(id, data) {
  return request(`/slots/${id}/`, {
    method: 'PATCH',
    body: {
      date: data.date,
      start_time: data.start_time,
      end_time: data.end_time,
      meeting_format: data.meeting_format,
      venue: data.venue,
    },
  });
}


export async function removeAvailability(id) {
  return request(`/slots/${id}/`, {
    method: 'DELETE',
  });
}


// =====================================
// APPOINTMENTS
// =====================================

export async function getAppointments() {
  const data = await request('/appointments/');

  return Array.isArray(data) ? data : data.results;
}


export async function getAppointment(id) {
  return request(`/appointments/${id}/`);
}


export async function bookAppointment(data) {
  return request('/appointments/', {
    method: 'POST',
    body: {
      slot: data.slot,
      purpose: data.purpose,
    },
  });
}


export async function cancelAppointment(id, reason) {
  return request(`/appointments/${id}/cancel/`, {
    method: 'POST',
    body: { cancellation_reason: reason },
  });
}
