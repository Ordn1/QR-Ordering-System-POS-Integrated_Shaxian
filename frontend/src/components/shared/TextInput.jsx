import { Eye, EyeOff } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { guardInput } from '../../lib/inputClasses';

const COUNTER_THRESHOLD = 0.8;

export default function TextInput({
  label,
  required = false,
  error,
  maxLength,
  value = '',
  hint,
  inputClass,
  icon: Icon,
  type = 'text',
  ...rest
}) {
  const { t } = useTranslation();
  const id = useId();
  const [revealed, setRevealed] = useState(false);
  const secret = type === 'password';
  const showCounter =
    maxLength !== undefined && value.length >= maxLength * COUNTER_THRESHOLD;
  const wrapClass = [
    'text-input-wrap',
    Icon ? 'has-icon' : '',
    secret ? 'has-reveal' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label}
        {required ? <span className="mark-dot" aria-hidden="true" /> : null}
        {required ? <span className="visually-hidden">{t('common.required')}</span> : null}
      </label>
      <div className={wrapClass}>
        {Icon ? <Icon className="text-input-icon" size={18} strokeWidth={1.75} aria-hidden="true" /> : null}
        <input
          id={id}
          className="text-input"
          type={secret && revealed ? 'text' : type}
          maxLength={maxLength}
          value={value}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          placeholder={hint}
          onBeforeInput={inputClass ? guardInput(inputClass) : undefined}
          {...rest}
        />
        {secret ? (
          <button
            type="button"
            className="text-input-reveal"
            aria-pressed={revealed}
            aria-label={t(revealed ? 'auth.hidePassword' : 'auth.showPassword')}
            onClick={() => setRevealed((current) => !current)}
          >
            {revealed ? <EyeOff size={18} strokeWidth={1.75} /> : <Eye size={18} strokeWidth={1.75} />}
          </button>
        ) : null}
      </div>
      {showCounter ? (
        <span className="field-counter numeric">
          {value.length} / {maxLength}
        </span>
      ) : null}
      {error ? (
        <span className="field-error" id={`${id}-error`} role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
