export function spice(item) {
  const flags = item.dietary_flags?.toLowerCase().split(/[,\s]+/) || [];
  return ['mild', 'spicy'].find(flag => flags.includes(flag)) || 'unknown';
}

export function matches(items, { category, heat, budget }) {
  return items.filter(item => item.is_available && (!category || item.cat_id === category)
    && (!heat || spice(item) === heat) && (!budget || Number(item.price) <= Number(budget))).slice(0, 3);
}

export function eligible(target) {
  if (!target?.isConnected || target.matches(':disabled,[aria-disabled="true"]') ||
    target.closest('[inert],[hidden],[aria-hidden="true"]')) return false;
  const modal = [...document.querySelectorAll('[role="dialog"]')].at(-1);
  if (modal && !modal.contains(target)) return false;
  const style = getComputedStyle(target);
  const { left, top, width, height } = target.getBoundingClientRect();
  const x = left + width / 2;
  const y = top + height / 2;
  return width > 0 && height > 0 && style.visibility === 'visible' && style.opacity !== '0' &&
    style.pointerEvents !== 'none' && target.contains(document.elementFromPoint(x, y));
}

export function nearest(x, y, limit) {
  const root = document.querySelector('[role="dialog"]') || document.querySelector('.customer-shell');
  let best = null;
  for (const button of root.querySelectorAll('button,a[href],select,input')) {
    const rect = button.getBoundingClientRect();
    const distance = Math.hypot(Math.max(rect.left - x, 0, x - rect.right), Math.max(rect.top - y, 0, y - rect.bottom));
    if (distance && distance <= limit && eligible(button)) {
      best = distance === limit && best ? null : button;
      limit = distance;
    }
  }
  return best;
}
