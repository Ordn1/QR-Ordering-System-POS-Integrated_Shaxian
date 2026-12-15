import { Accessibility, BellRing, ChevronRight, LayoutGrid, UserPlus, MapPin } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';

import BottomBar from '../../components/customer/BottomBar';
import CompanionForm from '../../components/customer/CompanionForm';
import DisplaySheet from '../../components/customer/DisplaySheet';
import EasierBanner from '../../components/customer/EasierBanner';
import FoodHelp from '../../components/customer/FoodHelp';
import HelpSheet from '../../components/customer/HelpSheet';
import SearchOverlay from '../../components/customer/SearchOverlay';
import TableOrderBar from '../../components/customer/TableOrderBar';
import VisitHeader from '../../components/customer/VisitHeader';
import VisitUtilities, { MenuSearchField } from '../../components/customer/VisitUtilities';
import Button from '../../components/shared/Button';
import Modal from '../../components/shared/Modal';
import { Opening } from './TableEntryPage';
import { useAssistance } from '../../hooks/useAssistance.jsx';
import { useWebSocket } from '../../hooks/useWebSocket';
import { listCategories, listItems, listPopular } from '../../api/menu';
import { cancelAssistance, fetchTableCart, readAssistance, requestAssistance, restoreDraft, syncDeviceCart } from '../../api/sessions';
import { flyToCart } from '../../lib/flyToCart';
import { peso, queueLabel } from '../../lib/format';
import { cartPayload, useCartStore } from '../../store/cartStore';
import { useSessionStore } from '../../store/sessionStore';
import { useUiStore } from '../../store/uiStore';
import { toast } from '../../store/toastStore';

const NO_OTHERS = { count: 0, total: 0 };
const UNDO_VISIBLE_MS = 8000;

export default function CustomerShell() {
  const { qrToken } = useParams();
  const session = useSessionStore(s => s.qrToken === qrToken ? s.session : null);
  const status = useSessionStore(s => s.qrToken === qrToken ? s.status : 'idle');
  const open = useSessionStore(s => s.open);
  useEffect(() => {
    if (!session && status === 'idle') open(qrToken, true).catch(() => {});
  }, [open, session, status, qrToken]);
  return session ? <Visit key={session.device_id} session={session} base={'/t/' + qrToken} />
    : <Opening retry={() => open(qrToken, true).catch(() => {})} />;
}

