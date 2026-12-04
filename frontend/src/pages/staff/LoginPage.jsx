import { Lock, User } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';

import Button from '../../components/shared/Button';
import TextInput from '../../components/shared/TextInput';
import { useAuthStore } from '../../store/authStore';
import { toast } from '../../store/toastStore';

const BUBBLES = [1, 2, 3, 4, 5, 6];
const SWAY = [
  [0, 1, -1, 1, -1, 0],
  [0.4, -0.3, 0.8, -0.6, 0.5, -0.2],
  [0, -1, 1, -1, 1, 0],
  [-0.3, 0.6, -0.4, 0.9, -0.5, 0.3],
];
const SIDE = { center: 0.94, reach: 0.022 };
const BASE = { center: 0.88, reach: 0.05 };
const WAVE_SECONDS = '10s';
const PHOTO_RATIO = 1.45;
const EASE = '0.37 0 0.63 1';

function round(value) {
  return Number(value.toFixed(4));
}

function curve(points) {
  return points
    .slice(0, -1)
    .map((point, index) => {
      const before = points[index - 1] ?? point;
      const next = points[index + 1];
      const after = points[index + 2] ?? next;
      const c1 = [point[0] + (next[0] - before[0]) / 6, point[1] + (next[1] - before[1]) / 6];
      const c2 = [next[0] - (after[0] - point[0]) / 6, next[1] - (after[1] - point[1]) / 6];
      return `C${round(c1[0])} ${round(c1[1])} ${round(c2[0])} ${round(c2[1])} ${round(next[0])} ${round(next[1])}`;
    })
    .join('');
}

function along(index, count) {
  return round(-0.05 + (index * 1.1) / (count - 1));
}

function sideShape(sway) {
  const points = sway.map((offset, index) => [SIDE.center + SIDE.reach * offset, along(index, sway.length)]);
  const [x0, y0] = points[0];
  return {
    fill: `M0 ${y0}L${round(x0)} ${y0}${curve(points)}L0 ${points.at(-1)[1]}Z`,
    line: `M${round(x0)} ${y0}${curve(points)}`,
  };
}

function baseShape(sway) {
  const points = sway.map((offset, index) => [along(index, sway.length), BASE.center + BASE.reach * offset]);
  const [x0, y0] = points[0];
  return {
    fill: `M${x0} 0L${x0} ${round(y0)}${curve(points)}L${points.at(-1)[0]} 0Z`,
    line: `M${x0} ${round(y0)}${curve(points)}`,
  };
}

function frames(shape, part) {
  const shapes = SWAY.map((sway) => shape(sway)[part]);
  return [...shapes, shapes[0]].join(';');
}

function Sway({ still, shape, part }) {
  if (still) {
    return null;
  }
  return (
    <animate
      attributeName="d"
      dur={WAVE_SECONDS}
      repeatCount="indefinite"
      calcMode="spline"
      keyTimes="0;0.25;0.5;0.75;1"
      keySplines={[EASE, EASE, EASE, EASE].join(';')}
      values={frames(shape, part)}
    />
  );
}

function usePhotoHeight() {
  const frame = useRef(null);
  const [height, setHeight] = useState(null);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height: full } = entry.contentRect;
      setHeight(Math.round(Math.min(full, width / PHOTO_RATIO)));
    });
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);

  return [frame, height];
}

function HeroArt() {
  const still = useReducedMotion();
  const [frame, photoHeight] = usePhotoHeight();
  const side = sideShape(SWAY[0]);
  const base = baseShape(SWAY[0]);

  return (
    <svg ref={frame} className="login-hero-art" aria-hidden="true">
      <defs>
        <clipPath id="login-clip-side" clipPathUnits="objectBoundingBox">
          <path d={side.fill}>
            <Sway still={still} shape={sideShape} part="fill" />
          </path>
        </clipPath>
        <clipPath id="login-clip-base" clipPathUnits="objectBoundingBox">
          <path d={base.fill}>
            <Sway still={still} shape={baseShape} part="fill" />
          </path>
        </clipPath>
        <linearGradient id="login-scrim" x1="0" y1="0" x2="0" y2="1">
          <stop className="login-scrim-clear" offset="0.45" />
          <stop className="login-scrim-dark" offset="1" />
        </linearGradient>
      </defs>
      <g className="login-hero-layer">
        <rect className="login-hero-ground" width="100%" height="100%" />
        <image
          href="/branding/storefront.webp"
          width="100%"
          height={photoHeight ?? '100%'}
          preserveAspectRatio="xMidYMid slice"
        />
        <rect
          width="100%"
          height={photoHeight === null ? '100%' : photoHeight + 2}
          fill="url(#login-scrim)"
        />
      </g>
      <svg className="login-wave login-wave-side" viewBox="0 0 1 1" preserveAspectRatio="none">
        <path className="login-wave-line" d={side.line} vectorEffect="non-scaling-stroke">
          <Sway still={still} shape={sideShape} part="line" />
        </path>
      </svg>
      <svg className="login-wave login-wave-base" viewBox="0 0 1 1" preserveAspectRatio="none">
        <path className="login-wave-line" d={base.line} vectorEffect="non-scaling-stroke">
          <Sway still={still} shape={baseShape} part="line" />
        </path>
      </svg>
    </svg>
  );
}

export default function LoginPage({ titleKey }) {
  const { t } = useTranslation();
  const signIn = useAuthStore((state) => state.signIn);
  const navigate = useNavigate();
  const location = useLocation();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event) {
    event.preventDefault();
    setFieldErrors({});
    setSubmitting(true);

    try {
      const staff = await signIn(username, password);
      const target =
        location.state?.from ?? (staff.role === 'admin' ? '/admin' : '/staff');
      navigate(target, { replace: true });
    } catch (error) {
      if (error.fieldErrors) {
        setFieldErrors(error.fieldErrors);
      }
      toast.error(error.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <div className="login-decor" aria-hidden="true">
        <span className="login-orb" />
        <span className="login-ring" />
        {BUBBLES.map((bubble) => (
          <span key={bubble} className="login-bubble" />
        ))}
      </div>

      <section className="login-hero" aria-hidden="true">
        <HeroArt />
        <div className="login-hero-copy">
          <p className="login-hero-name">{t('auth.brand')}</p>
          <p className="login-hero-tagline">{t('auth.tagline')}</p>
          <span className="login-hero-rule" />
          <p className="login-hero-hours">{t('auth.hours')}</p>
        </div>
      </section>

      <section className="login-panel">
        <header className="login-head">
          <img className="login-logo" src="/logos/ramyeonbar99-logo.png" alt={t('auth.brand')} />
        </header>
        <form className="login-form" onSubmit={onSubmit} noValidate>
          <h1 className="login-title">{t(titleKey)}</h1>
          <p className="login-subtitle">{t('auth.subtitle')}</p>

          <TextInput
            label={t('auth.username')}
            icon={User}
            required
            maxLength={30}
            autoComplete="username"
            value={username}
            error={fieldErrors.username}
            onChange={(event) => setUsername(event.target.value)}
          />
          <TextInput
            label={t('auth.password')}
            icon={Lock}
            type="password"
            required
            maxLength={72}
            autoComplete="current-password"
            value={password}
            error={fieldErrors.password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <Button
            variant="primary"
            type="submit"
            loading={submitting}
            disabled={!username || !password}
          >
            {t('auth.signIn')}
          </Button>
          <p className="login-forgot">{t('auth.forgot')}</p>
        </form>
      </section>
    </main>
  );
}
