import { useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { isPending } from '../api/client';
import { fetchRecommendations, recordEvent } from '../api/recommendations';
import AssistOffer from '../components/customer/AssistOffer';
import { eligible, nearest } from '../lib/assistance';
import { History, priority, rules } from '../lib/guidance';
import { useSessionStore } from '../store/sessionStore';
import { useToastStore, toast } from '../store/toastStore';
import { MENU_SIZES, useUiStore } from '../store/uiStore';

const controlSelector = 'button, a[href], input, select, textarea, summary, label';
const foodRule = rules['3.3F'];
const accessRule = rules['3.9B'];
const editing = () => document.activeElement?.matches('input,textarea,select,[contenteditable="true"]');
const busy = () => document.hidden || isPending() || editing() ||
  document.querySelector('.customer-shell :is([role="alert"],[aria-busy="true"],.is-loading)') ||
  useToastStore.getState().toasts.some(t => t.type === 'error');

function targetFor(rule, state) {
  const get = sel => [...document.querySelectorAll(sel)].find(eligible);
  if (rule === 'fallback') return state.control;
  if (rule === '3.4C') return get('[data-row="' + state.row + '"][data-qty="1"] .remove-btn');
  if (rule === '3.3A' && state.dish?.is_available)
    return get('[role="dialog"] [data-action="add"][data-dish="' + state.dish.item_id + '"]');
  if (rule === '3.5B') return get('[role="dialog"] [data-action="back"]');
  if (rule === '3.6A') return state.screen === 'cart' ? get('[data-action="edit"]') : get('[data-action="cart"]');
  if (rule === '3.6C') return get('[data-action="payment"] button[aria-pressed="true"]');
  if (rule === '3.2A') return get('.menu-category-tab[aria-selected="true"]') || get('button[data-action="categories"]');
  const action = rule === '3.4E' && state.screen === 'checkout' ? 'place' : rules[rule].target;
  return get('[data-action="' + action + '"]');
}

function createController(props, update) {
  const history = new History();
  const key = 'rb99.guidance.' + props.session.device_id;
  let saved;
  try { saved = JSON.parse(sessionStorage.getItem(key)); } catch { /* memory only */ }
  history.silent = new Set(saved?.silent);
  history.declined = new Set(saved?.declined);
  history.triggers = props.session.trigger_count;
  history.cooldown = Math.max(0, Date.parse(props.session.last_trigger_at || 0) + foodRule.cooldown - Date.now());
  const state = {
    ...props, history, dwell: new Map(), hidden: props.session.food_hidden || saved?.hidden,
    prompt: null, offer: null, food: null, undo: null, epoch: 0,
    savedUndo(kind, previous) { state.undo = { kind, previous }; },
    hide() { state.hidden = true; state.save(); state.clear(); },
    save() {
      try {
        sessionStorage.setItem(key, JSON.stringify({ silent: [...history.silent],
          declined: [...history.declined], hidden: state.hidden }));
      } catch { /* Storage is optional. */ }
    },
    emit(event_type, detail = {}) {
      recordEvent(state.session.session_id, { event_type, screen_id: state.dish ? 'dish' : state.screen, ...detail }).catch(() => {});
    },
    clear() {
      state.prompt?.target.classList.remove('guide-outline');
      state.prompt = null;
      state.offer = null;
      state.undo = null;
      state.food = null;
      state.row = state.control = null;
      state.acceptedHelp = null;
      state.epoch++;
      state.dwell.clear();
      update();
    },
    action(kind, id, previous) {
      if (kind === 'help') {
        state.emit('help_requested');
        history.progress();
        state.clear();
        state.acceptedHelp = history.now;
        return;
      }
      if (kind === 'add' || kind === 'place') history.reset();
      if (kind === 'browse') {
        state.manualBrowse = true;
        history.reset();
      }
      if (kind === 'language') {
        state.languages ??= new Set([previous]);
        if (state.languages.has(id)) history.note('language', state.screen);
        state.languages.add(id);
      }
      if (kind === 'category') {
        if (history.visited.has(id)) history.note('return', id);
        history.category(id, previous);
      }
      if (kind === 'method' && id !== state.method) {
        if (state.methods?.includes(id)) history.note('method');
        state.methods = [...(state.methods || [state.method]), id];
        history.events = history.events.filter(e => e.kind !== 'round');
      }
      if (kind === 'open' || kind === 'back' || kind === 'recipient') history.note(kind, id);
      if (kind === 'back') history.signal('back');
      history.progress();
      state.clear();
    },
    offerAccess(kind) {
      if (history.declined.has(kind) || state.offer || state.undo || state.blocked || state.panel || busy()) return;
      if (kind === 'display' && state.display.menuSize === 'large') return;
      if (kind === 'taps' && state.display.steadyTaps) return;
      state.clear();
      state.offer = { kind };
      state.emit('assist_offered', { offer: kind });
      update();
    },
    async lookup() {
      const { epoch, orderingFor, session, lines } = state;
      const cart = lines.filter(l => l.for_device_id === orderingFor).map(l => l.item_id);
      state.requesting = true;
      try {
        const result = await fetchRecommendations(session.session_id, cart, state.language, [...history.food.keys()], orderingFor);
        if (!result.offer_id) { history.reset(); return; }
        history.accepted();
        state.dwell.clear();
        if (state.disposed || epoch !== state.epoch || state.screen !== 'menu' || state.dish || state.panel ||
            state.hidden || state.blocked || busy() || state.orderingFor !== orderingFor || lines !== state.lines) return;
        const ids = result.suggestions.filter(i => !lines.some(l => l.item_id === i) &&
          state.catalog.items.some(item => item.item_id === i && item.is_available));
        if (cart.length && !ids.length) return;
        state.food = { ...result, suggestions: ids, cart };
        update();
      } catch { history.reset(); }
      finally { state.requesting = false; }
    },
  };
  return state;
}

function observe(state, update) {
  state.disposed = false;
  const h = state.history;
  const listeners = [];
  function listen(node, name, handler) {
    if (!node) return;
    node.addEventListener(name, handler, true);
    listeners.push(() => node.removeEventListener(name, handler, true));
  }
  const checks = new Set();
  // Only navigation and Add actions with an observable expected transition qualify.
  // The same enabled control must still be unchanged after dispatch. Never score quantity taps.
  function checkTransition(button) {
    const epoch = state.epoch;
    const start = location.href;
    const timer = setTimeout(() => {
      checks.delete(timer);
      if (state.disposed || state.epoch !== epoch || start !== location.href ||
          paused() || !eligible(button) || useToastStore.getState().toasts.length) return;
      h.note('failed', button);
      state.control = button;
    }, 500);
    checks.add(timer);
  }
  let pointer;
  let zoomStart;
  let zoomDone = false;
  let lastTime = performance.now();
  let direction = 0;
  let y = scrollY;
  let left = 0;
  let horizontal = 0;
  function paused() {
    return busy() || state.blocked || state.panel || state.session.ended ||
      document.querySelector('.dish-help[open], .ticket-shares[disabled]') ||
      (!state.dish && document.querySelector('[role="dialog"]'));
  }
  function tick() {
    const now = performance.now();
    const elapsed = Math.min(500, now - lastTime);
    lastTime = now;
    if (paused()) {
      zoomStart = null;
      const problem = state.blocked || state.panel || useToastStore.getState().toasts.some(t => t.type === 'error');
      if ((state.prompt || state.food || state.offer) && problem && !state.requesting) state.clear();
      return;
    }
    h.tick(elapsed);
    if (window.visualViewport?.scale > accessRule.scale) {
      zoomStart ??= h.now;
      if (!zoomDone && h.now - zoomStart >= accessRule.zoom) {
        zoomDone = true;
        state.offerAccess('display');
      }
    } else { zoomDone = false; zoomStart = null; }
    if (state.offer || state.undo || state.food && document.activeElement?.closest('.food-help')) return;
    const valid = state.lines.length > 0 && !document.querySelector('.cart-line [role="alert"]');
    const rule = h.cue({ screen: state.screen, dish: state.dish?.item_id, valid,
      row: state.row, control: state.control, category: state.activeCategory || state.catalog.categories[0]?.cat_id });
    if (state.prompt) {
      if (!eligible(state.prompt.target)) state.clear();
      else if (!state.prompt.inline && h.now - state.prompt.at >= 4000 && h.events.some(e => e.at >= state.prompt.at && e.kind === 'ineffective')) {
        state.prompt.inline = true;
        update();
      }
      return;
    }
    if (rule) {
      const target = targetFor(rule, state);
      const rule_id = rule === 'fallback' ? '3.10F' : rule;
      if (state.trigger !== rule_id) {
        state.emit('nav_triggered', { rule_id });
        state.trigger = rule_id;
      }
      if (eligible(target)) {
        state.food = null;
        state.prompt = { rule, rule_id, target, at: h.now, inline: false };
        target.classList.add('guide-outline');
        state.emit('nav_shown', { rule_id });
        update();
      }
      return;
    }
    if (state.screen !== 'menu' || state.dish || (state.manualBrowse && !state.lines.length) || state.hidden || state.food || state.requesting ||
        state.session.food_hidden || !state.catalog.items.length || h.now < h.cooldown || h.triggers >= foodRule.max) return;
    for (const card of document.querySelectorAll('.menu-card[data-item-id]')) {
      const r = card.getBoundingClientRect();
      const visible = Math.max(0, Math.min(innerHeight,r.bottom) - Math.max(0,r.top)) *
        Math.max(0, Math.min(innerWidth,r.right) - Math.max(0,r.left));
      if (!r.width || visible < r.width * r.height * foodRule.visible || !card.querySelector('.menu-card-add')) {
        state.dwell.delete(card);
      } else {
        if (!state.dwell.has(card)) state.dwell.set(card, h.now);
        if (h.now - state.dwell.get(card) >= foodRule.dwell) {
          h.signal('dwell');
          state.dwell.set(card, Infinity);
        }
      }
    }
    if (h.food.size >= foodRule.count) state.lookup();
  }
  const timer = setInterval(tick, 200);
  listen(document, 'visibilitychange', () => { lastTime = performance.now(); zoomStart = null; pointer = null; });
  listen(document, 'pointerdown', e => {
    pointer = e.isPrimary && !paused() ? { x: e.clientX, y: e.clientY, target: e.target, id: e.pointerId } : null;
  });
  listen(document, 'pointercancel', () => { pointer = null; });
  listen(document, 'pointermove', e => {
    if (pointer && Math.hypot(e.clientX-pointer.x, e.clientY-pointer.y) > 8) pointer.drag = true;
  });
  listen(document, 'pointerup', e => {
    const start = pointer;
    pointer = null;
    if (!start || start.id !== e.pointerId || paused()) return;
    const node = start.target;
    const row = node.closest('[data-row][data-qty="1"]');
    if (start.drag) {
      if (row && Math.abs(start.x-e.clientX) > 36 && Math.abs(start.y-e.clientY) < 15) {
        state.row = row.dataset.row;
        h.note('swipe', state.row);
      }
      return;
    }
    if (node.closest(controlSelector)) return;
    const near = nearest(e.clientX, e.clientY, accessRule.distance);
    if (near) {
      if (h.miss(near)) state.offerAccess('taps');
      return;
    }
    h.note('ineffective');
    if (state.prompt) {
      state.prompt.inline = true;
      update();
    }
    if (state.acceptedHelp != null && h.now - state.acceptedHelp <= rules['3.10F'].ms &&
        h.count('ineffective', rules['3.10F'].ms) >= rules['3.10F'].count && !state.activeCall) state.offerAccess('crew');
    if (node.closest('.item-detail-price,.menu-card-price')) h.note('price', state.dish?.item_id || node.closest('[data-item-id]')?.dataset.itemId);
    if (state.dish && node.closest('.item-detail-title,.modal-title')) h.note('heading',state.dish.item_id);
    // The visible menu headings: the restaurant name and Popular picks (3.2B).
    if (node.closest('.visit-brand-name,.popular-title')) h.note('menuTitle',state.activeCategory || state.catalog.categories[0]?.cat_id);
    if (node.closest('.checkout-card')) h.note('summary');
    if (node.closest('.split-share-total,.split-total-row')) h.note('amount');
    if (node.closest('[data-subtotal]')) h.note('subtotal');
  });
  listen(document, 'click', e => {
    const button = e.target.closest(controlSelector);
    if (!button || button.disabled || button.closest('.guide-tip,.assist-offer,.food-help')) return;
    h.misses.delete(button);
    const track = button.matches('button[data-action],a[data-action]') &&
      !button.matches('[aria-current],.active') && button.getAttribute('href') !== location.pathname &&
      !paused() && eligible(button);
    if (state.prompt || state.offer) state.clear();
    if (!button.closest('.guide-help, .help-actions, [role=dialog] [data-modal-cancel]')) state.acceptedHelp = null;
    if (track) checkTransition(button);
    else h.progress();
    state.trigger = null;
  });
  listen(document, 'scroll', e => {
    pointer = null;
    if (paused()) return;
    const strip = e.target;
    if (strip.matches?.('.menu-category-tabs') && strip.scrollWidth > strip.clientWidth) {
      const next = Math.sign(strip.scrollLeft - left);
      if (next === -1 && horizontal === 1) h.note('turn');
      left = strip.scrollLeft;
      horizontal = next;
    } else if (e.target === document && Math.abs(scrollY-y) > 5) {
      const next = Math.sign(scrollY - y);
      if (direction && next !== direction) h.note('reverse');
      direction = next;
      y = scrollY;
    }
  });
  return () => {
    state.disposed = true;
    clearInterval(timer);
    checks.forEach(clearTimeout);
    listeners.forEach(fn => fn());
    state.prompt?.target.classList.remove('guide-outline');
  };
}

function syncContext(state, props, display, language) {
    const h = state.history;
    const changed = props.screen !== state.screen;
    if (props.orderingFor !== state.orderingFor) {
      const retained = h.events.filter(e => ['recipient','open'].includes(e.kind));
      h.reset();
      h.events = retained;
    }
    const basketChanged = state.lines.length !== props.lines.length || props.lines.some((line, index) => {
      const old = state.lines[index];
      return old.item_id !== line.item_id || old.quantity !== line.quantity || old.for_device_id !== line.for_device_id;
    });
    if (basketChanged) {
      state.manualBrowse = false;
      h.reset();
      if (state.lines.length && !props.lines.length && props.screen === 'cart') h.abandoned = h.now;
    }
    if (changed) {
      state.manualBrowse = false;
      if (props.screen === 'split') h.note('split');
      if (props.screen === 'cart' && state.screen === 'checkout') h.note('round');
      if (props.screen === 'menu' && ['cart','split'].includes(state.screen)) {
        if (h.abandoned != null && h.now - h.abandoned <= foodRule.abandon) h.signal('abandon');
        else { h.note('back', state.screen); h.signal('back'); }
        h.abandoned = null;
      }
      if (['checkout','status','receipt'].includes(props.screen)) { h.food.clear(); h.abandoned = null; }
    }
    if (changed || state.lines !== props.lines || props.panel !== state.panel || props.dish?.item_id !== state.dish?.item_id ||
        state.orderingFor !== props.orderingFor || props.blocked !== state.blocked || state.activeCategory !== props.activeCategory) {
      h.progress();
      state.trigger = null;
      const help = state.acceptedHelp;
      state.clear();
      if (state.panel === 'help' || props.panel === 'help') state.acceptedHelp = help;
    }
    Object.assign(state, props, { display, language });
}

export function useAssistance(props) {
  const { t, i18n } = useTranslation();
  const display = useUiStore(s => s.display);
  const [, render] = useState(0);
  const [state] = useState(() => createController(props, () => render(n => n+1)));
  useLayoutEffect(() => syncContext(state, props, display, i18n.language));
  useEffect(() => observe(state, () => render(n => n+1)), [state]);
  const { history: h, prompt, undo, offer, food } = state;
  useEffect(() => {
    if (!undo) return;
    const id = setTimeout(() => state.clear(), accessRule.undo);
    return () => clearTimeout(id);
  }, [state, undo]);
  function dismiss() {
    h.silent.add(props.screen);
    state.emit('nav_dismissed', { rule_id: prompt.rule_id });
    state.save();
    state.clear();
  }
  async function apply(revert) {
    const kind = offer?.kind || undo?.kind;
    if (kind === 'crew') { state.clear(); props.callStaff(); return; }
    const next = kind === 'display' ? { menuSize: MENU_SIZES[MENU_SIZES.indexOf(display.menuSize)+1] } : { steadyTaps: true };
    const previous = kind === 'display' ? { menuSize: display.menuSize } : { steadyTaps: display.steadyTaps };
    state.clear();
    try {
      await useSessionStore.getState().setDisplay(revert ? undo.previous : next, 'offer');
      state.emit(revert ? 'assist_undone' : 'assist_accepted', { offer: kind });
      if (!revert) state.savedUndo(kind, previous);
      render(n => n+1);
    } catch { toast.error(t('flow.failed')); }
  }
  const level = priority({ blocked: props.blocked, help: props.panel, access: offer || undo, navigation: prompt, food });
  const tip = level === 'navigation' && prompt.target.isConnected && createPortal(
    <div className="guide-tip" role="status">
      {prompt.inline && <span>{t(prompt.rule === 'fallback' ? 'guide.retry' : rules[prompt.rule].message)}</span>}
      <button onClick={dismiss} aria-label={t('help.close')}>×</button>
    </div>, prompt.target.parentElement);
  return { action: state.action, foodHidden: state.hidden, recent: props.recent, food: level === 'food' ? food : null,
    record(kind, item) {
      if (!food) return;
      state.emit('recommendation_' + kind, { offer_id: food.offer_id, item_id: item });
      if (kind === 'dismissed') state.hide();
    },
    prompt: level === 'access' ? <AssistOffer offer={offer} undo={undo} onAccept={() => apply(false)}
      onUndo={() => apply(true)} onDecline={() => {
        h.declined.add(offer.kind);
        state.emit('assist_declined', { offer: offer.kind });
        state.save();
        state.clear();
      }} /> : tip };
}
