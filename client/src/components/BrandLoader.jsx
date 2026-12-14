import { useId } from 'react';

// The Reveforge mark as two paths, so each stroke can animate on its own.
const P1 = 'M52 497 C42 497 36 490 36 480 L38 240 C38 205 48 178 70 155 L175 50 C198 27 228 15 262 15 L388 13 C405 13 414 30 404 43 L333 135 C322 150 305 158 288 162 C278 165 270 170 262 178 L105 345 C88 363 78 385 77 410 L70 482 C69 491 62 497 52 497 Z';
const P2 = 'M150 498 L148 405 C148 382 157 362 172 346 L285 225 C293 217 303 213 315 213 L452 213 C470 213 478 233 466 247 L272 470 C257 488 238 498 215 498 Z';

/**
 * Full-page loader: the mark's outline draws itself, then fills with the brand gradient.
 * Styles live in index.css (.rf-draw); with reduced motion it shows the still mark.
 */
export default function BrandLoader({ size = 72, label = 'Loading…' }) {
  const id = useId().replace(/:/g, '');
  return (
    <div className="flex flex-col items-center gap-4" role="status" aria-live="polite">
      <svg className="rf-draw" viewBox="0 0 512 512" width={size} height={size} aria-hidden="true">
        <defs>
          <linearGradient id={`${id}a`} x1="0.1" y1="0.9" x2="0.9" y2="0">
            <stop offset="0" stopColor="#7846fb" />
            <stop offset="0.55" stopColor="#ab8cff" />
            <stop offset="1" stopColor="#efe6ff" />
          </linearGradient>
          <linearGradient id={`${id}b`} x1="0" y1="1" x2="1" y2="0">
            <stop offset="0" stopColor="#a97cf0" />
            <stop offset="0.6" stopColor="#f1a9d8" />
            <stop offset="1" stopColor="#f8e3f1" />
          </linearGradient>
        </defs>
        <path pathLength="100" stroke="#7846fb" fill={`url(#${id}a)`} d={P1} />
        <path pathLength="100" stroke="#e07fc0" fill={`url(#${id}b)`} d={P2} />
      </svg>
      {label && <span className="text-sm tracking-wide text-slate-500">{label}</span>}
    </div>
  );
}
