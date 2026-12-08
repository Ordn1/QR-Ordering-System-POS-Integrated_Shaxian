import { Plus } from 'lucide-react';
import { motion } from 'motion/react';
import { lazy, useEffect, useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { DWELL_THRESHOLD_SEC, DWELL_VISIBILITY_RATIO } from '../../lib/confusionConfig';
import { peso } from '../../lib/format';
import { useDragTilt } from '../../hooks/useDragTilt';
import { useMenuPhoto } from '../../hooks/useMenuPhoto';
import { useShowcase } from '../../hooks/useShowcase';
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
  recordDwell,
  trackAdd,
}) {
  const { t } = useTranslation();
  const { src, onError: onPhotoError } = useMenuPhoto(item.image_filename);
  const card = useRef(null);
  useEffect(() => {
    if (!recordDwell) return;
    let timer;
    let visible = false;
    const arm = () => {
      clearTimeout(timer);
      if (visible && !document.hidden) {
        timer = setTimeout(() => recordDwell(item.item_id, DWELL_THRESHOLD_SEC), DWELL_THRESHOLD_SEC * 1000);
      }
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.intersectionRatio >= DWELL_VISIBILITY_RATIO;
      arm();
    }, { threshold: DWELL_VISIBILITY_RATIO });
    observer.observe(card.current);
    document.addEventListener('visibilitychange', arm);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
      document.removeEventListener('visibilitychange', arm);
    };
  }, [item.item_id, recordDwell]);

  const photo = useRef(null);
  const photoBox = useRef(null);
  const menuSize = useUiStore((state) => state.display.menuSize);
  const steadyTaps = useUiStore((state) => state.display.steadyTaps);
  const showcase = useShowcase() && Boolean(src) && menuSize !== 'list';
  const { tilt, handlers } = useDragTilt();
  const [ready, setReady] = useState(false);
  const markReady = useCallback(() => setReady(true), []);

  return (
    <article ref={card} className="menu-card" data-item-id={item.item_id}>
      <button
        type="button"
        className="menu-card-tap"
        onClick={() => onOpen(item)}
        aria-label={name}
      >
        <motion.div
          ref={photoBox}
          className={`menu-card-photo${showcase && ready ? ' live' : ''}`}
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
          {description ? <p className="menu-card-desc">{description}</p> : null}
        </div>
      </button>
      <div className="menu-card-footer">
        <span className="menu-card-price numeric">{peso(item.price)}</span>
        {item.is_available ? (
          <button
            type="button"
            className="menu-card-add"
            ref={trackAdd?.('add')}
            onClick={(e) => {
              e.stopPropagation();
              onAdd(item, 1, photo.current);
            }}
            aria-label={t('menu.addToCart')}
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
