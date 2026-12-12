
const API_BASE = '/api/scheduling';
const AUTH_BASE = '/api/accounts';


// =====================================
// CSRF TOKEN
// =====================================

function getCookie(name) {
  const cookies = document.cookie.split(';');

  for (const cookie of cookies) {
    const value = cookie.trim();

    if (value.startsWith(`${name}=`)) {
      return decodeURIComponent(
        value.substring(name.length + 1)
      );
    }
  }

  return null;
}


// =====================================
// ERROR HANDLING
// =====================================

function getErrorMessage(data) {
  if (typeof data === 'string') {
    return data;
  }

  if (Array.isArray(data)) {
    return data.map(getErrorMessage).join(' ');
  }

  if (data && typeof data === 'object') {
    if (data.detail) {
      return getErrorMessage(data.detail);
    }

    return Object.entries(data)
      .map(([field, message]) => {
        const error = getErrorMessage(message);

        return field === 'non_field_errors'
          ? error
          : `${field}: ${error}`;
      })
      .join(' ');
  }

  return 'Something went wrong.';
}


// =====================================
// BASE API REQUEST
// =====================================

async function request(
  endpoint,
  options = {},
  base = API_BASE
) {
  const method = (
    options.method || 'GET'
  ).toUpperCase();

  const headers = new Headers(
    options.headers || {}
  );

  headers.set('Accept', 'application/json');

  if (options.body !== undefined) {
    headers.set(
      'Content-Type',
      'application/json'
    );
  }

  const unsafeMethods = [
    'POST',
    'PUT',
    'PATCH',
    'DELETE',
  ];

  if (unsafeMethods.includes(method)) {
    const csrfToken = getCookie('csrftoken');

    if (csrfToken) {
      headers.set(
        'X-CSRFToken',
        csrfToken
      );
    }
  }

  let response;

  try {
    response = await fetch(
      `${base}${endpoint}`,
      {
        ...options,
        method,
        headers,
        credentials: 'same-origin',
      }
    );
  } catch {
    throw new Error(
      'Unable to connect to the server. Make sure Django is running.'
    );
  }

  if (response.status === 204) {
    return null;
  }

  const contentType =
    response.headers.get('content-type') || '';

  const isJson = contentType.includes(
    'application/json'
  );

  let data = null;

  if (isJson) {
    data = await response.json();
  }

  if (!response.ok) {
    const error = new Error(
      isJson
        ? getErrorMessage(data)
        : `Request failed (${response.status}).`
    );

    error.status = response.status;
    error.data = data;

    throw error;
  }

  if (!isJson) {
    throw new Error(
      'Unexpected server response. Check the API configuration.'
    );
  }

  return data;
}


// =====================================
// AUTHENTICATION
// =====================================

export async function initializeCsrf() {
  return request('/auth/csrf/', {}, AUTH_BASE);
}


export async function loginUser(
  username,
  password
) {
  await initializeCsrf();

  return request('/auth/login/', {
    method: 'POST',

    body: JSON.stringify({
      username,
      password,
    }),
  }, AUTH_BASE);
}


export async function getCurrentUser() {
  return request('/auth/me/', {}, AUTH_BASE);
}


export async function logoutUser() {
  await initializeCsrf();

  return request('/auth/logout/', {
    method: 'POST',
  }, AUTH_BASE);
}


export async function getAdminOverview() {
  return request('/admin/overview/', {}, AUTH_BASE);
}


export async function assignStudentAdvisor(
  studentId,
  assignedAdvisorId
) {
  await initializeCsrf();

  return request(`/admin/students/${studentId}/advisor/`, {
    method: 'PATCH',

    body: JSON.stringify({
      assigned_advisor_id: assignedAdvisorId,
    }),
  }, AUTH_BASE);
}


// =====================================
// AVAILABILITY
// =====================================

export async function getAvailabilitySlots() {
  const data = await request('/slots/');

  return Array.isArray(data)
    ? data
    : data.results;
}


export async function getAvailabilitySlot(id) {
  return request(`/slots/${id}/`);
}


export async function createAvailability(data) {
  return request('/slots/', {
    method: 'POST',

    body: JSON.stringify({
      date: data.date,
      start_time: data.start_time,
      end_time: data.end_time,
      meeting_format: data.meeting_format,
    }),
  });
}


export async function updateAvailability(
  id,
  data
) {
  return request(`/slots/${id}/`, {
    method: 'PATCH',

    body: JSON.stringify({
      date: data.date,
      start_time: data.start_time,
      end_time: data.end_time,
      meeting_format: data.meeting_format,
    }),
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

  return Array.isArray(data)
    ? data
    : data.results;
}


export async function getAppointment(id) {
  return request(`/appointments/${id}/`);
}


export async function bookAppointment(data) {
  return request('/appointments/', {
    method: 'POST',

    body: JSON.stringify({
      slot: data.slot,
      purpose: data.purpose,
    }),
  });
}


export async function cancelAppointment(
  id,
  reason
) {
  return request(
    `/appointments/${id}/cancel/`,
    {
      method: 'POST',

      body: JSON.stringify({
        cancellation_reason: reason,
      }),
    }
  );
}
