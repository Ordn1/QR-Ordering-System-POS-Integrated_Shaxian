import { create } from 'zustand';

import { setDeviceToken } from '../api/client';
import * as sessionApi from '../api/sessions';
import i18n from '../lib/i18n';
import { cartPayload, useCartStore } from './cartStore';
import { toast } from './toastStore';
import { useUiStore } from './uiStore';

const STORAGE_KEY = 'rb99.devices';

let writing = 0;
let preferences = Promise.resolve();
function save(id, payload) {
  writing++;
  preferences = preferences.catch(() => {}).then(() => sessionApi.savePreferences(id, payload))
    .finally(() => { writing--; });
  return preferences;
}

let inflightPromise = null;
let inflightKey = null;

function remember(qrToken, deviceToken) {
  let map = {};
  try {
    map = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch { /* Replace an unreadable device map if storage is available. */ }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...map, [qrToken]: deviceToken }));
  } catch { /* The device can still use the open table in this tab. */ }
}

function recall(qrToken) {
  try {
    const map = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (map && map[qrToken]) {
      return map[qrToken];
    }
  } catch { /* Storage may be unavailable on this phone. */ }

  try {
    const legacy = JSON.parse(localStorage.getItem('rb99.device'));
    if (legacy?.qrToken === qrToken && legacy?.deviceToken) {
      remember(qrToken, legacy.deviceToken);
      return legacy.deviceToken;
    }
  } catch { /* Storage may be unavailable on this phone. */ }

  return null;
}

function displayOf(session) {
  return {
    easier: Boolean(session.easier),
    menuSize: session.menu_size ?? 'grid',
    highContrast: Boolean(session.is_high_contrast),
    steadyTaps: Boolean(session.has_steady_taps),
  };
}

const DISPLAY_FIELDS = {
  easier: 'easier',
  menuSize: 'menu_size',
  highContrast: 'is_high_contrast',
  steadyTaps: 'has_steady_taps',
};

function applySession(session, { animate = true } = {}) {
  setDeviceToken(session.device_token);
  useCartStore
    .getState()
    .retainFor(new Set((session.companions ?? []).map((person) => person.device_id)));
  useUiStore.getState().setDisplay(displayOf(session), { animate });
  useUiStore.getState().setLanguage(session.language_used);
  i18n.changeLanguage(session.language_used);
}

export const useSessionStore = create((set, get) => ({
  session: null,
  qrToken: null,
  openError: null,
  status: 'idle',

  open: async (qrToken, resume = false) => {
    if (inflightPromise && inflightKey === qrToken) {
      return inflightPromise;
    }

    const previous = get().qrToken === qrToken ? get().session : null;
    const remembered = previous?.device_token ?? recall(qrToken);
    const tokenToUse = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(remembered)
      ? remembered : null;

    set({ qrToken, session: null, status: 'opening', openError: null });
    inflightKey = qrToken;
    const request = sessionApi
      .openSession(qrToken, tokenToUse, resume ? 'resume' : 'auto')
      .then(async (result) => {
        if (inflightPromise !== request) return result;
        remember(qrToken, result.device_token);
        setDeviceToken(result.device_token);

        if (result.session_id) {
          const cart = await sessionApi.fetchTableCart(result.session_id, result.language_used)
            .catch((error) => { error.restoring = true; throw error; });
          if (inflightPromise !== request) return result;
          const lines = cart.active_txn_id ? [] : cart.shares
            .filter((share) => share.is_me || share.managed_by_me)
            .flatMap((share) => share.lines.map((line) => ({
              ...line,
              price: line.unit_price,
              for_device_id: share.is_me ? null : share.device_id,
            })));
          sessionApi.restoreDraft(result.session_id, cart, cartPayload(lines));
          useCartStore.setState({ lines, orderingFor: result.active_recipient ?? null });
        }

        applySession(result, { animate: false });
        set({ session: result, status: 'ready' });
        return result;
      })
      .catch((error) => {
        if (inflightPromise === request) set({ status: 'failed', openError: error });
        throw error;
      })
      .finally(() => {
        if (inflightPromise === request) {
          inflightPromise = null;
          inflightKey = null;
        }
      });

    inflightPromise = request;
    return request;
  },

  refresh: async () => {
    const current = get().session;
    if (!current) {
      return null;
    }
    try {
      const next = await sessionApi.readSession(current.session_id);
      if (get().session !== current || writing) return get().session;
      if (current.is_host && next.device_count > current.device_count) {
        toast.info(
          i18n.t('group.deviceJoinedToast', {
            count: next.device_count,
          }),
        );
      }
      applySession(next);
      set({ session: next });
      return next;
    } catch (error) {
      if ([401, 403].includes(error.status) && get().session?.session_id === current.session_id) {
        set({ session: null, status: 'failed', openError: error });
      }
      return null;
    }
  },

  declare: async (status, details = {}) => {
    const session = await sessionApi.declarePriority(
      get().session.session_id,
      status,
      details,
    );
    applySession(session);
    set({ session });
    return session;
  },

  setLanguage: async (language) => {
    i18n.changeLanguage(language);
    useUiStore.getState().setLanguage(language);
    const current = get().session;
    if (!current) {
      return;
    }
    try {
      const session = await save(current.session_id, { language_used: language });
      if (session.device_id === get().session?.device_id) set({ session });
    } catch (error) {
      applySession(get().session);
      throw error;
    }
  },

  setDisplay: async (changes, source = 'button') => {
    const current = get().session;
    useUiStore.getState().setDisplay(changes, { animate: true });
    if (!current) {
      return null;
    }
    const payload = { source };
    for (const [key, field] of Object.entries(DISPLAY_FIELDS)) {
      if (key in changes) {
        payload[field] = changes[key];
      }
    }
    try {
      const session = await save(current.session_id, payload);
      if (session.device_id === get().session?.device_id) set({ session });
      return session;
    } catch (error) {
      useUiStore.getState().setDisplay(displayOf(current), { animate: true });
      throw error;
    }
  },

  selectRecipient: async (id) => {
    const current = get().session;
    const session = await save(current.session_id, { active_recipient: id });
    if (get().session?.device_id !== session.device_id) return;
    useCartStore.getState().setOrderingFor(id);
    set({ session });
  },

  addCompanion: async (displayName) => {
    const session = await sessionApi.addCompanion(get().session.session_id, {
      display_name: displayName,
    });
    applySession(session);
    set({ session });
    return session;
  },

  removeCompanion: async (companionId) => {
    const session = await sessionApi.removeCompanion(get().session.session_id, companionId);
    applySession(session);
    set({ session });
    return session;
  },

  setDisplayName: async (displayName) => {
    const current = get().session;
    if (!current) {
      return null;
    }
    const session = await sessionApi.updateDeviceProfile(
      current.session_id,
      displayName,
    );
    applySession(session);
    set({ session });
    return session;
  },

  removeDevice: async (targetDeviceId) => {
    const current = get().session;
    if (!current) {
      return null;
    }
    const session = await sessionApi.removeSessionDevice(
      current.session_id,
      targetDeviceId,
    );
    applySession(session);
    set({ session });
    return session;
  },
}));