import { useCallback, useEffect, useRef, useState } from 'react';

import { fetchRecommendations, recordEvent } from '../api/recommendations';
import {
  BACKNAV_THRESHOLD,
  CART_ABANDON_REARM_SEC,
  CONFUSION_COOLDOWN_SEC,
  CONFUSION_MAX_PER_SESSION,
  CONFUSION_WINDOW_SEC,
  REQUIRED_SIGNALS,
} from '../lib/confusionConfig';
import { recall, remember } from '../lib/sessionMemory';

const SIGNAL_EVENT = {
  dwell: 'dwell_timeout',
  back: 'back_navigation',
  abandon: 'cart_abandon',
  revisit: 'category_revisit',
};

function dismissedBefore(key) {
  return key !== null && recall(key) === '1';
}

export function useConfusionSignals({
  sessionId,
  language,
  cart,
  cartCount,
  pathname,
  activeCategory,
  triggerCount,
  lastTriggerAt,
  onEscalate,
}) {
  const [suggestions, setSuggestions] = useState(null);
  const escalateRef = useRef(onEscalate);
  const dismissedKey = sessionId ? `rb99.rec_dismissed.${sessionId}` : null;

  useEffect(() => {
    escalateRef.current = onEscalate;
  }, [onEscalate]);

  const cartRef = useRef(cart);

  useEffect(() => {
    cartRef.current = cart;
  }, [cart]);

  const active = useRef(new Map());
  const backTimes = useRef([]);
  const visited = useRef(new Set());
  const lastCategory = useRef(null);
  const triggers = useRef(0);
  const lastTrigger = useRef(0);
  useEffect(() => {
    triggers.current = triggerCount ?? 0;
    lastTrigger.current = lastTriggerAt ? new Date(lastTriggerAt).getTime() : 0;
  }, [triggerCount, lastTriggerAt]);

  const log = useCallback(
    (payload) => {
      if (!sessionId) {
        return;
      }
      recordEvent(sessionId, payload).catch(() => { });
    },
    [sessionId],
  );

  const evaluate = useCallback(
    (name, detail) => {
      const now = Date.now();
      active.current.set(name, now + CONFUSION_WINDOW_SEC * 1000);
      log({ event_type: SIGNAL_EVENT[name], screen_id: 'menu', ...detail });

      for (const [key, expiry] of active.current) {
        if (expiry <= now) {
          active.current.delete(key);
        }
      }

      if (active.current.size < REQUIRED_SIGNALS) {
        return;
      }
      if (now - lastTrigger.current < CONFUSION_COOLDOWN_SEC * 1000) {
        return;
      }
      if (triggers.current >= CONFUSION_MAX_PER_SESSION) {
        return;
      }

      const firing = [...active.current.keys()];
      active.current.clear();
      triggers.current += 1;
      lastTrigger.current = now;

      fetchRecommendations(sessionId, cartRef.current, language, firing, dismissedBefore(dismissedKey))
        .then((response) => {
          if (response.offer_assistance) {
            escalateRef.current?.();
            return;
          }
          if (response.suggestions.length === 0) {
            return;
          }
          setSuggestions(response.suggestions);
          log({
            event_type: 'recommendation_shown',
            screen_id: 'menu',
            signals: firing,
          });
        })
        .catch(() => { });
    },
    [dismissedKey, language, log, sessionId],
  );

  const recordBack = useCallback(() => {
    const now = Date.now();
    backTimes.current = [...backTimes.current.filter((at) => now - at < CONFUSION_WINDOW_SEC * 1000), now];
    if (backTimes.current.length >= BACKNAV_THRESHOLD) {
      backTimes.current = [];
      evaluate('back', {});
    }
  }, [evaluate]);
  const previousCount = useRef(cartCount);
  const emptiedAt = useRef(null);
  useEffect(() => {
    if (cartCount > previousCount.current) {
      active.current.clear();
      backTimes.current = [];
      emptiedAt.current = null;
    } else if (previousCount.current && !cartCount && pathname.endsWith('/cart')) {
      emptiedAt.current = Date.now();
    }
    previousCount.current = cartCount;
    if (pathname.endsWith('/menu') && emptiedAt.current !== null) {
      if (Date.now() - emptiedAt.current <= CART_ABANDON_REARM_SEC * 1000) evaluate('abandon', {});
      emptiedAt.current = null;
    }
  }, [cartCount, pathname, evaluate]);
  const recordDwell = useCallback((item_id, dwell_seconds) =>
    evaluate('dwell', { item_id, dwell_seconds }), [evaluate]);

  useEffect(() => {
    if (!activeCategory || activeCategory === lastCategory.current) return;
    if (visited.current.has(activeCategory)) evaluate('revisit', {});
    visited.current.add(activeCategory);
    lastCategory.current = activeCategory;
  }, [activeCategory, evaluate]);

  const accept = useCallback(
    (item) => {
      log({ event_type: 'recommendation_accepted', screen_id: 'menu', item_id: item.item_id });
      setSuggestions(null);
    },
    [log],
  );

  const dismiss = useCallback(() => {
    log({ event_type: 'recommendation_dismissed', screen_id: 'menu' });
    setSuggestions(null);
    remember(dismissedKey, '1');
  }, [dismissedKey, log]);

  return { suggestions, recordDwell, recordBack, accept, dismiss };
}