import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSessionStore } from '../../store/sessionStore';
import { useCartStore } from '../../store/cartStore';
import { toast } from '../../store/toastStore';

export default function PriorityDeclaration() {
  const { t } = useTranslation();
  const { session, declare } = useSessionStore();
  const lines = useCartStore(s => s.lines);
  const [saving, setSaving] = useState(false);
  async function change(id, choice) {
    setSaving(true);
    try { await declare(choice, { for_device_id: id }); }
    catch { toast.error(t('flow.failed')); }
    finally { setSaving(false); }
  }
  const people = [{ device_id: null, display_name: session.display_name || t('people.me'),
    declared_status: session.declared_priority_status }, ...session.companions];
  return <section className="priority-picker" aria-busy={saving}>
    <h2>{t('priority.open')}</h2>
    {people.filter(p => lines.some(l => l.for_device_id === p.device_id)).map(person =>
      <label key={person.device_id ?? 'me'}>
        {person.display_name}
        <select disabled={saving || person.has_ordered} value={person.declared_status}
          onChange={e => change(person.device_id, e.target.value)}>
          {['standard', 'senior', 'pwd', 'pregnant'].map(option =>
            <option key={option} value={option}>{t('priority.' + option)}</option>)}
        </select>
      </label>)}
    <p>{t('flow.eligibility')}</p>
  </section>;
}
