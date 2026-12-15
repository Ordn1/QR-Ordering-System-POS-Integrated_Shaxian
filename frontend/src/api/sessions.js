import { api } from './client';

export const openSession = (qrToken, deviceToken, mode = 'auto') =>
  api.post('/sessions', { qr_token: qrToken, device_token: deviceToken ?? null, mode });

export const readSession = (sessionId) => api.get(`/sessions/${sessionId}`);

export const declarePriority = (sessionId, status, details) =>
  api.patch(`/sessions/${sessionId}/declaration`, { declared_priority_status: status, ...details });

export const savePreferences = (sessionId, preferences) =>
  api.patch(`/sessions/${sessionId}/preferences`, preferences);

export const updateDeviceProfile = (sessionId, displayName) =>
  api.patch(`/sessions/${sessionId}/device`, { display_name: displayName || null });

export const removeSessionDevice = (sessionId, targetDeviceId) =>
  api.delete(`/sessions/${sessionId}/devices/${targetDeviceId}`);

export const fetchTableCart = (sessionId, language = 'en') =>
  api.get(`/sessions/${sessionId}/cart?language=${encodeURIComponent(language)}`);

// Serialize edits from this phone. Reject stale tabs instead of overwriting a newer draft.
let draft;
export function restoreDraft(id, cart, lines) {
  draft = { id, version: cart.draft_version, saved: JSON.stringify(lines), tail: Promise.resolve() };
}
export function syncDeviceCart(id, items, language = 'en') {
  const current = draft;
  const key = JSON.stringify(items);
  current.tail = current.tail.catch(() => {}).then(async () => {
    if (current !== draft || current.id !== id || current.saved === key) return;
    const cart = await api.patch(`/sessions/${id}/cart`, {
      items, language, draft_version: current.version,
    });
    current.saved = key;
    current.version = cart.draft_version;
  });
  return current.tail;
}

export const cancelAssistance = (id, request) =>
  api.delete(`/sessions/${id}/assistance/${request}`);

export const requestAssistance = (sessionId, reason = 'asked', txn_id) =>
  api.post(`/sessions/${sessionId}/assistance`, { reason, txn_id });

export const readAssistance = (sessionId) => api.get(`/sessions/${sessionId}/assistance`);

export const addCompanion = (sessionId, companion) =>
  api.post(`/sessions/${sessionId}/companions`, companion);

export const removeCompanion = (sessionId, companionId) =>
  api.delete(`/sessions/${sessionId}/companions/${companionId}`);
