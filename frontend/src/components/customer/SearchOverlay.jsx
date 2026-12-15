import Modal from '../shared/Modal';
import Button from '../shared/Button';
import { rules } from '../../lib/guidance';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { peso } from '../../lib/format';
import { menuImageUrl } from '../../lib/menuImage';
import DishPlaceholder from '../shared/DishPlaceholder';

const NAME_BY_LANGUAGE = { en: 'name_en', fil: 'name_fil', bis: 'name_bis' };

export default function SearchOverlay({ items, language, onSelect, onAdd, onClose }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const [settled, setSettled] = useState('');
  useEffect(() => {
    const id = setTimeout(() => setSettled(query), rules['3.2C'].ms);
    return () => clearTimeout(id);
  }, [query]);
  const nameKey = NAME_BY_LANGUAGE[language] ?? 'name_en';
  const normalised = query.toLowerCase().trim();
  const results = normalised
    ? items.filter((item) => {
        const name = (item[nameKey] || item.name_en || '').toLowerCase();
        return (
          name.includes(normalised) ||
          (item.name_ko || '').includes(normalised)
        );
      })
    : [];

  return (
    <Modal sheet title={t('search.title')} onClose={onClose}
      footer={<Button variant="secondary" onClick={onClose}>{t('search.close')}</Button>}>
          <input aria-label={t('search.title')}
            ref={inputRef}
            type="text"
            className="search-overlay-input"
            placeholder={t('search.placeholder')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
      <div className="search-overlay-results">
        {normalised && settled === query && results.length === 0 ? (
          <p className="search-overlay-empty">{t('food.empty')}</p>
        ) : null}
        {results.map((item) => {
          const src = menuImageUrl(item.image_filename);
          return (
            <div className="result-row" key={item.item_id}>
            <button
              type="button"
              className="search-result-item"
              onClick={() => {
                onSelect(item);
                onClose();
              }}
            >
              <div className="search-result-thumb">
                {src ? <img src={src} alt="" loading="lazy" /> : <DishPlaceholder />}
              </div>
              <div className="search-result-info">
                <span className="search-result-name">{item[nameKey] || item.name_en}</span>
                <span className="search-result-price numeric">{peso(item.price)}</span>
              </div>
            </button>
            {item.is_available ?
              <Button onClick={() => { if (onAdd(item)) onClose(); }}>{t('menu.add')}</Button>
              : <span>{t('menu.soldOut')}</span>}
            </div>
          );
        })}
      </div>
    </Modal>
  );
}
