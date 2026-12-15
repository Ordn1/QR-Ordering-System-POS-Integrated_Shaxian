import { useTranslation } from 'react-i18next';

import { rules } from '../../lib/guidance';
import Button from '../shared/Button';

export default function TableOpenError({ error, retry, tries }) {
  const { t } = useTranslation();
  const expired = [401, 403, 410].includes(error?.status);
  const unknown = error?.status === 404 || Boolean(error?.fieldErrors?.qr_token);
  return (
    <main className="customer-notice">
      <div className="entry-card entry-failed-card">
        <h1>{t(expired ? 'flow.sessionLost' : unknown ? 'entry.unknownTitle' : 'entry.connectionTitle')}</h1>
        <p>{t(expired ? 'flow.rescan' : unknown ? 'entry.unknownBody' : error?.restoring ? 'flow.cartError' : 'entry.connectionBody')}</p>
        {tries >= rules['3.1D'].count && <p>{t('flow.offline')}</p>}
        {!unknown && !expired && (
          <Button onClick={retry}>{t('entry.retry')}</Button>
        )}
      </div>
    </main>
  );
}
