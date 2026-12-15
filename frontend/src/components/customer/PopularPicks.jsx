import { ChevronLeft, ChevronRight, Flame, Plus } from 'lucide-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useMenuPhoto } from '../../hooks/useMenuPhoto';
import { spice } from '../../lib/assistance';
import { peso } from '../../lib/format';
import { prefersReducedMotion } from '../../lib/motion';
import DishPlaceholder from '../shared/DishPlaceholder';
import CategoryIcon from './CategoryIcon';

const VISIBLE = 2;

function Pick({ item, name, category, categoryName, bestseller, onAdd, onOpen }) {
  const { t } = useTranslation();
  const { src, onError } = useMenuPhoto(item.image_filename);
  const photo = useRef(null);

  return (
    <li className="popular-card" data-popular-id={item.item_id}>
      <button type="button" className="popular-open" onClick={() => onOpen(item)}>
        <span className="popular-photo dish-photo">
          {src ? <img ref={photo} src={src} alt="" loading="lazy" onError={onError} /> : <DishPlaceholder />}
          {bestseller ? (
            <span className="popular-badge">
              <Flame size={13} strokeWidth={2.25} fill="currentColor" aria-hidden="true" />
              {t('popular.bestseller')}
            </span>
          ) : null}
        </span>
        <span className="popular-name">{name}</span>
        <span className="popular-price numeric">{peso(item.price)}</span>
        <span className="popular-meta">
          <CategoryIcon name={category?.name_en} size={14} />
          <span>{categoryName}{spice(item) === 'spicy' ? ` · ${t('food.spicy')}` : ''}</span>
        </span>
      </button>
      <button type="button" className="popular-add" aria-label={`${t('menu.addToCart')} · ${name}`}
        onClick={() => onAdd(item, 1, photo.current)}>
        <Plus size={22} strokeWidth={2.5} aria-hidden="true" />
      </button>
    </li>
  );
}

// General menu discovery ranked by completed sales. Independent of the Apriori offers.
export default function PopularPicks({ popular, items, categories, onAdd, onOpen }) {
  const { t, i18n } = useTranslation();
  const track = useRef(null);
  const [position, setPosition] = useState(0);
  const picks = (popular?.item_ids ?? [])
    .map(id => items.find(item => item.item_id === id && item.is_available))
    .filter(Boolean);
  if (!picks.length) return null;

  const label = entry => entry?.['name_' + i18n.language] || entry?.name_en;
  const pages = Math.ceil(picks.length / VISIBLE);
  const last = Math.max(0, picks.length - VISIBLE);
  const page = Math.min(pages, Math.ceil(Math.min(position, last) / VISIBLE) + 1);

  function step() {
    const node = track.current;
    const gap = parseFloat(getComputedStyle(node).columnGap) || 0;
    return (node.firstElementChild?.offsetWidth ?? 0) + gap;
  }
  function turn(direction) {
    track.current.scrollBy({ left: direction * VISIBLE * step(), behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }

  return (
    <section className="popular-picks" aria-labelledby="popular-title">
      <div className="popular-head">
        <h2 id="popular-title" className="popular-title">
          <Flame size={21} strokeWidth={2} fill="currentColor" aria-hidden="true" />
          {t('popular.title')}
        </h2>
        {pages > 1 ? (
          <div className="popular-pager">
            <button type="button" aria-label={t('food.prev')} disabled={position <= 0} onClick={() => turn(-1)}>
              <ChevronLeft size={20} strokeWidth={2} aria-hidden="true" />
            </button>
            <span className="numeric" aria-live="polite">{t('popular.page', { page, pages })}</span>
            <button type="button" aria-label={t('food.next')} disabled={position >= last} onClick={() => turn(1)}>
              <ChevronRight size={20} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>
      {popular.is_test ? <p className="food-demo">{t('food.demo')}</p> : null}
      <ul className="popular-track" ref={track}
        onScroll={event => {
          const distance = step();
          if (distance) setPosition(Math.round(event.currentTarget.scrollLeft / distance));
        }}>
        {picks.map(item => {
          const category = categories.find(cat => cat.cat_id === item.cat_id);
          return (
            <Pick key={item.item_id} item={item} name={label(item)} category={category}
              categoryName={label(category)} bestseller={!popular.is_test && popular.bestseller === item.item_id}
              onAdd={onAdd} onOpen={onOpen} />
          );
        })}
      </ul>
    </section>
  );
}
