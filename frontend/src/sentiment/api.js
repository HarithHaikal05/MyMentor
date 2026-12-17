import { extractApiError, getCookie } from '../consultation/api';

async function parseJsonResponse(res, fallbackMessage) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(extractApiError(data, fallbackMessage));
  }
  return data;
}

export async function getSentimentOverview() {
  const res = await fetch('/api/sentiment/overview/', {
    headers: { Accept: 'application/json' },
    credentials: 'include',
  });
  return parseJsonResponse(res, 'Unable to load sentiment overview.');
}

export async function analyzeConsultationSentiment(appointmentId) {
  const res = await fetch(`/api/sentiment/consultations/${appointmentId}/analyze/`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-CSRFToken': getCookie('csrftoken'),
    },
    credentials: 'include',
    body: JSON.stringify({}),
  });
  return parseJsonResponse(res, 'Unable to run sentiment analysis.');
}
