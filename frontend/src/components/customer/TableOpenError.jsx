import { useTranslation } from 'react-i18next';

import Button from '../shared/Button';

export default function TableOpenError({ error, retry }) {
  const { t } = useTranslation();
  const unknown = error?.status === 404 || Boolean(error?.fieldErrors?.qr_token);
  return (
    <main className="customer-notice">
      <div className="entry-card entry-failed-card">
        <h1>{t(unknown ? 'entry.unknownTitle' : 'entry.connectionTitle')}</h1>
        <p>{t(unknown ? 'entry.unknownBody' : 'entry.connectionBody')}</p>
        {!unknown && (
          <Button onClick={retry}>{t('entry.retry')}</Button>
        )}
      </div>
    </main>
  );
}
