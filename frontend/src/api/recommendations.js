import { api } from './client';

export const fetchRecommendations = (sessionId, cart, language, signals, dismissed) =>
  api.post(`/recommendations/${sessionId}`, { cart, language, signals, dismissed });

export const recordEvent = (sessionId, payload) =>
  api.post(`/analytics/${sessionId}/events`, payload);
