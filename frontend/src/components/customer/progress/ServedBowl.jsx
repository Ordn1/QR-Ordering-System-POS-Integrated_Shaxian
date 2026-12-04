import Sparkles from './Sparkles';
import Steam from './Steam';

const SCALLIONS = [
  [62, 90],
  [80, 86],
  [96, 84],
  [120, 90],
  [124, 86],
  [74, 93],
];
const PUFFS = [
  [74, 78, 0],
  [92, 74, 0.33],
  [110, 78, 0.66],
];
const STARS = [
  [30, 58, 0.75, 0],
  [124, 26, 0.6, 0.4],
  [190, 92, 0.6, 0.7],
];
const CONFETTI = [
  ['strip', 'brand', -52, -30, 1, 0],
  ['strip', 'ink', -30, -46, -1, 1],
  ['dot', 'accent', -8, -54, 1, 0],
  ['strip', 'flame-core', 14, -50, -1, 2],
  ['strip', 'brand', 34, -42, 1, 1],
  ['dot', 'ink', 46, -22, -1, 0],
  ['strip', 'green', 40, 4, 1, 2],
  ['strip', 'brand', -44, -8, 1, 2],
  ['dot', 'accent', -20, -30, 1, 3],
  ['strip', 'flame-core', 24, -24, -1, 3],
  ['strip', 'ink', 6, -36, 1, 4],
  ['dot', 'green', -36, -38, -1, 4],
];
const BADGE_AFTER_DROP = 4;
const CHECK_AFTER_BADGE = 3;
const CONFETTI_AFTER_BADGE = 2;

function Bowl() {
  return (
    <>
      <rect className="illo-gold-deep" x="78" y="122" width="28" height="7" rx="2.5" />
      <path className="illo-line-gold-deep" strokeWidth="4" d="M40 92H48M136 92H144" />
      <ellipse className="illo-gold" cx="92" cy="88" rx="46" ry="9.5" />
      <path className="illo-shade" d="M46 88A46 9.5 0 0 1 138 88A44 7 0 0 0 46 88Z" />
      <ellipse className="illo-chili" cx="92" cy="90" rx="40" ry="7" />
      <path className="illo-ink" d="M66 92L62 72L78 70L80 90Z" />
      <path className="illo-line-noodle" strokeWidth="2.6" d="M56 91C62 86 68 94 74 89S86 94 92 89 104 94 112 89 122 92 128 90" />
      <path className="illo-line-noodle" strokeWidth="2.6" d="M62 94C68 90 74 96 80 92S92 96 98 92 110 96 120 93" />
      <ellipse className="illo-egg" cx="106" cy="86" rx="10" ry="5.5" />
      <ellipse className="illo-yolk" cx="106.5" cy="86" rx="5" ry="3" />
      <ellipse className="illo-shine" cx="103" cy="84" rx="2.5" ry="1.1" />
      {SCALLIONS.map(([x, y]) => (
        <circle key={`${x}-${y}`} className="illo-scallion" cx={x} cy={y} r="1.6" />
      ))}
      <path className="illo-gold" d="M46 88A46 9.5 0 0 0 138 88C136 110 116 126 92 126C68 126 48 110 46 88Z" />
      <path className="illo-shade" d="M138 88C136 110 116 126 92 126C109 122 124 110 127 94Z" />
      <path className="illo-line-gold-deep" strokeWidth="2.5" d="M48.5 93A43.5 9 0 0 0 135.5 93" />
      <path className="illo-line-gloss" strokeWidth="3.5" d="M54 100C57 110 63 117 71 121" />
    </>
  );
}

export default function ServedBowl({ live, taps }) {
  const celebrating = live || taps > 0;

  return (
    <svg className="illo" viewBox="0 0 200 160">
      <ellipse className="illo-shadow" cx="98" cy="147" rx="84" ry="6" />
      <ellipse className="illo-ink" cx="96" cy="137" rx="84" ry="13" />
      <ellipse className="illo-iron" cx="96" cy="134" rx="81" ry="11" />
      <path className="illo-line-gloss" strokeWidth="2" d="M24 132A78 9 0 0 1 112 123.2" />
      <path className="illo-line-steel" strokeWidth="3" d="M128 141L188 114" />
      <path className="illo-line-steel" strokeWidth="3" d="M136 144L194 118" />
      <ellipse className="illo-shade" cx="94" cy="131" rx="40" ry="6" />
      <g className={live ? 'illo-drop illo-base' : undefined}>
        <Bowl />
      </g>
      <Steam puffs={PUFFS} />
      <Sparkles stars={STARS} />
      <g transform="translate(156 50)">
        {celebrating ? (
          <g key={`confetti-${taps}`}>
            {CONFETTI.map(([shape, color, dx, dy, spin, order]) => {
              const style = {
                '--dx': dx,
                '--dy': dy,
                '--spin': spin,
                '--order': (live ? BADGE_AFTER_DROP : 0) + CONFETTI_AFTER_BADGE + order,
              };
              const className = `illo-${color} illo-confetti illo-center`;
              return shape === 'dot' ? (
                <circle key={`${dx}-${dy}`} className={className} r="2.6" style={style} />
              ) : (
                <rect key={`${dx}-${dy}`} className={className} x="-2.2" y="-4" width="4.4" height="8" style={style} />
              );
            })}
          </g>
        ) : null}
        <g
          key={taps}
          className={celebrating ? 'illo-pop illo-center' : undefined}
          style={{ '--order': live ? BADGE_AFTER_DROP : 0 }}
        >
          <circle className="illo-shade" cx="1.5" cy="2" r="15" />
          <circle className="illo-green" r="15" />
          <path
            className={`illo-line-paper${celebrating ? ' illo-draw' : ''}`}
            strokeWidth="4"
            pathLength="1"
            style={{ '--order': (live ? BADGE_AFTER_DROP : 0) + CHECK_AFTER_BADGE }}
            d="M-6.5 0.5L-2 5L7-5"
          />
          <ellipse className="illo-gloss" cx="-5" cy="-7.5" rx="5" ry="2.5" transform="rotate(-30 -5 -7.5)" />
        </g>
      </g>
    </svg>
  );
}
