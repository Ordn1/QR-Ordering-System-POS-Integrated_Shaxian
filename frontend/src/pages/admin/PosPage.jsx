import { CheckCircle2, QrCode, RefreshCw, RotateCcw, Search, ShieldCheck, ShoppingBag, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';

import { listCategories, listStaffItems } from '../../api/menu';
import { createPosOrder, quotePos } from '../../api/pos';
import { listCashierTickets } from '../../api/queue';
import { listTables } from '../../api/tables';
import Badge from '../../components/shared/Badge';
import Button from '../../components/shared/Button';
import Card from '../../components/shared/Card';
import DishPlaceholder from '../../components/shared/DishPlaceholder';
import Modal from '../../components/shared/Modal';
import RegisterCode from '../../components/shared/RegisterCode';
import SelectField from '../../components/shared/SelectField';
import AssistanceAlerts from '../../components/staff/AssistanceAlerts';
import RegisterCodeList from '../../components/staff/RegisterCodeList';
import TenderPicker from '../../components/staff/TenderPicker';
import { useMenuPhoto } from '../../hooks/useMenuPhoto';
import { useWebSocket } from '../../hooks/useWebSocket';
import { peso, queueLabel } from '../../lib/format';
import { tenderReady } from '../../lib/tender';
import { toast } from '../../store/toastStore';
import { CashierTicketPayment } from '../staff/CashierPage';

function DishPhoto({ filename }) {
  const photo = useMenuPhoto(filename);
  return photo.src ? <img {...photo} alt="" /> : <DishPlaceholder />;
}

const PRIORITY_OPTIONS = [
  { value: 'standard', label: 'Standard (12% VAT)' },
  { value: 'senior', label: 'Senior (20% Off + Exempt)' },
  { value: 'pwd', label: 'PWD (20% Off + Exempt)' },
  { value: 'pregnant', label: 'Pregnant (Priority)' },
];

export default function PosPage() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const cashier = pathname.startsWith('/admin/') ? '/admin/cashier' : '/staff/cashier';
  const [pendingQrOrders, setPendingQrOrders] = useState([]);
  const [categories, setCategories] = useState([]);
  const [menuItems, setMenuItems] = useState([]);
  const [tables, setTables] = useState([]);
  const [selectedCat, setSelectedCat] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [showBarcodes, setShowBarcodes] = useState(false);

  const [queueCodeInput, setQueueCodeInput] = useState('');
  const [recalledTxnId, setRecalledTxnId] = useState(null);
  const [settling, setSettling] = useState(false);

  const [tableId, setTableId] = useState('');
  const [priorityStatus, setPriorityStatus] = useState('standard');
  const [walkInIdConfirmed, setWalkInIdConfirmed] = useState(false);
  const [posCart, setPosCart] = useState([]);
  const [walkInTender, setWalkInTender] = useState('cash');
  const [cashTendered, setCashTendered] = useState(null);
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [priced, setPriced] = useState(null);

  const loadTickets = useCallback(() => listCashierTickets().then(setPendingQrOrders)
    .catch((error) => toast.error(error.message)), []);
  const loadCatalog = useCallback(() => Promise.all([listCategories(), listStaffItems(), listTables()])
    .then(([groups, items, catalog]) => {
      setCategories(groups.filter((group) => group.is_active));
      setMenuItems(items.filter((item) => item.is_available));
      const active = catalog.tables.filter((table) => table.is_active);
      setTables(active);
      setTableId((current) => active.some((table) => table.table_id === current)
        ? current : active[0]?.table_id ?? '');
    }).catch((error) => toast.error(error.message)), []);

  useEffect(() => { loadCatalog(); loadTickets(); }, [loadCatalog, loadTickets]);
  useWebSocket('/ws/cashier', loadTickets);

  const recalledOrder = pendingQrOrders.find((order) => order.txn_id === recalledTxnId);
  const recalledDue = Number(recalledOrder?.unpaid_amount ?? 0);
  const recalledDiscounted = (item) => item.is_discounted;

  function selectRecalledOrder(entry) {
    setSettling(false);
    setRecalledTxnId(entry.txn_id);
    setQueueCodeInput(queueLabel(entry.queue_number));
  }

  function handleRecallSubmit(event) {
    event.preventDefault();
    const code = queueCodeInput.trim().match(/^(?:Q-?)?(\d+)$/i);
    const matches = code ? pendingQrOrders.filter((entry) => entry.queue_number === Number(code[1])) : [];
    if (matches.length === 1) selectRecalledOrder(matches[0]);
    else toast.error(matches.length ? 'Select the ticket for the correct table.' : t('ticket.empty'));
  }

  function switchToWalkInMode() {
    setRecalledTxnId(null);
    setQueueCodeInput('');
    setSettling(false);
  }

  const walkInDiscounted = priorityStatus === 'senior' || priorityStatus === 'pwd';
  const payload = useMemo(() => ({
    items: posCart.map(({ item_id, quantity }) => ({ item_id, quantity })),
    declared_priority_status: priorityStatus,
  }), [posCart, priorityStatus]);

  useEffect(() => {
    if (!payload.items.length) return;
    let active = true;
    quotePos(payload).then((totals) => { if (active) setPriced({ payload, totals }); })
      .catch((error) => { if (active) toast.error(error.message); });
    return () => { active = false; };
  }, [payload]);

  const totals = priced?.payload === payload ? priced.totals : null;
  const due = Number(totals?.net_amount ?? 0);
  const walkInCash = cashTendered ?? '';
  const walkInReady = totals && tableId && (!walkInDiscounted || walkInIdConfirmed)
    && tenderReady(walkInTender, walkInCash, due);

  function addToPosCart(item) {
    if (recalledOrder) {
      toast.error(
        `POS is showing Recalled QR Order ${queueLabel(recalledOrder.queue_number)}. Click "Walk-In Mode" first to ring up a counter order.`,
      );
      return;
    }
    setPosCart((current) => {
      const existing = current.find((line) => line.item_id === item.item_id);
      if (existing) {
        return current.map((line) =>
          line.item_id === item.item_id
            ? { ...line, quantity: line.quantity + 1 }
            : line,
        );
      }
      return [
        ...current,
        {
          item_id: item.item_id,
          pos_code: item.pos_code,
          name: item.name_en,
          price: Number(item.price),
          quantity: 1,
        },
      ];
    });
  }

  function updatePosQty(itemId, delta) {
    setPosCart((current) =>
      current
        .map((line) =>
          line.item_id === itemId
            ? { ...line, quantity: line.quantity + delta }
            : line,
        )
        .filter((line) => line.quantity > 0),
    );
  }

  function clearPosTicket() {
    setPosCart([]);
    setCashTendered(null);
    setWalkInTender('cash');
    setPriorityStatus('standard');
    setWalkInIdConfirmed(false);
  }

  async function handlePunchCounterOrder() {
    if (!walkInReady || submittingOrder) return;
    setSubmittingOrder(true);
    try {
      const result = await createPosOrder({
        ...payload, table_id: tableId, expected_total: totals.net_amount,
        tender: walkInTender, id_confirmed: walkInDiscounted && walkInIdConfirmed,
        cash_tendered: walkInTender === 'cash' ? walkInCash : null,
      });
      toast.success(t('pos.recorded', { code: queueLabel(result.queue_number), table: result.table_number }));
      clearPosTicket();
    } catch (error) {
      toast.error(error.message);
      const next = await quotePos(payload).catch(() => null);
      setPriced(next ? { payload, totals: next } : null);
    } finally {
      setSubmittingOrder(false);
    }
  }

  const filteredMenu = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return menuItems.filter((item) => {
      const matchesCat = selectedCat === 'ALL' || item.cat_id === selectedCat;
      const matchesQuery =
        !query ||
        item.name_en.toLowerCase().includes(query) ||
        item.item_id.toLowerCase().includes(query) ||
        (item.pos_code ?? '').toLowerCase().startsWith(query);
      return matchesCat && matchesQuery;
    });
  }, [menuItems, selectedCat, searchQuery]);

  return (
    <main
      className="content-area pos-terminal"
      style={{
        maxWidth: '100%',
        width: '100%',
        padding: 'var(--space-4) var(--space-5)',
      }}
    >
      <header
        className="page-header"
        style={{ marginBottom: 'var(--space-3)' }}
      >
        <div>
          <h1 style={{ margin: 0 }}>Cashier POS Register</h1>
          <span style={{ fontSize: 'var(--font-sm)', color: 'var(--text-muted)' }}>
            Unified Counter Terminal · Walk-In Orders & QR Queue Recall
          </span>
        </div>
        <div className="page-header-actions">
          <label className="switch-field">
            <input
              type="checkbox"
              role="switch"
              checked={showBarcodes}
              onChange={(event) => setShowBarcodes(event.target.checked)}
            />
            <span>{t('pos.showBarcodes')}</span>
          </label>
          <Link className="secondary-btn" to={cashier}>{t('pos.qrOrders')} ({pendingQrOrders.length})</Link>
          <Button variant="secondary" icon={RefreshCw} onClick={() => { loadCatalog(); loadTickets(); }}>
            {t('pos.refresh')}
          </Button>
        </div>
      </header>

      <AssistanceAlerts />

        <div className="stack-4">
          <section
            style={{
              background: 'var(--surface)',
              border: '1px solid var(--border-strong)',
              padding: 'var(--space-3) var(--space-4)',
              display: 'grid',
              gridTemplateColumns: 'var(--pos-recall-columns)',
              gap: 'var(--space-4)',
              alignItems: 'center',
            }}
          >
            <form onSubmit={handleRecallSubmit}>
              <label
                htmlFor="pos-qr-recall-input"
                className="eyebrow"
                style={{ display: 'block', marginBottom: '6px' }}
              >
                Recall Customer QR Order by Queue Code
              </label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)', alignItems: 'stretch' }}>
                <input
                  id="pos-qr-recall-input"
                  type="text"
                  className="text-input"
                  placeholder="Type Q-049 or 49…"
                  maxLength={12}
                  value={queueCodeInput}
                  onChange={(event) => setQueueCodeInput(event.target.value)}
                  style={{ flex: 1, minWidth: '140px' }}
                />
                <Button type="submit" variant="primary" icon={Search}>
                  Recall QR
                </Button>
                {recalledOrder ? (
                  <Button
                    type="button"
                    variant="secondary"
                    icon={RotateCcw}
                    onClick={switchToWalkInMode}
                  >
                    Walk-In Mode
                  </Button>
                ) : null}
              </div>
            </form>

            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '6px',
                }}
              >
                <span className="eyebrow">
                  Waiting Unpaid QR Orders at Counter ({pendingQrOrders.length}) — Tap to Ring Up
                </span>
              </div>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 'var(--space-2)',
                  maxHeight: '88px',
                  overflowY: 'auto',
                }}
              >
                {pendingQrOrders.length === 0 ? (
                  <span style={{ fontSize: 'var(--font-sm)', color: 'var(--text-muted)' }}>
                    No unpaid QR orders waiting right now. Tap any dish below to punch a walk-in counter order.
                  </span>
                ) : (
                  pendingQrOrders.map((entry) => {
                    const isSelected = recalledOrder?.txn_id === entry.txn_id;
                    const due =
                      Number(entry.unpaid_amount) > 0
                        ? Number(entry.unpaid_amount)
                        : Number(entry.net_amount ?? 0);
                    return (
                      <Button
                        key={entry.txn_id}
                        variant={isSelected ? 'primary' : 'secondary'}
                        icon={QrCode}
                        onClick={() => selectRecalledOrder(entry)}
                      >
                        {queueLabel(entry.queue_number)} · T{entry.table_number} · {peso(due)}
                      </Button>
                    );
                  })
                )}
              </div>
            </div>
          </section>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'var(--pos-terminal-columns)',
              gap: 'var(--space-4)',
              alignItems: 'start',
            }}
          >
            <Card title={`POS Menu Catalog (${filteredMenu.length} dishes)`}>
              {recalledOrder ? (
                <div
                  style={{
                    padding: 'var(--space-3)',
                    marginBottom: 'var(--space-3)',
                    border: '2px solid var(--brand)',
                    background: 'var(--brand-tint)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 'var(--space-3)',
                  }}
                >
                  <div>
                    <strong>
                      Settling Recalled QR Order {queueLabel(recalledOrder.queue_number)} · Table {recalledOrder.table_number}
                    </strong>
                    <p style={{ margin: '2px 0 0', fontSize: 'var(--font-sm)' }}>
                      Key the dishes into the shop register, then settle on the right, or switch to Walk-In Mode to punch a new counter order.
                    </p>
                  </div>
                  <Button variant="secondary" icon={RotateCcw} onClick={switchToWalkInMode}>
                    Switch to Walk-In
                  </Button>
                </div>
              ) : null}

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'var(--pos-catalog-columns)',
                  gap: 'var(--space-3)',
                  alignItems: 'center',
                  marginBottom: 'var(--space-3)',
                }}
              >
                <input
                  type="text"
                  className="text-input"
                  placeholder={t('pos.searchPlaceholder')}
                  maxLength={60}
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                />

                <div
                  className="menu-category-tabs"
                  role="tablist"
                  style={{ margin: 0 }}
                >
                  <button
                    type="button"
                    role="tab"
                    className="menu-category-tab"
                    aria-selected={selectedCat === 'ALL'}
                    onClick={() => setSelectedCat('ALL')}
                  >
                    All ({menuItems.length})
                  </button>
                  {categories.map((cat) => (
                    <button
                      key={cat.cat_id}
                      type="button"
                      role="tab"
                      className="menu-category-tab"
                      aria-selected={selectedCat === cat.cat_id}
                      onClick={() => setSelectedCat(cat.cat_id)}
                    >
                      {cat.name_en}
                    </button>
                  ))}
                </div>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 185px), 1fr))',
                  gap: 'var(--space-3)',
                }}
              >
                {filteredMenu.map((item) => {
                  const inTicket = posCart.find((l) => l.item_id === item.item_id);
                  return (
                    <button
                      key={item.item_id}
                      type="button"
                      disabled={submittingOrder || Boolean(recalledOrder)}
                      onClick={() => addToPosCart(item)}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        textAlign: 'left',
                        padding: 'var(--space-2)',
                        border: inTicket
                          ? '2px solid var(--brand)'
                          : '1px solid var(--border)',
                        background: 'var(--surface)',
                        cursor: 'pointer',
                        gap: '6px',
                        opacity: recalledOrder ? 0.6 : 1,
                      }}
                    >
                      <div className="pos-dish-photo"
                        style={{
                          width: '100%',
                          height: '110px',
                          background: 'var(--surface-2)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          overflow: 'hidden',
                        }}
                      >
                        <DishPhoto filename={item.image_filename} />
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          width: '100%',
                        }}
                      >
                        {item.pos_code ? (
                          <RegisterCode code={item.pos_code} />
                        ) : (
                          <span className="eyebrow numeric">{item.item_id}</span>
                        )}
                        {inTicket ? (
                          <Badge value="available" label={`${inTicket.quantity}×`} />
                        ) : null}
                      </div>
                      <strong
                        style={{
                          fontSize: 'var(--font-sm)',
                          lineHeight: 1.25,
                          minHeight: '2.5em',
                        }}
                      >
                        {item.name_en}
                      </strong>
                      <span className="numeric font-bold">{peso(item.price)}</span>
                    </button>
                  );
                })}
              </div>
            </Card>

            <div style={{ position: 'var(--pos-ticket-position, sticky)', top: 'calc(var(--h-navbar, 64px) + var(--space-3))' }}>
              <Card
                title={
                  recalledOrder
                    ? `Active Ticket · QR Order ${queueLabel(recalledOrder.queue_number)}`
                    : 'Active Ticket · Walk-In Counter Order'
                }
              >
                {recalledOrder ? (
                  <div className="stack-4">
                    <div
                      style={{
                        padding: 'var(--space-3)',
                        border: '2px solid var(--brand)',
                        background: 'var(--brand-tint)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 'var(--space-2)',
                      }}
                    >
                      <div>
                        <span className="eyebrow">Recalled QR Table Order</span>
                        <div
                          style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            alignItems: 'center',
                            gap: 'var(--space-2)',
                            marginTop: '4px',
                          }}
                        >
                          <strong className="numeric" style={{ fontSize: 'var(--font-lg)' }}>
                            {queueLabel(recalledOrder.queue_number)}
                          </strong>
                          <span>· Table {recalledOrder.table_number}</span>
                          <Badge value={recalledOrder.declared_priority_status} />
                          <Badge domain="payment" value={recalledOrder.payment_status} label={t('status.pay_' + recalledOrder.payment_status)} />
                        </div>
                      </div>
                      <Button variant="secondary" onClick={switchToWalkInMode}>
                        Clear
                      </Button>
                    </div>

                    <p className="eyebrow">{t('staff.keyIntoRegister')}</p>
                    <RegisterCodeList
                      items={recalledOrder.items ?? []}
                      isDiscounted={recalledDiscounted}
                      showBarcodes={showBarcodes}
                    />

                    <dl className="receipt-totals">
                      <div className="receipt-total-row">
                        <dt>{t('checkout.gross')}</dt>
                        <dd className="numeric">{peso(recalledOrder.gross_amount)}</dd>
                      </div>
                      {Number(recalledOrder.discount_amount) > 0 ? (
                        <>
                          {Number(recalledOrder.vat_exempt_sales) > 0 ? (
                            <div className="receipt-total-row">
                              <dt>{t('checkout.vatExempt')}</dt>
                              <dd className="numeric">{peso(recalledOrder.vat_exempt_sales)}</dd>
                            </div>
                          ) : null}
                          <div className="receipt-total-row receipt-discount-row">
                            <dt>{t('checkout.discount')}</dt>
                            <dd className="numeric">−{peso(recalledOrder.discount_amount)}</dd>
                          </div>
                        </>
                      ) : (
                        <>
                          {Number(recalledOrder.vatable_sales) > 0 ? (
                            <div className="receipt-total-row">
                              <dt>{t('checkout.vatable')}</dt>
                              <dd className="numeric">{peso(recalledOrder.vatable_sales)}</dd>
                            </div>
                          ) : null}
                          <div className="receipt-total-row">
                            <dt>{t('checkout.vat')}</dt>
                            <dd className="numeric">{peso(recalledOrder.vat_amount)}</dd>
                          </div>
                        </>
                      )}
                      <div className="receipt-total-row receipt-net-row">
                        <dt className="receipt-net">Order Total</dt>
                        <dd className="receipt-net numeric">{peso(recalledOrder.net_amount)}</dd>
                      </div>
                      {Number(recalledOrder.unpaid_amount) > 0 &&
                        Number(recalledOrder.unpaid_amount) < Number(recalledOrder.net_amount) ? (
                        <div className="receipt-total-row receipt-net-row">
                          <dt className="receipt-net">Balance Due Now</dt>
                          <dd className="receipt-net numeric">{peso(recalledOrder.unpaid_amount)}</dd>
                        </div>
                      ) : null}
                    </dl>

                    {recalledOrder.payment_status === 'paid' ? (
                      <div
                        style={{
                          padding: 'var(--space-3)',
                          border: '1px solid var(--border)',
                          background: 'var(--surface)',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 'var(--space-2)',
                        }}
                      >
                        <CheckCircle2 size={20} className="text-green" />
                        <strong>This QR order is already Paid in full.</strong>
                      </div>
                    ) : (
                      <>
                        {recalledOrder.pending_verifications?.length ? (
                          <p className="cash-id-needed">{t('pos.idCheckNext')}</p>
                        ) : null}
                        <Button
                          variant="checkout"
                          icon={ShoppingBag}
                          onClick={() => setSettling(true)}
                        >
                          {t('pos.settleOrder', { amount: peso(recalledDue) })}
                        </Button>
                      </>
                    )}
                  </div>
                ) : (
                  <fieldset disabled={submittingOrder} className="stack-4 pos-ticket-fields">
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr',
                        gap: 'var(--space-2)',
                      }}
                    >
                      <SelectField
                        label="Table"
                        required
                        value={tableId}
                        onChange={(event) => setTableId(event.target.value)}
                        options={tables.map((tbl) => ({
                          value: tbl.table_id,
                          label: `Table ${tbl.table_number} (${tbl.occupancy_status})`,
                        }))}
                      />

                      <SelectField
                        label="Customer Type"
                        required
                        value={priorityStatus}
                        onChange={(event) => {
                          setPriorityStatus(event.target.value);
                          setWalkInIdConfirmed(false);
                        }}
                        options={PRIORITY_OPTIONS}
                      />
                    </div>

                    {walkInDiscounted ? (
                      <div
                        className="stack-2"
                        style={{
                          padding: 'var(--space-3)',
                          border: '1px solid var(--border)',
                          background: 'var(--surface)',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                          }}
                        >
                          <strong style={{ fontSize: 'var(--font-sm)' }}>
                            Physical OSCA / PWD ID Verification (20% Off + VAT Exempt)
                          </strong>
                          {walkInIdConfirmed ? (
                            <Badge value="paid" label="ID Verified" />
                          ) : (
                            <Badge value="pending" label="Inspect Physical ID" />
                          )}
                        </div>
                        <p className="cash-id-prompt">{t('staff.idLookPrompt')}</p>
                        {walkInIdConfirmed ? (
                          <Button variant="secondary" onClick={() => setWalkInIdConfirmed(false)}>
                            Undo ID Confirmation
                          </Button>
                        ) : (
                          <Button
                            variant="primary"
                            icon={ShieldCheck}
                            onClick={() => setWalkInIdConfirmed(true)}
                          >
                            Confirm ID is Legit
                          </Button>
                        )}
                      </div>
                    ) : null}

                    <div
                      style={{
                        borderTop: '1px solid var(--border)',
                        paddingTop: 'var(--space-2)',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          marginBottom: 'var(--space-2)',
                        }}
                      >
                        <strong>Ticket Items ({posCart.reduce((count, line) => count + line.quantity, 0)})</strong>
                        {posCart.length > 0 ? (
                          <Button variant="ghost" icon={Trash2} onClick={clearPosTicket}>
                            Clear
                          </Button>
                        ) : null}
                      </div>

                      {posCart.length === 0 ? (
                        <p className="verifications-note" style={{ margin: 'var(--space-2) 0' }}>
                          Tap dishes on the left to build a walk-in order, or recall a QR Queue # above.
                        </p>
                      ) : (
                        <ul
                          className="receipt-item-list"
                          style={{ maxHeight: '220px', overflowY: 'auto' }}
                        >
                          {posCart.map((line) => (
                            <li
                              key={line.item_id}
                              className="receipt-item-row"
                              style={{ alignItems: 'center' }}
                            >
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                }}
                              >
                                <Button
                                  variant="secondary"
                                  onClick={() => updatePosQty(line.item_id, -1)}
                                >
                                  −
                                </Button>
                                <span className="numeric font-bold">{line.quantity}×</span>
                                <Button
                                  variant="secondary"
                                  onClick={() => updatePosQty(line.item_id, 1)}
                                >
                                  +
                                </Button>
                              </div>
                              <span
                                className="receipt-item-name"
                                style={{ marginLeft: 'var(--space-2)' }}
                              >
                                <RegisterCode code={line.pos_code} /> {line.name}
                              </span>
                              <span className="receipt-item-price numeric">
                                {peso(line.price * line.quantity)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <dl className="receipt-totals">
                      <div className="receipt-total-row">
                        <dt>{t('checkout.gross')}</dt>
                        <dd className="numeric">{peso(totals?.gross_amount ?? 0)}</dd>
                      </div>
                      {walkInDiscounted ? (
                        <>
                          <div className="receipt-total-row">
                            <dt>{t('checkout.vatExempt')}</dt>
                            <dd className="numeric">{peso(totals?.vat_exempt_sales ?? 0)}</dd>
                          </div>
                          <div className="receipt-total-row receipt-discount-row">
                            <dt>{t('checkout.discount')}</dt>
                            <dd className="numeric">−{peso(totals?.discount_amount ?? 0)}</dd>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="receipt-total-row">
                            <dt>{t('checkout.vatable')}</dt>
                            <dd className="numeric">{peso(totals?.vatable_sales ?? 0)}</dd>
                          </div>
                          <div className="receipt-total-row">
                            <dt>{t('checkout.vat')}</dt>
                            <dd className="numeric">{peso(totals?.vat_amount ?? 0)}</dd>
                          </div>
                        </>
                      )}
                      <div className="receipt-total-row receipt-net-row">
                        <dt className="receipt-net">{t('checkout.net')}</dt>
                        <dd className="numeric receipt-net">{peso(due)}</dd>
                      </div>
                    </dl>

                    {due > 0 ? (
                      <TenderPicker
                        due={due}
                        tender={walkInTender}
                        cash={walkInCash}
                        onTenderChange={setWalkInTender}
                        onCashChange={setCashTendered}
                      />
                    ) : null}

                    <Button
                      variant="checkout"
                      icon={ShoppingBag}
                      loading={submittingOrder}
                      disabled={posCart.length === 0 || !walkInReady}
                      onClick={handlePunchCounterOrder}
                    >
                      {t('pos.punchOrder', { amount: peso(due) })}
                    </Button>
                  </fieldset>
                )}
              </Card>
            </div>
          </div>
        </div>
      {settling && recalledOrder && (
        <Modal title={t('staff.tableNumber', { number: recalledOrder.table_number }) + ' · ' + queueLabel(recalledOrder.queue_number)}
          onClose={() => setSettling(false)}
          footer={<Button variant="secondary" onClick={() => setSettling(false)}>{t('common.close')}</Button>}>
          <p>{t('ticket.pos')}</p>
          <CashierTicketPayment ticket={recalledOrder} onUpdate={loadTickets} />
        </Modal>
      )}
    </main>
  );
}
