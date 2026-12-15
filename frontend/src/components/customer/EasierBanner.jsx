import { ChevronRight, PersonStanding } from 'lucide-react';
import { useTranslation } from 'react-i18next';

// The whole banner is one control. data-action sits on the wrapper so the guidance
// coordinator can point here (3.9A) without treating an in-place toggle as a failed tap.
export default function EasierBanner({ easier, busy, onToggle }) {
  const { t } = useTranslation();

  return (
    <div className="easier-banner-wrap" data-action="display">
      <button type="button" className="easier-banner" data-on={easier} disabled={busy} onClick={onToggle}>
        <span className="easier-banner-icon" aria-hidden="true">
          <PersonStanding size={20} strokeWidth={2.25} />
        </span>
        <span className="easier-banner-text">
          <strong>{t(easier ? 'flow.easyOnShort' : 'flow.easy')}</strong>
          {/* When on, the banner stays one row; the reassurance is still read aloud. */}
          <span className={easier ? 'visually-hidden' : undefined}>
            {t(easier ? 'flow.easyOnBody' : 'flow.easyShort')}
          </span>
        </span>
        <span className="easier-banner-action">
          {t(easier ? 'flow.standardSwitch' : 'flow.turnOn')}
          <ChevronRight size={17} strokeWidth={2.5} aria-hidden="true" />
        </span>
      </button>
    </div>
  );
}
