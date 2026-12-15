import { api } from './client';

export const fetchRecommendations = (sessionId, cart, language, signals, for_device_id) =>
  api.post(`/recommendations/${sessionId}`, { cart, language, signals, for_device_id });

export const recordEvent = (sessionId, payload) =>
  api.post(`/analytics/${sessionId}/events`, payload);
