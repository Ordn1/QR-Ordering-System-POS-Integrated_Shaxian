import { ALargeSmall, CircleHelp, Search, Zap } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import LanguageSwitch from './LanguageSwitch';

// Opens the search sheet. It looks like a field so diners know where to type.
export function MenuSearchField({ disabled, onOpen }) {
  const { t } = useTranslation();
  return (
    <button type="button" className="menu-search" data-action="search" aria-haspopup="dialog"
      disabled={disabled} onClick={onOpen}>
      <Search size={20} strokeWidth={2} aria-hidden="true" />
      <span>{t('menu.searchPlaceholder')}</span>
    </button>
  );
}

// Food-selection help sits on the left. Screen help and language sit on the right.
// Screens without the menu banner get a Text size control instead of Help me choose.
export default function VisitUtilities({ onChoose, onDisplay, onHelp, onLanguage }) {
  const { t } = useTranslation();
  return (
    <div className={`visit-utilities${onChoose ? '' : ' visit-utilities-compact'}`}>
      {onChoose ? (
        <button type="button" className="help-choose" aria-haspopup="dialog" onClick={onChoose}>
          <Zap size={16} strokeWidth={2} fill="currentColor" aria-hidden="true" />
          {t('food.helpMe')}
        </button>
      ) : null}
      <div className="visit-utilities-end">
        {onDisplay ? (
          <button type="button" className="visit-display" data-action="display" aria-haspopup="dialog"
            onClick={onDisplay}>
            <ALargeSmall size={19} strokeWidth={2} aria-hidden="true" />
            <span>{t('display.short')}</span>
          </button>
        ) : null}
        <button type="button" className="visit-help" aria-haspopup="dialog" onClick={onHelp}>
          <CircleHelp size={18} strokeWidth={2} aria-hidden="true" />
          <span className="visit-help-label">{t('nav.help')}</span>
        </button>
        <LanguageSwitch onChange={onLanguage} />
      </div>
    </div>
  );
}
