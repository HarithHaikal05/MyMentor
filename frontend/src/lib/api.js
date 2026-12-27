// Shared fetch helper for every MyMentor API call. It centralises CSRF
// handling, JSON parsing, and converts server responses into a consistent
// error object: { message, status, code, fields, data }.

export function getCookie(name) {
  const cookies = document.cookie.split(';');

  for (const cookie of cookies) {
    const value = cookie.trim();

    if (value.startsWith(`${name}=`)) {
      return decodeURIComponent(value.substring(name.length + 1));
    }
  }

  return '';
}

function messageFromValue(value) {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) {
    return value
      .map(messageFromValue)
      .filter(Boolean)
      .join(' ');
  }
  if (typeof value === 'object') {
    if (value.detail) return messageFromValue(value.detail);
    return Object.entries(value)
      .map(([field, item]) => {
        const message = messageFromValue(item);
        if (!message) return '';
        return field === 'non_field_errors' ? message : `${field}: ${message}`;
      })
      .filter(Boolean)
      .join(' ');
  }
  return String(value);
}

// Turn the normalised `{ fields: { ... } }` payload into a flat map of
// field name to the first readable message. Falls back to the legacy DRF
// shape so older endpoints keep working.
export function extractFieldErrors(data) {
  const result = {};

  if (data && typeof data === 'object' && data.fields && typeof data.fields === 'object') {
    for (const [key, value] of Object.entries(data.fields)) {
      const message = messageFromValue(value);
      if (message) result[key] = message;
    }
    return result;
  }

  if (data && typeof data === 'object') {
    for (const [key, value] of Object.entries(data)) {
      if (key === 'detail' || key === 'code') continue;
      if (Array.isArray(value) || typeof value === 'string') {
        const message = messageFromValue(value);
        if (message) result[key === 'non_field_errors' ? '_form' : key] = message;
      }
    }
  }

  return result;
}

export function getErrorMessage(data, fallback = 'Something went wrong. Please try again.') {
  if (!data) return fallback;
  if (typeof data === 'string') return data;
  if (typeof data === 'object' && data.detail) {
    return messageFromValue(data.detail) || fallback;
  }
  return messageFromValue(data) || fallback;
}

export async function apiRequest(path, options = {}) {
  const {
    base = '',
    method = 'GET',
    body,
    headers: extraHeaders,
    ...rest
  } = options;

  const upperMethod = method.toUpperCase();
  const headers = new Headers(extraHeaders || {});
  headers.set('Accept', 'application/json');

  let payload;

  if (body !== undefined && body !== null) {
    headers.set('Content-Type', 'application/json');
    payload = typeof body === 'string' ? body : JSON.stringify(body);
  }

  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(upperMethod)) {
    const csrfToken = getCookie('csrftoken');
    if (csrfToken) headers.set('X-CSRFToken', csrfToken);
  }

  let response;

  try {
    response = await fetch(`${base}${path}`, {
      ...rest,
      method: upperMethod,
      headers,
      body: payload,
      credentials: 'same-origin',
    });
  } catch {
    const error = new Error(
      'Unable to connect to the server. Please check your connection and try again.',
    );
    error.status = 0;
    error.code = 'network_error';
    error.fields = {};
    throw error;
  }

  if (response.status === 204) return null;

  const contentType = response.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  let data = null;

  if (isJson) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const error = new Error(
      getErrorMessage(data, `Request failed (${response.status}).`),
    );
    error.status = response.status;
    error.code = data && data.code ? data.code : 'error';
    error.fields = extractFieldErrors(data);
    error.data = data;
    throw error;
  }

  return data;
}