function Visit({ session, base }) {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const route = pathname.split('/').at(-1);
  const id = session.session_id;
  const landing = !session.display_chosen && !session.ended && route === 'menu';
  const screen = landing ? 'welcome' : route;
  const { lines, orderingFor, add, count, subtotal } = useCartStore();
  const { setDisplay, selectRecipient, refresh } = useSessionStore();
  const { easier } = useUiStore(s => s.display);
  const [panel, setPanel] = useState('');
  const [busy, setBusy] = useState(false);
  const [ticket, setTicket] = useState(null);
  const [call, setCall] = useState(null);
  const [offline, setOffline] = useState(!navigator.onLine);
  const [mismatch, setMismatch] = useState(false);
  const [syncError, setSyncError] = useState(false);
  const [catalog, setCatalog] = useState({ items: [], categories: [] });
  const [popular, setPopular] = useState(null);
  const [failures, setFailures] = useState(0);
  const [viewing, setViewing] = useState(null);
  const [activeCategory, setActiveCategory] = useState(null);
  const [notice, setNotice] = useState(false);
  const [loading, setLoading] = useState(true);
  const [retrySave, setRetrySave] = useState(0);
  const [reload, setReload] = useState(0);
  const [submitted, setSubmitted] = useState(0);
  const [recent, setRecent] = useState([]);
  const [lastAdd, setLastAdd] = useState(null);
  const [undoShown, setUndoShown] = useState(null);
  const [method, setMethod] = useState('cashier');
  const [revision, setRevision] = useState(0);
  const [others, setOthers] = useState(NO_OTHERS);
  const initial = useRef(true);
  const generation = useRef(0);
  const refreshCall = useCallback(() => {
    readAssistance(id).then(setCall).catch(() => {});
  }, [id]);
  const activeCall = ['open', 'acknowledged'].includes(call?.status);
  const dish = screen === 'menu' && catalog.items.find(item => item.item_id === viewing);
  const shared = session.group_mode || session.companions.length > 0;
  const steps = { menu: 1, cart: 2, checkout: 3 };
  const blocked = offline || busy || mismatch || syncError || session.ended || failures > 0;
  const assist = useAssistance({ session, screen, panel, dish, activeCategory, lines, orderingFor,
    blocked: blocked || notice, method, recent, catalog, activeCall, callStaff: () => { setViewing(null); setPanel('offered'); } });

  useEffect(() => {
    let active = true;
    async function update() {
      const n = ++generation.current;
      try {
        const [cats, items] = await Promise.all([listCategories(), listItems()]);
        if (!active || n !== generation.current) return;
        const categories = cats.filter(cat => cat.is_active);
        const visible = items.filter(item => categories.some(cat => cat.cat_id === item.cat_id));
        setCatalog({ categories, items: visible });
        setLoading(false);
        setFailures(0);
      } catch {
        if (active) setFailures(n => n + 1);
      }
    }
    update();
    if (route === 'menu') {
      listPopular().then(result => { if (active) setPopular(result); })
        .catch(() => { if (active) setPopular(null); });
    }
    const timer = setInterval(() => { if (!document.hidden && route === 'menu') update(); }, 30000);
    return () => { active = false; clearInterval(timer); };
  }, [reload, route]);

  useEffect(() => {
    // Reprice visible drafts only. Submitted line prices belong to their ticket.
    const current = useCartStore.getState().lines;
    const translated = current.map(line => {
      const item = catalog.items.find(i => i.item_id === line.item_id);
      if (!item) return line;
      const name = item['name_' + i18n.language] || item.name_en;
      if (name === line.name && Number(item.price) === Number(line.price)) return line;
      return { ...line, name, price: item.price };
    });
    if (translated.some((line, index) => current[index] !== line)) {
      useCartStore.setState({ lines: translated });
    }
  }, [catalog, i18n.language]);

  // In a group, the summary also counts the other phones' saved drafts. This phone's own
  // lines come from the live basket, which is newer than the server copy.
  const group = session.group_mode;
  useEffect(() => {
    if (!group || session.ended) return;
    let live = true;
    fetchTableCart(id).then(cart => {
      if (!live) return;
      const rest = cart.active_txn_id ? [] : cart.shares.filter(s => !s.is_me && !s.managed_by_me).flatMap(s => s.lines);
      setOthers({ count: rest.reduce((n, l) => n + l.quantity, 0), total: rest.reduce((n, l) => n + Number(l.subtotal), 0) });
    }).catch(() => {});
    return () => { live = false; };
  }, [id, group, session.ended, revision]);
  const table = group && !session.ended ? others : NO_OTHERS;
  const orderCount = count() + table.count;
  const orderTotal = subtotal() + table.total;

  useEffect(() => {
    if (session.ended || submitted || syncError) return;
    let current = true;
    syncDeviceCart(id, cartPayload(lines), i18n.language).catch(() => { if (current) setSyncError(true); });
    return () => { current = false; };
  }, [id, lines, session.ended, submitted, syncError, retrySave, i18n.language]);

  // The Undo chip floats over the menu, so it stays only briefly after each addition.
  // Quantities can still be changed in the cart afterwards.
  useEffect(() => {
    if (!undoShown) return;
    const timer = setTimeout(() => setUndoShown(null), UNDO_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [undoShown]);

  const recover = useCallback(async () => {
    const fresh = await refresh();
    if (!fresh) { setOffline(true); return; }
    try {
      const cart = await fetchTableCart(id, i18n.language);
      const local = useCartStore.getState().lines;
      if (!cart.active_txn_id && !fresh.ended) {
        const server = cart.shares.filter(s => s.is_me || s.managed_by_me).flatMap(s =>
          s.lines.map(l => [l.item_id, l.quantity, s.is_me ? null : s.device_id].join('/'))).sort();
        const mine = local.map(l => [l.item_id, l.quantity, l.for_device_id].join('/')).sort();
        if (server.join() !== mine.join()) setSyncError(true);
        else restoreDraft(id, cart, cartPayload(local));
      }
      setOffline(false);
      setRevision(n => n + 1);
      setReload(n => n + 1);
      refreshCall();
    } catch { setOffline(true); }
  }, [id, refresh, i18n.language, refreshCall]);
  useEffect(() => {
    refreshCall();
    const resume = () => { if (!document.hidden) recover(); };
    const lost = () => setOffline(true);
    window.addEventListener('online', resume);
    window.addEventListener('offline', lost);
    document.addEventListener('visibilitychange', resume);
    return () => {
      window.removeEventListener('online', resume);
      window.removeEventListener('offline', lost);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [recover, refreshCall]);

  useWebSocket('/ws/orders/' + id + '?device=' + session.device_token, (event) => {
    if (event.type === 'disconnected') setOffline(true);
    if (event.type === 'connected') {
      if (!initial.current) recover();
      initial.current = false;
    }
    if (['session_changed', 'session_ended'].includes(event.type)) refresh();
    if (event.type === 'cart_changed' && session.group_mode) setRevision(n => n + 1);
    if (event.type === 'menu_changed') {
      setReload(n => n+1);
      setRevision(n => n+1);
      setNotice(true);
    }
    if (event.type === 'assistance_changed') refreshCall();
    if (event.type === 'order_status' && event.status === 'ready' && !['status','receipt'].includes(route)) toast.success(t('progress.detail.ready'));
    if (event.type === 'order_submitted' && event.device_ids.some(d =>
      d === session.device_id || session.companions.some(person => person.device_id === d))) {
      setSubmitted(event.txn_id || 1);
      useCartStore.getState().clear();
      setLastAdd(null);
      fetchTableCart(id).then(cart => {
        restoreDraft(id, cart, []);
        setSubmitted(0);
      }).catch(() => setSyncError(true));
    }
  });

  async function run(task) {
    if (busy) return;
    setBusy(true);
    try { await task(); setPanel(''); }
    catch { toast.error(t('flow.failed')); }
    finally { setBusy(false); }
  }
  const close = () => setPanel('');
  function choose(easy) {
    run(() => setDisplay({ easier: easy, menuSize: easy ? 'large' : 'grid' }));
  }
  function openDish(item) {
    setRecent(ids => [item.item_id, ...ids.filter(i => i !== item.item_id)].slice(0, 8));
    setViewing(item.item_id);
    assist.action('open', item.item_id);
  }
  function addItem(item, quantity = 1) {
    if (blocked || !item.is_available) { toast.error(t('flow.failed')); return false; }
    const name = item['name_' + i18n.language] || item.name_en;
    const before = lines.find(l => l.item_id === item.item_id && l.for_device_id === orderingFor)?.quantity ?? 0;
    if (quantity + before > 99) { toast.info(t('flow.limit', { max: 99 })); return false; }
    add({ item_id: item.item_id, name, price: item.price, image_filename: item.image_filename }, quantity);
    const added = { id: item.item_id, name, before, quantity, owner: orderingFor };
    setLastAdd(added);
    setUndoShown(added);
    assist.action('add');

    return true;
  }
  const help = () => { assist.action('help'); setPanel('help'); };
  const chooseFood = () => { assist.action('browse', 'popular'); setPanel('choose'); };
  const actions = [
    { key: 'display', icon: Accessibility, title: t('help.displayTitle'),
      body: t('help.displayBody'), onSelect: () => setPanel('display') },
    { key: 'crew', icon: BellRing, title: t('flow.staff'), body: t('help.crewBody'), onSelect: () => setPanel('crew') },
    { key: 'person', icon: UserPlus, title: t('people.add'), body: t('people.none'),
      disabled: session.companions.length >= 4 || session.ended, onSelect: () => setPanel('person') },
    { key: 'table', icon: MapPin, title: t('flow.wrong'), body: t('flow.checkTable'),
      onSelect: () => setMismatch(true) },
  ];
  const person = (owner) => session.companions.find(x => x.device_id === owner)?.display_name || session.display_name || t('people.me');
  const undo = Boolean(lastAdd && lines.some(l => l.item_id === lastAdd.id && l.for_device_id === lastAdd.owner &&
    l.quantity === lastAdd.before + lastAdd.quantity) && lastAdd.owner === orderingFor);
  const confirmCall = () => run(async () => {
    const txn = panel === 'ticket' ? ticket.txn_id : Number(new URLSearchParams(search).get('txn_id')) || undefined;
    setCall(await requestAssistance(id, panel === 'offered' ? 'offered' : 'asked', txn));
  });

  return <div className="customer-shell" data-easy={easier}>
    <VisitHeader session={session} onCall={() => setPanel('crew')}
      callLabel={t(activeCall ? 'flow.' + call.status : 'flow.staff')}
      callShort={activeCall ? t('flow.callShort.' + call.status) : null} />
    {call && !activeCall && <div className="crew-strip" role="status">{t('flow.' + call.status)}
      <Button variant="ghost" onClick={() => setCall(null)}>{t('help.close')}</Button>
    </div>}
    {offline && <div className="visit-notice" role="alert">{t('flow.offline')}<Button onClick={recover}>{t('entry.retry')}</Button></div>}
    {notice && <div className="visit-notice" role="alert">{t('flow.changed')}
      <Button onClick={() => setNotice(false)}>{t('help.close')}</Button></div>}
    {syncError && <div className="visit-notice" role="alert">{t('flow.conflict')}
      <Button variant="secondary" onClick={() => { setSyncError(false); setRetrySave(n => n+1); }}>{t('flow.retryBasket')}</Button>
      <Button onClick={() => window.location.reload()}>{t('flow.reload')}</Button></div>}
    {mismatch && <div className="visit-notice" role="alert">{t('flow.checkTable')}
      <Button onClick={() => setMismatch(false)}>{t('flow.correct', { number: session.table_number })}</Button></div>}
    {session.ended && <div className="visit-notice" role="status">
      {t(session.end_reason === 'completed' ? 'entry.closedPaid' : 'entry.closedOther')}
      <Button onClick={() => navigate(base)}>{t('entry.orderAgain')}</Button></div>}
    {shared && <div className="visit-owner">
      <button onClick={() => navigate(base + '/split')}>{t('flow.shared')} <ChevronRight size={16} /></button>
      <label>{t('people.orderingFor')}
        <select data-action="recipient" disabled={busy || !session.companions.length} value={orderingFor ?? ''}
          onChange={e => { assist.action('recipient'); run(() => selectRecipient(Number(e.target.value) || null)); }}>
          <option value="">{person(null)}</option>
          {session.companions.map(x => <option key={x.device_id} value={x.device_id}>{x.display_name}</option>)}
        </select>
      </label>
    </div>}
    {screen === 'menu' && <EasierBanner easier={easier} busy={busy} onToggle={() => choose(!easier)} />}
    {easier && steps[screen] && <p className="visit-step">
      <span>{t('flow.step', { step: steps[screen] })} · {t('flow.' + screen)}</span>
      {screen === 'menu' && count() > 0 && <span data-subtotal className="numeric">{t('nav.cart')} · {peso(subtotal())}</span>}
    </p>}
    {screen === 'menu' ? <div className="menu-tools">
      <MenuSearchField disabled={!catalog.items.length} onOpen={() => setPanel('search')} />
      <VisitUtilities onChoose={catalog.items.length ? chooseFood : null} onHelp={help}
        onLanguage={(next, previous) => assist.action('language', next, previous)} />
    </div> : <VisitUtilities onDisplay={() => setPanel('display')} onHelp={help}
      onLanguage={(next, previous) => assist.action('language', next, previous)} />}
    {!dish && assist.prompt}
    {landing ? <main className="visit-welcome">
      <h1>{t('flow.welcome')}</h1>
      {[false, true].map(simple => {
        const Icon = simple ? Accessibility : LayoutGrid;
        return <button key={String(simple)} disabled={busy} onClick={() => choose(simple)}>
          <Icon size={30} /><span><strong>{t(simple ? 'flow.easy' : 'flow.standard')}</strong>
          {t(simple ? 'flow.easyBody' : 'flow.standardBody')}</span><ChevronRight />
        </button>;
      })}
      <p>{t('flow.anytime')}</p>
    </main> : <>
      {(!session.ended || ['status', 'receipt'].includes(screen)) && <Outlet context={{
        activeCategory, setActiveCategory, catalog, popular, failures, loading, reload: () => setReload(n => n + 1),
        assist, toggleLayout: () => choose(!easier), openDish, viewing: dish, closeDish: () => setViewing(null), addItem, blocked, revision,
        askAbout: order => { setTicket(order); setPanel('ticket'); },
        method, setMethod, addPerson: () => setPanel('person'), callStaff: () => { setViewing(null); setPanel('crew'); },
      }} />}
      {orderCount > 0 && screen === 'menu' && !session.ended && <TableOrderBar
        label={t(easier ? 'flow.review' : 'cart.viewTable')} count={orderCount} total={orderTotal}
        onOpen={() => navigate(base + '/cart')} onUndo={undo && undoShown === lastAdd ? () => setPanel('undo') : null} />}
      <BottomBar sessionPath={base} />
    </>}
    {panel === 'display' && <DisplaySheet onClose={close} toggleLayout={() => choose(!easier)} busy={busy} />}
    {panel === 'help' && <HelpSheet message={t('guide.' + screen)} actions={actions} onClose={close} />}
    {panel === 'person' && <CompanionForm onClose={close} />}
    {panel === 'choose' && <Modal sheet title={t('food.helpMe')} onClose={close}
      footer={<Button variant="secondary" data-modal-cancel="true" onClick={close}>{t('help.close')}</Button>}>
      <FoodHelp manual assist={assist} popular={popular} catalog={catalog}
        onOpen={item => { close(); openDish(item); }}
        onAdd={item => {
          if (!addItem(item)) return false;
          flyToCart(null);
          close();
          return true;
        }} />
    </Modal>}
    {panel === 'search' && <SearchOverlay items={catalog.items} language={i18n.language}
      onSelect={openDish} onAdd={addItem} onClose={close} />}
    {panel === 'undo' && undo && <Modal title={t('assist.undo')} onClose={close} footer={<>
      <Button variant="secondary" onClick={close}>{t('common.cancel')}</Button>
      <Button onClick={() => { useCartStore.getState().setQuantity(lastAdd.id, lastAdd.before, lastAdd.owner); setLastAdd(null); close(); }}>{t('assist.undo')}</Button>
    </>}>{lastAdd.quantity} × {lastAdd.name} · {person(lastAdd.owner)}</Modal>}
    {['crew', 'offered', 'ticket'].includes(panel) && <Modal
      title={panel === 'ticket' ? t('flow.askOrder', { number: queueLabel(ticket.queue_number) }) : t('flow.staff')} onClose={close} footer={<>
      <Button variant="secondary" onClick={close}>{t('help.close')}</Button>
      {!activeCall && <Button disabled={offline} loading={busy} onClick={confirmCall}>{t('flow.staff')}</Button>}
      {call?.status === 'open' && <Button loading={busy} onClick={() => run(async () =>
        setCall(await cancelAssistance(id, call.request_id)))}>{t('flow.cancelCall')}</Button>}
    </>}>{t(offline ? 'flow.offline' : activeCall ? 'flow.' + call.status : 'flow.askStaff', { number: session.table_number })}</Modal>}
  </div>;
}
