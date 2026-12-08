import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useParams } from 'react-router-dom';
import TableOpenError from '../../components/customer/TableOpenError';
import { useSessionStore } from '../../store/sessionStore';

export default function TableEntryPage() {
  const { qrToken } = useParams();
  const { t } = useTranslation();
  const open = useSessionStore((state) => state.open);
  const session = useSessionStore((state) => state.session);
  const status = useSessionStore((state) => state.status);
  const error = useSessionStore((state) => state.qrToken === qrToken ? state.openError : null);
  const [opened, setOpened] = useState(null);
  useEffect(() => {
    let active = true;
    open(qrToken).then(() => { if (active) setOpened(qrToken); }).catch(() => {});
    return () => { active = false; };
  }, [open, qrToken]);

  if (opened === qrToken && session && !session.ended) {
    return <Navigate to={`/t/${qrToken}/menu`} replace />;
  }

  if (status === 'failed' && error) {
    return <TableOpenError error={error} retry={() => {
      open(qrToken).then(() => setOpened(qrToken)).catch(() => {});
    }} />;
  }

  return (
    <main className="entry-page">
      <div className="entry-hero-card">
        <div className="entry-logo-wrap">
          <img className="entry-logo" src="/logos/ramyeonbar99-emblem.png" alt="" />
        </div>
        <p className="eyebrow">{t('entry.eyebrow')}</p>

        {session ? (
          <div className="entry-table-pill numeric">
            <span>{t('menu.table', { number: session.table_number })}</span>
          </div>
        ) : null}

        <span className="entry-rule" aria-hidden="true" />
        <div className="entry-status-wrap">
          <span className="btn-spinner entry-spinner" role="status" aria-label="Loading" />
          <p className="entry-note">{t('entry.starting')}</p>
        </div>
      </div>
    </main>
  );
}
