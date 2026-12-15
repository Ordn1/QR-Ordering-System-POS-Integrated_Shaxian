import { Copy, Download } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { peso } from '../../lib/format';
import { toast } from '../../store/toastStore';
import Button from '../shared/Button';

const QR_PATH = import.meta.env.VITE_MERCHANT_QR_PATH || '/assets/merchant-qrph.png';
const localQr = QR_PATH.startsWith('/') && !QR_PATH.startsWith('//') ? QR_PATH : null;

async function copyAmount(value) {
  if (navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch { /* The browser may require a secure origin or clipboard permission. */ }
  }

  const field = document.createElement('textarea');
  field.value = value;
  field.readOnly = true;
  field.style.cssText = 'position: fixed; top: 0; opacity: 0;';
  const previous = document.activeElement;
  document.body.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
    previous?.focus();
  }
}

export default function MerchantQrPayment({ amount, rejected, verifyOnly, busy, onSubmit }) {
  const { t } = useTranslation();
  const [reference, setReference] = useState('');
  const [touched, setTouched] = useState(false);
  const [suffix, setSuffix] = useState(false);
  const [imageState, setImageState] = useState('loading');
  const decimal = Number(amount).toFixed(2);
  const value = reference.trim();
  const validRef = (suffix ? /^[0-9]{4,6}$/ : /^[A-Za-z0-9-]{1,64}$/).test(value);

  async function copy() {
    if (await copyAmount(decimal)) toast.success(t('ticket.copied'));
    else toast.error(t('ticket.copyFailed', { amount: decimal }));
  }

  return (
    <div className="stack-2">
      <div className="receipt-total-row receipt-net-row">
        <span>{t('ticket.exactAmount')}</span>
        <strong className="numeric">{peso(amount)}</strong>
      </div>
      {rejected || verifyOnly ? <p role="alert">{t('flow.verify')}</p> : <>
      <Button variant="secondary" icon={Copy} onClick={copy}>{t('ticket.copyAmount')}</Button>
      {localQr && imageState !== 'missing' && (
        <div className="merchant-qr">
          <img className="qrph-code" src={localQr} alt={t('ticket.merchantQrAlt')} width="176" height="176"
            onLoad={() => setImageState('ready')} onError={() => setImageState('missing')} />
          {imageState === 'ready' && (
            <a className="secondary-btn" href={localQr} download="ramyeonbar99-qrph.png">
              <Download size={18} aria-hidden="true" /> {t('ticket.saveQr')}
            </a>
          )}
        </div>
      )}
      <ol className="merchant-guide">
        <li>{t(localQr && imageState === 'ready' ? 'ticket.guideScanOrUpload' : 'ticket.guideScan')}</li>
        <li>{t('ticket.guideAmount')}</li>
        <li>{t('ticket.guideReference')}</li>
      </ol></>}
      <form className="stack-2" onSubmit={(event) => {
        event.preventDefault();
        if (validRef && !busy) onSubmit(value, suffix);
      }}>
        {rejected && <p className="field-error" role="status">{t('status.pay_failed')}</p>}
        <label className="field">
          <span className="field-label">{t(suffix ? 'ticket.lastDigits' : 'ticket.reference')}</span>
          <input className="text-input" required maxLength={suffix ? 6 : 64} inputMode={suffix ? 'numeric' : 'text'}
            onBlur={() => setTouched(true)} aria-invalid={touched && !validRef} autoComplete="off" spellCheck={false} value={reference}
            onChange={(event) => setReference(event.target.value)} />
        </label>
        {touched && !validRef && <p role="alert">{t('flow.invalid')}</p>}
        <label className="merchant-suffix">
          <input type="checkbox" checked={suffix} onChange={(event) => {
            setSuffix(event.target.checked);
            setReference('');
          }} />
          {t('ticket.useLastDigits')}
        </label>
        <Button variant="checkout" type="submit" loading={busy} disabled={!validRef}>{t('ticket.submit')}</Button>
      </form>
    </div>
  );
}
