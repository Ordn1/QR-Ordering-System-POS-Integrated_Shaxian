import { ChevronDown } from 'lucide-react';
import { lazy, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useOutletContext } from 'react-router-dom';

import CategoryIcon from '../../components/customer/CategoryIcon';
import FoodHelp from '../../components/customer/FoodHelp';
import ItemDetailSheet from '../../components/customer/ItemDetailSheet';
import MenuItemCard from '../../components/customer/MenuItemCard';
import PopularPicks from '../../components/customer/PopularPicks';
import ShowcaseBoundary from '../../components/customer/ShowcaseBoundary';
import Button from '../../components/shared/Button';
import Modal from '../../components/shared/Modal';
import { useShowcase } from '../../hooks/useShowcase';
import { flyToCart } from '../../lib/flyToCart';
import { useUiStore } from '../../store/uiStore';

const MenuShowcase = lazy(() => import('../../components/customer/MenuShowcase'));

const NAME_BY_LANGUAGE = { en: 'name_en', fil: 'name_fil', bis: 'name_bis' };
const DESCRIPTION_BY_LANGUAGE = {
  en: 'description_en',
  fil: 'description_fil',
  bis: 'description_bis',
};

export default function CustomerMenuPage() {
  const { t, i18n } = useTranslation();
  const { catalog: { categories, items }, popular, activeCategory: selection, setActiveCategory,
    assist, toggleLayout, viewing, closeDish, openDish, failures, reload, addItem, callStaff, loading } = useOutletContext();
  const activeCategory = selection ?? categories[0]?.cat_id;
  const [picking, setPicking] = useState(false);
  function select(id) {
    if (activeCategory !== id) assist.action('category', id, activeCategory);
    setActiveCategory(id);
    setPicking(false);
  }
  const { easier, menuSize } = useUiStore((state) => state.display);
  const showcase = useShowcase();
  const tabsRef = useRef(null);
  const nameKey = NAME_BY_LANGUAGE[i18n.language] ?? 'name_en';
  const descriptionKey = DESCRIPTION_BY_LANGUAGE[i18n.language] ?? 'description_en';
  const shown = items.filter((item) => item.cat_id === activeCategory);

  function onAdd(item, qty = 1, photo = null) {
    if (!addItem(item, qty)) return false;
    flyToCart(photo);
    return true;
  }

  if (failures) return <main className="customer-page" role="alert">
    <p>{t('flow.menuError')}</p>{failures > 2 && <p>{t('flow.offline')}</p>}
    <Button onClick={reload}>{t('entry.retry')}</Button>
  </main>;
  if (loading) return <main className="customer-page" aria-busy="true">{t('flow.menuLoading')}</main>;
  return (
    <main className="customer-page browse-menu">
      <h1 className="visually-hidden">{t('menu.title')}</h1>
      {/* Offered by the assistance coordinator only after the hesitation signals are met. */}
      {assist.food ? (
        <FoodHelp key={assist.food.offer_id} assist={assist} popular={popular}
          catalog={{ items, categories }} onAdd={onAdd} onOpen={openDish} />
      ) : null}

      {/* Easier Mode drops the permanent carousel. Help me choose still lists the most ordered. */}
      {!easier && menuSize !== 'large' ? (
        <PopularPicks popular={popular} items={items} categories={categories} onAdd={onAdd} onOpen={openDish} />
      ) : null}

      <button
        type="button"
        className="menu-category-picker" data-action="categories"
        aria-haspopup="dialog"
        onClick={() => setPicking(true)}
      >
        <span className="menu-category-picker-text">
          <span className="menu-category-picker-label">{t('menu.category')}</span>
          <span className="menu-category-picker-name">
            {categories.find((category) => category.cat_id === activeCategory)?.[nameKey]}
          </span>
        </span>
        <ChevronDown size={22} strokeWidth={1.75} aria-hidden="true" />
      </button>

      <div className="menu-category-tabs" role="tablist" aria-label={t('menu.category')} data-action="categories" ref={tabsRef}>
        {categories.map((category) => {
          const selected = category.cat_id === activeCategory;
          return (
            <button
              key={category.cat_id}
              tabIndex={selected ? 0 : -1}
              onKeyDown={e => {
                if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
                const next = (categories.indexOf(category) + (e.key === 'ArrowLeft' ? -1 : 1) + categories.length) % categories.length;
                select(categories[next].cat_id);
                tabsRef.current.children[next]?.focus();
              }}
              type="button"
              role="tab"
              className="menu-category-tab"
              aria-selected={selected}
              onClick={() => select(category.cat_id)}
            >
              <CategoryIcon name={category.name_en} size={16} className="menu-category-icon" />
              {category[nameKey]}
            </button>
          );
        })}
      </div>

      <div className="menu-grid-stage">
        <div className="menu-grid">
            {shown.map((item) => (
              <MenuItemCard
                key={item.item_id}
                item={item}
                name={item[nameKey]}
                description={item[descriptionKey] ?? item.description_en}
                onAdd={onAdd}
                onOpen={openDish}
              />
            ))}
            {shown.length === 0 ? <p className="customer-empty">{t(categories.length ? 'flow.categoryGone' : 'menu.empty')}</p> : null}
        </div>
      </div>

      {picking ? (
        <Modal sheet title={t('menu.chooseCategory')} onClose={() => setPicking(false)}>
          <div className="category-sheet-list">
            {categories.map((category) => (
              <button
                key={category.cat_id}
                type="button"
                className="category-sheet-option"
                aria-current={category.cat_id === activeCategory}
                onClick={() => {
                  select(category.cat_id);
                  setPicking(false);
                }}
              >
                {category[nameKey]}
                <span className="category-sheet-count">
                  {t('menu.dishCount', {
                    count: items.filter((item) => item.cat_id === category.cat_id).length,
                  })}
                </span>
              </button>
            ))}
          </div>
        </Modal>
      ) : null}

      {showcase ? (
        <ShowcaseBoundary>
          <MenuShowcase />
        </ShowcaseBoundary>
      ) : null}

      {viewing ? (
        <ItemDetailSheet
          key={viewing.item_id}
          item={viewing} callStaff={callStaff} assist={assist} toggleLayout={toggleLayout}
          name={viewing[nameKey]}
          description={viewing[descriptionKey] ?? viewing.description_en}
          onAdd={(item, qty, photo) => {
            if (onAdd(item, qty, photo)) closeDish();
          }}
          onClose={() => {
            closeDish();
            assist.action('back', viewing.item_id);
          }}
        />
      ) : null}

    </main>
  );
}
