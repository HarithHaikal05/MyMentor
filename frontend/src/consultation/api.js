export function getCookie(name) {
  const value = `; ${document.cookie}`;
  const parts = value.split(`; ${name}=`);
  if (parts.length === 2) {
    return decodeURIComponent(parts.pop().split(';').shift());
  }
  return '';
}

export async function postConsultationJson(url, payload) {
  return fetch(url, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-CSRFToken': getCookie('csrftoken'),
    },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
}

export function extractApiError(data, fallback) {
  if (!data) return fallback;
  if (typeof data === 'string') return data;
  if (Array.isArray(data) && data.length > 0) return String(data[0]);
  if (data.detail) return String(data.detail);
  if (data.error) return String(data.error);
  if (typeof data === 'object') {
    for (const value of Object.values(data)) {
      if (Array.isArray(value) && value.length > 0) return String(value[0]);
      if (typeof value === 'string' && value.trim()) return value;
    }
  }
  return fallback;
}
