import { Box, Image as ImageIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { lazy, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { peso } from '../../lib/format';
import { useMenuPhoto } from '../../hooks/useMenuPhoto';
import { useShowcase } from '../../hooks/useShowcase';
import { menuDepthUrl } from '../../lib/menuImage';
import { DURATION, MOVE } from '../../lib/motion';
import { companionName } from '../../lib/shareLabel';
import { useCartStore } from '../../store/cartStore';
import { useSessionStore } from '../../store/sessionStore';
import { spice } from '../../lib/assistance';
import Badge from '../shared/Badge';
import Button from '../shared/Button';
import Modal from '../shared/Modal';
import QtyStepper from '../shared/QtyStepper';
import DishPlaceholder from '../shared/DishPlaceholder';
import ShowcaseBoundary from './ShowcaseBoundary';

const DishStage = lazy(() => import('./DishStage'));

export default function ItemDetailSheet({ item, name, description, onAdd, onClose, callStaff, assist, toggleLayout }) {
  const { t } = useTranslation();
  const orderingFor = useCartStore((state) => state.orderingFor);
  const session = useSessionStore(state => state.session);
  const forName = companionName(session, orderingFor) || (session.group_mode || session.companions.length ?
    session.display_name || t('people.me') : null);
  const [qty, setQty] = useState(1);
  const photo = useRef(null);
  const { src, onError: onPhotoError } = useMenuPhoto(item.image_filename);
  const totalPrice = Number(item.price) * qty;
  const showcase = useShowcase() && Boolean(src);
  const [settled, setSettled] = useState(false);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState('solid');
  const markReady = useCallback(() => setReady(true), []);

  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), DURATION.move * 1000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <Modal
      sheet
      title={name}
      onClose={onClose}
      footer={
        item.is_available ? (
          <div className="item-detail-footer-content">
            <QtyStepper
              value={qty}
              onChange={setQty}
              itemLabel={name}
            />
            <Button
              data-action="add" data-dish={item.item_id} variant="add-to-cart"
              onClick={() => onAdd(item, qty, photo.current)}
            >
              {t('menu.addToCart')} · {peso(totalPrice)}
            </Button>
          </div>
        ) : (
          <Badge value="sold out" label={t('menu.soldOut')} />
        )
      }
    >
      {assist.prompt}
      <motion.div
        className={`item-detail-media${showcase && ready && view === 'solid' ? ' live' : ''}`}
        layoutId={`photo-${item.item_id}`}
        transition={MOVE}
      >
        {src ? (
          <motion.img ref={photo} src={src} alt="" onError={onPhotoError} layout transition={MOVE} />
        ) : (
          <DishPlaceholder />
        )}
        {showcase && settled ? (
          <ShowcaseBoundary>
            <DishStage
              image={src}
              depth={menuDepthUrl(item.image_filename)}
              steam={item.is_hot}
              onReady={markReady}
            />
          </ShowcaseBoundary>
        ) : null}
        {showcase && ready ? (
          <button
            type="button"
            className="toggle-btn item-detail-view-toggle"
            aria-label={t(view === 'solid' ? 'menu.viewPhoto' : 'menu.view3d')}
            title={t(view === 'solid' ? 'menu.viewPhoto' : 'menu.view3d')}
            onClick={() => setView(view === 'solid' ? 'photo' : 'solid')}
          >
            {view === 'solid' ? <ImageIcon size={18} strokeWidth={1.75} /> : <Box size={18} strokeWidth={1.75} />}
          </button>
        ) : null}
      </motion.div>

      <div className="item-detail-header-row">
        <h3 className="item-detail-title">{name}</h3>
        <p className="item-detail-price numeric">{peso(item.price)}</p>
      </div>
      {item.name_ko ? (
        <p className="dish-name-ko item-detail-name-ko" lang="ko">
          {item.name_ko}
        </p>
      ) : null}

      {description ? <p className="item-detail-description">{description}</p> : null}

      {forName ? <p className="item-detail-for">{t('people.addingFor', { name: forName })}</p> : null}

      <p>{t('food.spice')} · {t(`food.${spice(item)}`)}</p>
      {!description && <p>{t('food.unknown')}</p>}
      <details className="dish-help" onToggle={e => { if (e.currentTarget.open) assist.action('help'); }}>
        <summary>{t('nav.help')}</summary>
        <p>{t('flow.dish')}</p>
        <Button variant="secondary" onClick={toggleLayout}>{t(session.easier ? 'flow.standardBack' : 'flow.easy')}</Button>
        <Button variant="secondary" onClick={callStaff}>{t('flow.ask')}</Button>
      </details>
      <Button variant="secondary" data-action="back" onClick={onClose}>{t('flow.back')}</Button>
    </Modal>
  );
}
