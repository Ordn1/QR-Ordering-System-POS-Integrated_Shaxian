import { BellRing, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';

// Restaurant identity, the table the code opened and the Call Staff control.
export default function VisitHeader({ session, callLabel, callShort, onCall }) {
  const { t } = useTranslation();
  const companions = session.companions.length;
  // device_count counts phones only; companions lists the people this phone added.
  const group = session.group_mode
    ? t('group.activePhones', { count: session.device_count })
    : companions > 0 ? t('group.activePeople', { count: companions + 1 }) : null;

  return (
    <header className="customer-header visit-header" data-group={Boolean(group)}>
      <div className="visit-brand">
        <img src="/logos/ramyeonbar99-emblem.png" alt="" width="52" height="52" />
        <div className="visit-brand-text">
          <strong className="visit-brand-name">{t('flow.brand')}</strong>
          <span className="visit-table">
            <span>{t('menu.table', { number: session.table_number })}</span>
            {group ? (
              <>
                <span className="visit-table-dot" aria-hidden="true">•</span>
                <span className="visit-table-group">
                  <Users size={14} strokeWidth={2.25} aria-hidden="true" />
                  {group}
                </span>
              </>
            ) : null}
          </span>
        </div>
      </div>
      <button type="button" className="visit-call" data-called={Boolean(callShort)} onClick={onCall}
        aria-haspopup="dialog">
        <BellRing size={19} strokeWidth={2} aria-hidden="true" />
        {/* A call in progress shows one or two words; the full sentence is still announced. */}
        <span aria-hidden="true">{callShort || callLabel}</span>
        <span role="status" className="visually-hidden">{callLabel}</span>
      </button>
    </header>
  );
}
