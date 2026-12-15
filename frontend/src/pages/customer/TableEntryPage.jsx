import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useParams } from 'react-router-dom';
import { useSessionStore } from '../../store/sessionStore';
import { rules } from '../../lib/guidance';
import TableOpenError from '../../components/customer/TableOpenError';

export default function TableEntryPage() {
  const { qrToken } = useParams();
  const open = useSessionStore((s) => s.open);
  const [opened, setOpened] = useState(null);
  useEffect(() => {
    let active = true;
    open(qrToken).then(() => { if (active) setOpened(qrToken); }).catch(() => {});
    return () => { active = false; };
  }, [open, qrToken]);
  if (opened === qrToken) return <Navigate to={'/t/' + qrToken + '/menu'} replace />;
  return <Opening retry={() => open(qrToken).then(() => setOpened(qrToken)).catch(() => {})} />;
}

export function Opening({ retry }) {
  const { t } = useTranslation();
  const error = useSessionStore((s) => s.openError);
  const [seconds, setSeconds] = useState(0);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    const id = setInterval(() => { if (!document.hidden && !error) setSeconds(n => n + 1); }, 1000);
    return () => clearInterval(id);
  }, [error]);
  if (error) return <TableOpenError error={error} tries={tries} retry={() => {
    setTries(tries + 1);
    setSeconds(0);
    retry();
  }} />;
  return <main className="entry-page">
    <div className="entry-status-wrap" role="status">
      <span className="btn-spinner entry-spinner" />
      <p>{t(seconds * 1000 >= rules['3.1B'].wifi ? 'flow.wifi' : seconds * 1000 >= rules['3.1B'].ms ? 'flow.opening' : 'entry.starting')}</p>
    </div>
  </main>;
}
