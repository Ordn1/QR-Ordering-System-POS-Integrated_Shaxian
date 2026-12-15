import { CupSoda, Drumstick, Flame, HandPlatter, Soup, UtensilsCrossed } from 'lucide-react';

// A kimbap slice held in chopsticks, drawn on Lucide's 24px grid to match the other icons.
function KimbapRoll({ size = 24, strokeWidth = 2, ...props }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <circle cx="9" cy="15" r="6" />
      <circle cx="9" cy="15" r="2" />
      <path d="M12.5 8.5 20 2M15.5 11 22 6" />
    </svg>
  );
}

// Categories are managed in the admin, so match on the English name and fall back to cutlery.
const MATCHERS = [
  [/kimbap|gimbap/, KimbapRoll],
  [/tteok|snack/, Flame],
  [/rice|bowl|noodle|ramyeon|soup/, Soup],
  [/chicken/, Drumstick],
  [/side/, HandPlatter],
  [/drink|beverage|tea|coffee|juice/, CupSoda],
];

export default function CategoryIcon({ name = '', size = 16, ...props }) {
  const label = name.toLowerCase();
  const Icon = MATCHERS.find(([pattern]) => pattern.test(label))?.[1] ?? UtensilsCrossed;
  return <Icon size={size} strokeWidth={2} aria-hidden="true" {...props} />;
}
