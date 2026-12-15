import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useSessionStore } from '../../store/sessionStore';
import { toast } from '../../store/toastStore';
import Button from '../shared/Button';
import Modal from '../shared/Modal';

export default function CompanionForm({ onClose }) {
  const { t } = useTranslation();
  const addCompanion = useSessionStore((state) => state.addCompanion);
  const [name, setName] = useState('');
  const companions = useSessionStore((s) => s.session.companions);
  const duplicate = companions.some((person) => person.display_name?.toLowerCase() === name.trim().toLowerCase());
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      const session = await addCompanion(name.trim());
      const added = session.companions[session.companions.length - 1];
      await useSessionStore.getState().selectRecipient(added.device_id);
      toast.success(t('people.added', { name: added.display_name }));
      onClose();
    } catch (failure) {
      toast.error(failure.status === 409 ? t('flow.duplicate') : t('flow.failed'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={t('people.addTitle')}
      size="small"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" data-modal-cancel="true" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" disabled={!name.trim() || duplicate} loading={saving} onClick={save}>
            {t('people.addConfirm')}
          </Button>
        </>
      }
    >
      <label className="stack-2">{t('people.nameLabel')}
        <input className="text-input" value={name} maxLength={30}
          placeholder={t('people.nameHint')} onChange={(event) => setName(event.target.value)} />
      </label>
      {duplicate && <p role="alert">{t('flow.duplicate')}</p>}
    </Modal>
  );
}
