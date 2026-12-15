import {
  AlertTriangle,
  CheckCircle2,
  ChefHat,
  Clock,
  Receipt,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useOutletContext, useParams } from 'react-router-dom';

import { latestOrders } from '../../api/queue';
import OrderProgress from '../../components/customer/progress/OrderProgress';
import Badge from '../../components/shared/Badge';
import Button from '../../components/shared/Button';
import { useWebSocket } from '../../hooks/useWebSocket';
import { shareLabel } from '../../lib/shareLabel';
import { peso, queueLabel } from '../../lib/format';
import { useSessionStore } from '../../store/sessionStore';


const STEP_ICONS = {
  pending: Clock,
  preparing: ChefHat,
  ready: ShoppingBag,
  completed: CheckCircle2,
};

const STEPS = ['pending', 'preparing', 'ready', 'completed'];

const stageOf = (order) => (order.payment_status === 'paid' ? order.status : 'unpaid');

export default function StatusPage() {
  const { t } = useTranslation();
  const { qrToken } = useParams();
  const navigate = useNavigate();
  const { askAbout } = useOutletContext();
  const session = useSessionStore((state) => state.session);
  const [failed, setFailed] = useState(false);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const seenStages = useRef(new Map());
  const [stamped, setStamped] = useState(() => new Set());

  const load = useCallback(
    () =>
      latestOrders(session.session_id)
        .then((next) => {
          const fresh = new Set();
          next.forEach((order) => {
            const before = seenStages.current.get(order.txn_id);
            const now = stageOf(order);
            if (before !== undefined && before !== now && now !== 'unpaid') {
              fresh.add(`${order.txn_id}:${now}`);
            }
            seenStages.current.set(order.txn_id, now);
          });
          if (fresh.size > 0) {
            setStamped((previous) => new Set([...previous, ...fresh]));
          }
          setOrders(next);
          setFailed(false);
        })
        .catch(() => setFailed(true))
        .finally(() => setLoading(false)),
    [session.session_id],
  );

  useEffect(() => {
    load();
  }, [load]);

  useWebSocket(
    `/ws/orders/${session.session_id}?device=${session.device_token}`,
    load,
  );

  return (
    <main className="customer-page">
      <div className="customer-page-head">
        <h1>{t('status.title')}</h1>
      </div>

      {loading && <p aria-busy="true">{t('flow.checkingOrder')}</p>}
      {failed && <p role="alert">{t('flow.uncertain')} <Button onClick={load}>{t('entry.retry')}</Button></p>}
      {!failed && !loading && orders.length === 0 ? (
        <div className="customer-empty">
          <p>{t('status.empty')}</p>
          {!session.ended && <Button onClick={() => navigate('/t/' + qrToken + '/cart')}>{t('nav.cart')}</Button>}
        </div>
      ) : null}

      {orders.map((order) => {
        const allPaid = order.payment_status === 'paid';
        const isHeldSplit = !allPaid && order.shares_total > 1;
        const shares = order.shares ?? [];

        return (
          <section className="status-order-card" key={order.txn_id}>
            <div className="status-hero-card">
              {order.is_priority ? (
                <div className="status-priority-badge">
                  <Sparkles size={14} strokeWidth={2} />
                  <span>{t('status.priority')}</span>
                </div>
              ) : null}
              <span className="status-hero-eyebrow">{t('receipt.queueNumber')}</span>
              <h2 className="status-hero-number numeric">{queueLabel(order.queue_number)}</h2>
              <Badge value={order.status} label={t(allPaid || !STEPS.includes(order.status)
                ? 'status.' + order.status : 'status.pay_' + order.payment_status)} />
            </div>

            {STEPS.includes(order.status) ? (
              <OrderProgress
                stage={stageOf(order)}
                verifying={order.payment_status === 'pending_verification'}
                ahead={allPaid && order.status === 'pending' && order.queue_position ? order.queue_position - 1 : 0}
                queueLabel={queueLabel(order.queue_number)}
              />
            ) : null}

            {isHeldSplit ? (
              <div className="status-split-warning">
                <div className="status-split-warning-header">
                  <AlertTriangle size={18} strokeWidth={2} />
                  <span className="status-split-warning-title">
                    {t('ticket.sharesPaid', { paid: order.shares_paid, total: order.shares_total })}
                  </span>
                </div>

                {shares.length > 0 ? (
                  <ul className="status-split-share-list">
                    {shares.map((share) => (
                      <li key={share.payment_id} className="status-split-share-row">
                        <span className="status-split-share-name">
                          {shareLabel(share, t)}
                          {share.is_me ? ' · ' + t('people.me') : ''}
                        </span>
                        <Badge value={share.status} domain="payment" label={t('status.pay_' + share.status)} />
                        <span className="status-split-share-amount numeric">
                          {peso(share.amount)}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}

                <p className="status-split-warning-note">
                  {t('split.settleNote')}
                </p>

                <div className="status-split-actions">
                  <Button
                    variant="secondary"
                    icon={Receipt}
                    onClick={() =>
                      navigate(`/t/${qrToken}/receipt?txn_id=${order.txn_id}`)
                    }
                  >
                    {t('ticket.title')}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="status-stepper-container">
                <div className="status-stepper-track" aria-hidden="true" />
                <ol className="status-stepper-list">
                  {STEPS.map((stepName) => {
                    const reached = allPaid && STEPS.indexOf(order.status) >= STEPS.indexOf(stepName);
                    const current = allPaid && order.status === stepName;
                    const stamp = current && stamped.has(`${order.txn_id}:${stepName}`);
                    const IconComponent = STEP_ICONS[stepName] || Clock;

                    return (
                      <li
                        className={`status-stepper-item${reached ? ' reached' : ''}${
                          current ? ' current' : ''
                        }${stamp ? ' stamped' : ''}`}
                        key={stepName}
                      >
                        <div className="status-step-icon-wrap">
                          <IconComponent size={20} strokeWidth={2} />
                        </div>
                        <div className="status-step-content">
                          <span className="status-step-title">{t(`status.${stepName}`)}</span>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}

            <dl className="status-meta-card">
              <div className="status-meta-row">
                <dt>{t('checkout.net')}</dt>
                <dd className="numeric">{peso(order.net_amount)}</dd>
              </div>
              {order.queue_position !== null && !isHeldSplit ? (
                <div className="status-meta-row">
                  <dt>{t('status.position')}</dt>
                  <dd className="numeric">{order.queue_position}</dd>
                </div>
              ) : null}
              <div className="status-meta-row">
                <dt>{t('status.payment')}</dt>
                <dd>{t(`status.pay_${order.payment_status}`)}</dd>
              </div>
            </dl>

            {!isHeldSplit ? (
              <div style={{ marginTop: 'var(--space-3)' }}>
                <Button
                  variant="secondary"
                  icon={Receipt}
                  onClick={() =>
                    navigate(`/t/${qrToken}/receipt?txn_id=${order.txn_id}`)
                  }
                >
                  {t('ticket.title')}
                </Button>
              </div>
            ) : null}
            <Button variant="ghost" onClick={() => askAbout(order)}>
              {t('flow.askOrder', { number: queueLabel(order.queue_number) })}
            </Button>
          </section>
        );
      })}
    </main>
  );
}