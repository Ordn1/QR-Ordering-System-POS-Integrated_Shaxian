import { ChevronLeft, ChevronRight, Columns2, Flame, Plus, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { matches, spice } from '../../lib/assistance';
import { peso } from '../../lib/format';
import { menuImageUrl } from '../../lib/menuImage';
import { useUiStore } from '../../store/uiStore';
import DishPlaceholder from '../shared/DishPlaceholder';

// Two uses: the automatic offer that the assistance coordinator raises (assist.food), and the
// Help me choose sheet (manual), which never consumes an automatic lookup.
export default function FoodHelp({ assist, catalog: { items, categories }, popular, onAdd, onOpen, manual = false }) {
  const { t, i18n } = useTranslation();
  const { recent, record } = assist;
  const food = manual ? null : assist.food;
  const available = items.filter(i => i.is_available);
  const find = id => available.find(i => i.item_id === id);
  const menuSize = useUiStore(s => s.display.menuSize);
  const pair = Boolean(food?.cart.length);
  const ranked = (food?.suggestions ?? popular?.item_ids ?? []).map(find).filter(Boolean);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(null);
  const defaultTab = food || manual ? (ranked.length ? 'popular' : 'filter') : '';
  const tab = selected ?? defaultTab;
  const [start, setStart] = useState(0);
  const [filters, setFilters] = useState({});
  const [swaps, setChoices] = useState(null);
  const choices = swaps ?? recent.filter(find).slice(0, 2);
  const row = useRef(null);
  const ref = useRef(null);
  const viewed = useRef(false);

  const name = item => item['name_' + i18n.language] || item.name_en;
  useEffect(() => {
    if (!food || !ref.current || viewed.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !document.hidden && !viewed.current) {
        viewed.current = true;
        record('shown');
        observer.disconnect();
      }
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [food, record]);
  if (!available.length || (pair && (!ranked.length || !food.cart.every(find)))) return null;
  const compare = tab === 'compare' && available.length >= 2;
  const results = pair || tab === 'popular' ? ranked : matches(items,filters);
  function filter(field, values, label) {
    return <label>{t('food.' + field)}
      <select value={filters[field] || ''} onChange={e => setFilters({ ...filters, [field]: e.target.value })}>
        <option value="">{t('food.any')}</option>
        {values.map(value => <option key={value} value={value}>{label(value)}</option>)}
      </select>
    </label>;
  }
  function card(item, index) {
    const src = menuImageUrl(item.image_filename);
    return <article key={item.item_id} className="food-card">
      <button className="food-preview" onClick={() => onOpen(item)} aria-label={name(item) + ' · ' + peso(item.price)}>
        <span className="food-photo">
          {src ? <img src={src} alt="" /> : <DishPlaceholder />}
          {!pair && tab === 'popular' && (manual
            ? !popular?.is_test && popular?.bestseller === item.item_id && <b>{t('popular.bestseller')}</b>
            : <b>#{index+1}</b>)}
        </span>
        <span className="food-name">{name(item)}</span>
      </button>
      <strong className="numeric">{peso(item.price)}</strong>
      {compare && <>
        <p>{item['description_' + i18n.language] || t('food.unknown')}</p>
        <p>{t('food.spice')} · {t('food.' + spice(item))}</p>
      </>}
      <button className="food-add" aria-label={t('menu.add') + ' ' + name(item)} onClick={() => {
        if (onAdd(item) && food) record('accepted', item.item_id);
      }}><Plus size={20} aria-hidden="true" /><span>{t('menu.add')}</span></button>
    </article>;
  }
  const views = [
    ['popular', Flame], ['filter', SlidersHorizontal],
    ...(available.length >= 2 ? [['compare', Columns2]] : []),
  ];
  const gallery = pair || tab === 'popular';
  const visible = menuSize === 'large' ? 1 : 2;
  const position = Math.min(start, Math.max(0, results.length - visible));
  function page(direction) {
    const width = row.current.firstElementChild.offsetWidth;
    row.current.scrollBy({ left: direction * (width + 12) });
  }
  return <section ref={ref} className={food ? 'food-help' : 'menu-discovery'}>
    {!pair && <div className="food-tabs">
      {views.map(([view, Icon]) =>
        <button key={view} aria-pressed={tab === view} onClick={() => {
          const next = view === tab && !manual ? '' : view;
          setSelected(next);
          setStart(0);
          if (food) {
            if (next) record('opened');
            else record('dismissed');
          } else assist.action('browse', next);
        }}><Icon size={16} aria-hidden="true" />{t('food.' + view)}</button>)}
    </div>}
    {food && <div className="food-heading">
      {pair ? <button aria-expanded={open} onClick={() => {
        if (!open) record('opened');
        setOpen(!open);
      }}>{open ? t('food.collapse') : t('food.pair', { name: food.cart.map(find).map(name).join(' + ') })}</button> :
        <h2>{t('food.start')}</h2>}
      <button onClick={() => record('dismissed')}>{t('food.hide')}<X size={16} /></button>
    </div>}
    {(pair ? open : tab) && <>
      {gallery && (food ?? popular)?.is_test && <p className="food-demo">{t('food.demo')}</p>}
      {!pair && tab === 'filter' && <div className="food-filters">
        {filter('category',categories.map(cat => cat.cat_id),id => name(categories.find(cat => cat.cat_id === id)))}
        {filter('heat',['mild','spicy'],key => t('food.' + key))}
        {filter('budget',[100,150,200,250,450],peso)}
        <button onClick={() => setFilters({})}>{t('food.clear')}</button>
      </div>}
      {compare ? <div className="food-compare">
        {[0,1].map(index => {
          const item = find(choices[index]);
          return <div key={index}>
            {item && card(item,index)}
            <label>{t(item ? 'food.swap' : 'food.choose')}
              <select value={item?.item_id ?? ''} onChange={e => {
                const next = choices.slice();
                next[index] = e.target.value;
                setChoices(next);
              }}>
                <option disabled value="">{t('food.choose')}</option>
                {available.filter(i => i.item_id !== choices[1-index]).map(i =>
                  <option key={i.item_id} value={i.item_id}>{name(i)}</option>)}
              </select>
            </label>
          </div>;
        })}
      </div> : <>
        {!results.length && <p role="status">{t(tab === 'popular' ? 'food.noRank' : 'food.none')}</p>}
        <div className={gallery ? 'food-row' : 'food-matches'} key={tab} ref={row}
          onScroll={event => {
            const node = event.currentTarget;
            const distance = node.firstElementChild?.offsetWidth + 12;
            if (distance) setStart(Math.round(node.scrollLeft / distance));
          }}>
          {results.map(card)}
        </div>
        {gallery && results.length > visible && <div className="food-pages">
          <button aria-label={t('food.prev')} disabled={position === 0}
            onClick={() => page(-1)}>
            <ChevronLeft size={17}/></button>
          <span>{visible === 1 ? position+1 : (position+1) + '–' + (position+visible)} / {results.length}</span>
          <button aria-label={t('food.next')} disabled={position + visible >= results.length}
            onClick={() => page(1)}>
            <ChevronRight size={17}/></button>
        </div>}
      </>}
    </>}
  </section>;
}
