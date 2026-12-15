import { ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { useSessionStore } from '../../store/sessionStore';
import { toast } from '../../store/toastStore';

const LANGUAGES = [
  { code: 'en', short: 'EN' },
  { code: 'fil', short: 'FIL' },
  { code: 'bis', short: 'BIS' },
];

export default function LanguageSwitch({ onChange }) {
  const { t, i18n } = useTranslation();
  const setLanguage = useSessionStore((state) => state.setLanguage);

  return (
    <label className="visit-language">
      <span aria-hidden="true">{LANGUAGES.find(lang => lang.code === i18n.language)?.short}</span>
      <ChevronDown size={16} strokeWidth={2.25} aria-hidden="true" />
      <select value={i18n.language} aria-label={t('language.label')}
        onChange={async event => {
          const language = event.target.value;
          const previous = i18n.language;
          try {
            await setLanguage(language);
            onChange(language, previous);
          } catch { toast.error(t('flow.failed')); }
        }}>
        {LANGUAGES.map(lang => <option key={lang.code} value={lang.code}>{t('language.' + lang.code)}</option>)}
      </select>
    </label>
  );
}
