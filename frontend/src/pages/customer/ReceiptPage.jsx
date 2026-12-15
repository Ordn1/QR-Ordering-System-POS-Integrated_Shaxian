import { ChevronDown, Wallet } from 'lucide-react';
import { useCallback, useEffect, useState, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { choosePayment, fetchReceipt } from '../../api/orders';
import MerchantQrPayment from '../../components/customer/MerchantQrPayment';
import PaymentMethodPicker from '../../components/customer/PaymentMethodPicker';
import Badge from '../../components/shared/Badge';
import Button from '../../components/shared/Button';
import { useWebSocket } from '../../hooks/useWebSocket';
import { peso, queueLabel } from '../../lib/format';
import { shareLabel } from '../../lib/shareLabel';
import { useSessionStore } from '../../store/sessionStore';
import { toast } from '../../store/toastStore';

function TicketShare({ share, ticket, session, onUpdate, returned, refresh }) {
  const { t, i18n } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState(0);
  const [transferred, setTransferred] = useState(false);
  const qr = share.method === 'merchant_qr';
  const verifying = share.status === 'pending_verification';
  const paid = share.status === 'paid';
  const pendingId = share.discount_status === 'pending';
  const uncertain = qr && returned > checked && !pendingId;
  const selected = qr ? 'merchant_qr' : share.counter_choice === 'card' ? 'card' : 'cashier';
  const editable = (share.is_me || share.managed_by_me) && !verifying && !paid
    && !['voided', 'abandoned'].includes(ticket.status);
  const lines = ticket.lines.filter((line) => ticket.shares.length === 1 || line.device_id === share.device_id);

  async function save(method, reference, suffix = false) {
    if (busy) return;
    setBusy(true);
    try {
      onUpdate(await choosePayment(session.session_id, ticket.txn_id, share.payment_id,
        { method: method === 'card' ? 'cashier' : method, reference, reference_is_suffix: suffix,
          counter_choice: method === 'card' ? 'card' : method === 'cashier' ? 'cash' : null }, i18n.language));
    } catch {
      toast.error(t('flow.verify'));
      refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="receipt-card">
      <div className="receipt-card-header">
        <Wallet size={20} className="receipt-card-icon" aria-hidden="true" />
        <h2>{ticket.shares.length === 1 ? t('status.payment') : shareLabel(share, t)}</h2>
        {ticket.shares.length > 1 && <Badge value={share.status} domain="payment"
          label={t(verifying ? 'ticket.pendingVerification' : 'status.pay_' + share.status)} />}
      </div>
      <div className="stack-2">
        {verifying && <p role="status">{t('ticket.waiting')}</p>}
        {editable && uncertain && <div className="stack-2" role="alert">
          <p>{t('flow.transfer')}</p>
          <Button onClick={() => { setTransferred(true); setChecked(returned); }}>{t('flow.started')}</Button>
          <Button variant="secondary" onClick={() => { setTransferred(false); setChecked(returned); }}>{t('flow.notStarted')}</Button>
        </div>}
        {editable && !uncertain && !transferred && share.status !== 'failed' &&
          <PaymentMethodPicker method={selected} disabled={busy}
            onChange={method => { if (method !== selected) save(method); }} />}
        {editable && qr && !pendingId && !uncertain ? (
          <MerchantQrPayment verifyOnly={transferred} amount={share.amount} busy={busy} rejected={share.status === 'failed'}
            onSubmit={(reference, suffix) => save('merchant_qr', reference, suffix)} />
        ) : (
          <>
            <div className="receipt-total-row receipt-net-row">
              <span>{t(paid ? 'status.pay_paid' : 'ticket.exactAmount')}</span>
              <strong className="numeric">{peso(share.amount)}</strong>
            </div>
            {editable && !uncertain && <p>{t(pendingId ? 'ticket.id' : 'ticket.counter')}</p>}
          </>
        )}
        {lines.length > 0 && (
          <details className="ticket-items">
            <summary>{t('checkout.summary')}<ChevronDown size={18} aria-hidden="true" /></summary>
            <ul className="receipt-item-list">
              {lines.map((line, index) => (
                <li key={index} className="receipt-item-row">
                  <span className="receipt-item-qty">{line.quantity}×</span>
                  <span className="receipt-item-name">{line.name}</span>
                  <span className="receipt-item-price numeric">{peso(line.subtotal)}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </section>
  );
}

export default function ReceiptPage() {
  const { t, i18n } = useTranslation();
  const { qrToken } = useParams();
  const [params] = useSearchParams();
  const txnId = params.get('txn_id');
  const session = useSessionStore((state) => state.session);
  const [ticket, setTicket] = useState(null);
  const [error, setError] = useState(null);
  const validTicket = /^[1-9][0-9]*$/.test(txnId);
  const sessionId = session.session_id;
  const language = i18n.language;
  const [checking, setChecking] = useState(false);
  const [returned, setReturned] = useState(0);
  const version = useRef(0);
  const load = useCallback(() => {
    const request = ++version.current;
    if (!validTicket) return;
    return fetchReceipt(sessionId, txnId, language).then(
      current => { if (version.current === request) { setChecking(false); setTicket(current); setError(null); } },
      failure => { if (version.current === request) setError(failure); },
    );
  }, [sessionId, txnId, language, validTicket, setTicket, setError]);
  useEffect(() => {
    load();
    const onReturn = () => {
      if (!document.hidden) {
        setChecking(true);
        setReturned(n => n+1);
        load();
      }
    };
    document.addEventListener('visibilitychange', onReturn);
    return () => document.removeEventListener('visibilitychange', onReturn);
  }, [load]);
  useWebSocket(`/ws/orders/${session.session_id}?device=${session.device_token}`, load);
  const statusKey = ticket && (
    ticket.status !== 'pending' || ticket.payment_status === 'paid'
      ? 'status.' + ticket.status
      : 'status.pay_' + (ticket.payment_status === 'failed' ? 'pending' : ticket.payment_status)
  );
  return (
    <main className="customer-page">
      {(!validTicket || error) && (
        <div className="customer-empty">
          <p role="status">{error?.message ?? t('status.empty')}</p>
          {error && <Button variant="secondary" onClick={load}>{t('entry.retry')}</Button>}
          <Link className="primary-btn" to={`/t/${qrToken}/status`}>{t('nav.status')}</Link>
        </div>
      )}
      {validTicket && !error && ticket?.txn_id !== Number(txnId) && (
        <div className="entry-status-wrap" role="status">
          <span className="btn-spinner entry-spinner" aria-label={t('entry.starting')} />
        </div>
      )}
      {validTicket && !error && ticket?.txn_id === Number(txnId) && <>
        <header className="customer-page-head"><h1>{t('ticket.title')}</h1></header>
        <section className="receipt-hero-card diner-ticket-heading">
          <h2 className="receipt-hero-number numeric">{t('ticket.orderCode', { code: queueLabel(ticket.queue_number) })}</h2>
          <p className="section-title-sm">{t('menu.table', { number: session.table_number })}</p>
          <div role="status">
            <Badge value={ticket.status === 'pending' ? ticket.payment_status : ticket.status}
              domain={ticket.status === 'pending' ? 'payment' : undefined}
              label={t(ticket.payment_status === 'pending_verification' && ticket.status === 'pending'
                ? 'ticket.waiting' : statusKey)} />
            {ticket.status === 'ready' && <p className="receipt-note">{t('progress.detail.ready')}</p>}
          </div>
        </section>
        {checking && <p role="status">{t('flow.checking')}</p>}
        <fieldset disabled={checking} className="ticket-shares">
        {ticket.shares.map((share) => <TicketShare key={share.payment_id} share={share} ticket={ticket} session={session} returned={returned} refresh={load} onUpdate={next => { version.current++; setTicket(next); }} />)}
        </fieldset>
        <div className="receipt-actions">
          <Link className="secondary-btn" to={`/t/${qrToken}/status`}>{t('status.title')}</Link>
        </div>
      </>}
    </main>
  );
}
