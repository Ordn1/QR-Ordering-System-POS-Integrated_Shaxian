import { Flame, Plus } from 'lucide-react';
import { motion } from 'motion/react';
import { lazy, useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { peso } from '../../lib/format';
import { useDragTilt } from '../../hooks/useDragTilt';
import { useMenuPhoto } from '../../hooks/useMenuPhoto';
import { useShowcase } from '../../hooks/useShowcase';
import { spice } from '../../lib/assistance';
import { menuDepthUrl } from '../../lib/menuImage';
import { MOVE } from '../../lib/motion';
import { useUiStore } from '../../store/uiStore';
import Badge from '../shared/Badge';
import DishPlaceholder from '../shared/DishPlaceholder';
import ShowcaseBoundary from './ShowcaseBoundary';

const DishView = lazy(() => import('./DishView'));

export default function MenuItemCard({
  item,
  name,
  description,
  onAdd,
  onOpen,
}) {
  const { t } = useTranslation();
  const { src, onError: onPhotoError } = useMenuPhoto(item.image_filename);
  const card = useRef(null);
  const photo = useRef(null);
  const photoBox = useRef(null);
  const menuSize = useUiStore((state) => state.display.menuSize);
  const steadyTaps = useUiStore((state) => state.display.steadyTaps);
  const showcase = useShowcase() && Boolean(src) && menuSize !== 'list';
  const { tilt, handlers } = useDragTilt();
  const [ready, setReady] = useState(false);
  const markReady = useCallback(() => setReady(true), []);

  return (
    <article ref={card} className="menu-card" data-item-id={item.item_id} data-sold-out={!item.is_available}>
      <button
        type="button"
        className="menu-card-tap"
        onClick={() => onOpen(item)}
        aria-label={name + ' · ' + peso(item.price)}
      >
        <motion.div
          ref={photoBox}
          className={`menu-card-photo dish-photo${showcase && ready ? ' live' : ''}`}
          layoutId={`photo-${item.item_id}`}
          transition={MOVE}
          {...(showcase && !steadyTaps ? handlers : {})}
        >
          {src ? (
            <motion.img
              ref={photo}
              src={src}
              alt=""
              loading="lazy"
              onError={onPhotoError}
              layout
              transition={MOVE}
            />
          ) : (
            <DishPlaceholder />
          )}
          {showcase ? (
            <ShowcaseBoundary>
              <DishView
                track={photoBox}
                image={src}
                depth={menuDepthUrl(item.image_filename)}
                steam={item.is_hot}
                tilt={tilt}
                onReady={markReady}
              />
            </ShowcaseBoundary>
          ) : null}
        </motion.div>
        <div className="menu-card-body">
          <div className="menu-card-heading">
            <h3 className="menu-card-name">{name}</h3>
            <span className="menu-card-price-top numeric" aria-hidden="true">
              {peso(item.price)}
            </span>
          </div>
          {item.name_ko ? (
            <p className="dish-name-ko" lang="ko">
              {item.name_ko}
            </p>
          ) : null}
          {spice(item) === 'spicy' || description ? (
            <p className="menu-card-desc">
              {spice(item) === 'spicy' ? (
                <span className="dish-flag">
                  <Flame size={13} strokeWidth={2.25} aria-hidden="true" />
                  {t('food.spicy')}
                </span>
              ) : null}
              {description}
            </p>
          ) : null}
        </div>
      </button>
      <div className="menu-card-footer">
        <span className="menu-card-price numeric">{peso(item.price)}</span>
        {item.is_available ? (
          <button
            type="button"
            className="menu-card-add"
            data-action="add"
            onClick={(e) => {
              e.stopPropagation();
              onAdd(item, 1, photo.current);
            }}
            aria-label={`${t('menu.addToCart')} · ${name}`}
          >
            <Plus size={18} strokeWidth={2.5} aria-hidden="true" />
            <span className="menu-card-add-label">{t('menu.add')}</span>
          </button>
        ) : (
          <Badge value="sold out" label={t('menu.soldOut')} />
        )}
      </div>
    </article>
  );
}
