import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { checkDiscount, listCashierTickets, rejectReference, settlePayment } from '../../api/queue';
import Button from '../../components/shared/Button';
import { useWebSocket } from '../../hooks/useWebSocket';
import { peso, queueLabel, shortDate } from '../../lib/format';
import { claimLabel, shareLabel } from '../../lib/shareLabel';
import { toast } from '../../store/toastStore';

function Settlement({ ticket, share, run, busy }) {
  const { t } = useTranslation();
  const [tender, setTender] = useState(share.counter_choice || 'cash');
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const changeDue = (Math.round(Number(amount) * 100) - Math.round(Number(share.amount) * 100)) / 100;
  const wallet = share.method === 'merchant_qr';
  const waiting = wallet && share.status !== 'pending_verification';
  const claims = ticket.pending_verifications.filter((c) =>
    ticket.shares.length === 1 || c.device_id === share.device_id);
  return (
    <section>
      <h3>{shareLabel(share, t)} · {peso(share.amount)}</h3>
      <p>{t('status.pay_' + share.status)}</p>
      {claims.map((claim) => (
        <div key={claim.log_id}>
          <strong>{claimLabel(claim, t)} · {t('priorityStatus.' + claim.declared_status)}</strong>
          <p>{t('staff.idLookPrompt')}</p>
          <div className="counter-controls">
            {['verified', 'rejected'].map((outcome) => (
              <Button key={outcome} disabled={busy} variant="secondary"
                onClick={() => run(() => checkDiscount(ticket.txn_id, claim.log_id, outcome))}>
                {t('ticket.' + outcome)}
              </Button>
            ))}
          </div>
        </div>
      ))}
      {!claims.length && share.status !== 'paid' && !waiting && (
        <form className="counter-controls" onSubmit={(event) => {
          event.preventDefault();
          run(() => settlePayment(ticket.txn_id, { payment_id: share.payment_id,
            tender: wallet ? 'merchant_qr' : tender, amount, reference: wallet ? reference : null }));
        }}>
          {wallet ? <label>{t(share.merchant_reference_is_suffix ? 'ticket.submittedSuffix' : 'ticket.submitted')} <strong>{share.merchant_reference}</strong>
            {t('ticket.merchantRef')}<input required maxLength={64} value={reference} onChange={(e) => setReference(e.target.value)} />
          </label> : <label>{t('staff.tenderLabel')}
            <select value={tender} onChange={(e) => setTender(e.target.value)}>
              <option value="cash">{t('ticket.cash')}</option><option value="card">{t('ticket.card')}</option>
            </select>
          </label>}
          <label>{wallet ? t('ticket.merchantAmount') : t('ticket.collected')}
            <input type="number" required min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </label>
          {!wallet && tender === 'cash' && changeDue > 0 && (
            <span>{t('ticket.changeDue')} <strong>{peso(changeDue)}</strong></span>
          )}
          <Button type="submit" disabled={busy}>{t('ticket.confirm')}</Button>
          {wallet && <Button variant="secondary" disabled={busy}
            onClick={() => run(() => rejectReference(ticket.txn_id, share))}>{t('ticket.unmatched')}</Button>}
        </form>
      )}
    </section>
  );
}

export function CashierTicketPayment({ ticket, onUpdate }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  async function run(action) {
    setBusy(true);
    try { await action(); await onUpdate(); toast.success(t('ticket.saved')); }
    catch (e) { toast.error(e.message); }
    finally { setBusy(false); }
  }
  return ticket.shares.map((share) => (
    <Settlement key={share.payment_id + ':' + share.amount + ':' + share.status}
      ticket={ticket} share={share} busy={busy} run={run} />
  ));
}

export default function CashierPage() {
  const { t } = useTranslation();
  const [rows, setRows] = useState([]);
  const [query, setQuery] = useState('');
  const load = useCallback(() => listCashierTickets().then(setRows).catch((e) => toast.error(e.message)), []);
  useEffect(() => { load(); }, [load]);
  useWebSocket('/ws/cashier', load);
  const matching = rows.filter((row) => [queueLabel(row.queue_number), String(row.queue_number), String(row.table_number),
    t('staff.tableNumber', { number: row.table_number })].some((label) =>
    label.toLowerCase().includes(query.trim().toLowerCase())));
  return (
    <main className="content-area">
      <header className="page-header"><h1>{t('ticket.cashier')}</h1></header>
      <p>{t('ticket.pos')}</p>
      <div className="counter-controls"><label>{t('ticket.lookup')}
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label></div>
      {matching.length === 0 && <p>{t('ticket.empty')}</p>}
      {matching.map((row) => <article key={row.txn_id} className="checkout-card">
        <h2>{t('staff.tableNumber', { number: row.table_number })} · {queueLabel(row.queue_number)}</h2>
        <p className="eyebrow"><time dateTime={row.entered_queue_at}>{shortDate(row.entered_queue_at)}</time></p>
        <ul>{row.items.map((item, index) => <li key={index}>{item.qty} × {item.name} · {peso(item.subtotal)}</li>)}</ul>
        <CashierTicketPayment ticket={row} onUpdate={load} />
      </article>)}
    </main>
  );
}
