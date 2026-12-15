import { Check, CreditCard, QrCode, Store } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const methods = [
  { value: 'cashier', label: 'flow.cash', icon: Store },
  { value: 'card', label: 'flow.card', icon: CreditCard },
  { value: 'merchant_qr', label: 'ticket.merchant', icon: QrCode },
];

export default function PaymentMethodPicker({ method, onChange, qrHint, disabled = false }) {
  const { t } = useTranslation();
  return (
    <div data-action="payment" className="payment-card-grid" role="group" aria-label={t('checkout.payment')}>
      {methods.map(({ value, label, icon: Icon }) => (
        <button key={value} type="button" className={`payment-card${method === value ? ' selected' : ''}`}
          aria-pressed={method === value} disabled={disabled} onClick={() => onChange(value)}>
          <span className="payment-card-icon-wrap"><Icon size={22} strokeWidth={1.75} aria-hidden="true" /></span>
          <span className="payment-card-text">
            <span className="payment-card-title">{t(label)}</span>
            {value === 'merchant_qr' && qrHint && <span className="payment-card-hint">{qrHint}</span>}
          </span>
          <span className="payment-card-check">
            {method === value && <Check size={16} strokeWidth={2.5} aria-hidden="true" />}
          </span>
        </button>
      ))}
    </div>
  );
}
