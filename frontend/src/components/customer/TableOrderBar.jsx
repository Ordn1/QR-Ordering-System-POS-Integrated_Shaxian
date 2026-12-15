import { ArrowRight, ShoppingCart, Undo2 } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { peso } from '../../lib/format';

// Floating summary above the bottom navigation. Count and total come from the live basket
// plus, in a group, the other phones' saved drafts.
export default function TableOrderBar({ label, count, total, onOpen, onUndo }) {
  const { t } = useTranslation();
  const bar = useRef(null);

  // A long label (Filipino, Bisaya, large text) moves the count and total to a second line.
  // Mark that so the separator does not start the new line.
  useEffect(() => {
    const node = bar.current;
    const mark = () => {
      const [main, meta] = node.children;
      node.dataset.wrapped = String(meta.offsetTop > main.offsetTop + 4);
    };
    mark();
    const observer = new ResizeObserver(mark);
    observer.observe(node);
    return () => observer.disconnect();
  }, [label, count, total]);

  return (
    <div className="table-order">
      {onUndo ? (
        <button type="button" className="table-order-undo" aria-haspopup="dialog" onClick={onUndo}>
          <Undo2 size={16} strokeWidth={2.25} aria-hidden="true" />
          {t('assist.undo')}
        </button>
      ) : null}
      <button ref={bar} type="button" className="table-order-bar floating-cart-pill" onClick={onOpen}>
        <span className="table-order-main">
          <ShoppingCart size={19} strokeWidth={2} aria-hidden="true" />
          <span className="table-order-label">{label}</span>
        </span>
        <span className="table-order-meta">
          <span className="table-order-dot" aria-hidden="true">•</span>
          <span className="table-order-count numeric" aria-live="polite">{t('cart.itemCount', { count })}</span>
          <span className="table-order-dot" aria-hidden="true">•</span>
          <span className="table-order-total floating-cart-price numeric">{peso(total)}</span>
          <ArrowRight size={18} strokeWidth={2.25} aria-hidden="true" />
        </span>
      </button>
    </div>
  );
}
