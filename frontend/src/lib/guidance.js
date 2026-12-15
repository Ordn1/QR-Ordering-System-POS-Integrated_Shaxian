import { policies } from './policies.js';

// Times are active milliseconds unless the policy explicitly requires visible time.
const timings = {
  '3.1B': { ms: 5000, wifi: 15000 }, '3.1D': { count: 2 },
  '3.2A': [20000, 2], '3.2B': [20000, 2], '3.2C': [600],
  '3.3A': [20000, 2], '3.3B': [10000, 2], '3.3C': { limit: 99 },
  '3.3F': { ms: 120000, count: 2, dwell: 45000, visible: 0.5, backs: 3, abandon: 60000, cooldown: 180000, max: 3 },
  '3.4A': [30000, 2], '3.4C': [10000, 2], '3.4E': [20000, 2],
  '3.5A': { limit: 4 }, '3.5B': [20000, 2], '3.5D': [30000, 2],
  '3.6A': [45000, 2], '3.6C': [20000, 2], '3.6D': [20000, 2],
  '3.9A': [30000, 2], '3.9B': { scale: 1.2, zoom: 1000, count: 3, distance: 12, ms: 60000, undo: 6000 },
  '3.10E': { count: 2 }, '3.10F': { ms: 30000, count: 2, retries: 3, retryWindow: 10000 },
};
const navigation = ['3.2A','3.2B','3.3A','3.3B','3.4A','3.4C','3.4E','3.5B','3.5D','3.6A','3.6C','3.6D','3.9A','3.10F'];
export const rules = Object.fromEntries(Object.entries(policies).map(([id, [screen, target, cases, conditions]]) => {
  const timing = timings[id] || {};
  const priority = id === '3.3F' ? 'food' : id === '3.9B' ? 'access' : navigation.includes(id) ? 'navigation' : 'screen';
  return [id, { id, screen, target, cases, conditions, priority, message: 'guide.' + ({ '3.4A': 'view', '3.4E': 'next' }[id] || target),
    exclusions: 'hidden, editing, pending, wallet, unavailable or wrong target',
    stop: 'progress, screen or recipient change, dismissal or invalid target',
    dismissal: { food: 'visit', access: 'kind', navigation: 'screen then visit', screen: 'resolve' }[priority],
    ...(Array.isArray(timing) ? { ms: timing[0], count: timing[1] } : timing) }];
}));

export function priority({ blocked, help, access, navigation, food }) {
  return blocked ? 'blocked' : help ? 'help' : access ? 'access' : navigation ? 'navigation' : food ? 'food' : 'quiet';
}

export class History {
  now = 0;
  last = 0;
  events = [];
  food = new Map();
  visited = new Set();
  misses = new Map();
  silent = new Set();
  declined = new Set();
  cooldown = 0;
  triggers = 0;
  tick(ms, paused = false) {
    if (!paused) this.now += ms;
    this.events = this.events.filter(e => this.now - e.at <= rules['3.3F'].ms);
    for (const [signal, at] of this.food) if (this.now - at > rules['3.3F'].ms) this.food.delete(signal);
  }
  note(kind, key) { this.events.push({ kind, key, at: this.now }); }
  progress() {
    this.last = this.now;
    this.events = this.events.filter(e => ['open','back','recipient','language','method','split','round','price','subtotal','menuTitle','amount'].includes(e.kind));
  }
  reset() {
    this.events = [];
    this.last = this.now;
    this.food.clear();
    this.visited.clear();
    this.misses.clear();
    this.abandoned = null;
  }
  count(kind, ms, key) {
    return this.events.filter(e => e.kind === kind && this.now - e.at <= ms && (key === undefined || key === e.key)).length;
  }
  miss(control) {
    const rule = rules['3.9B'];
    const taps = (this.misses.get(control) || []).filter(at => this.now - at <= rule.ms);
    taps.push(this.now);
    this.misses.set(control, taps);
    return taps.length >= rule.count;
  }
  signal(kind) {
    const rule = rules['3.3F'];
    if (this.triggers >= rule.max || this.now < this.cooldown) return;
    if (kind === 'back' && this.count('back', rule.ms) < rule.backs) return;
    if (![...this.food.values()].includes(this.now)) this.food.set(kind, this.now);
  }
  category(id, previous) {
    this.visited.add(previous);
    if (this.visited.has(id) && id !== previous) this.signal('revisit');
    this.visited.add(id);
  }
  accepted() {
    this.triggers++;
    this.cooldown = this.now + rules['3.3F'].cooldown;
    this.reset();
  }
  cue({ screen, dish, valid, row, category, control }) {
    if (this.silent.has(screen) || this.silent.size >= rules['3.10E'].count) return;
    const has = (id, event, key, count = rules[id].count) => this.count(event, rules[id].ms, key) >= count;
    const waited = id => this.now - this.last >= rules[id].ms;
    if (dish) {
      if (has('3.3A','open',dish) && has('3.3A','price',dish)) return '3.3A';
      if (this.events.filter(e => e.kind === 'heading' && e.key === dish && e.at >= this.last).length >= rules['3.3B'].count && waited('3.3B')) return '3.3B';
      if (has('3.5B','recipient') && has('3.5B','open',dish)) return '3.5B';
    } else if (screen === 'menu') {
      if (valid && has('3.4A','subtotal') && this.events.some(e => e.kind === 'back' && has('3.4A','back',e.key))) return '3.4A';
      if (has('3.2A','turn')) return '3.2A';
      if (has('3.2B','menuTitle',category) && has('3.2B','return',category,1)) return '3.2B';
    } else if (screen === 'cart' || screen === 'checkout') {
      if (row && has('3.4C','swipe',row)) return '3.4C';
      if (has('3.6A','round')) return '3.6A';
      if (has('3.6C','method')) return '3.6C';
      if (valid && screen === 'checkout' && waited('3.6D') && has('3.6D','summary')) return '3.6D';
      if (valid && waited('3.4E') && (has('3.4E','ineffective') || has('3.4E','reverse',undefined,1))) return '3.4E';
    } else if (screen === 'split' && has('3.5D','split') && has('3.5D','amount')) return '3.5D';
    if (has('3.9A','language',screen)) return '3.9A';
    if (control && this.count('failed', rules['3.10F'].retryWindow, control) >= rules['3.10F'].retries) return 'fallback';
  }
}
