'use client';

import { useRef } from 'react';
import type { TimePeriod } from '@/lib/dates';
import { useSceneAnimations } from './use-scene-animations';

const NIGHT_STARS = [
  { cx: 410, cy: 52, r: 2.0 },
  { cx: 465, cy: 96, r: 1.6 },
  { cx: 515, cy: 38, r: 2.3 },
  { cx: 565, cy: 78, r: 1.8 },
  { cx: 615, cy: 42, r: 2.4 },
  { cx: 660, cy: 110, r: 1.6 },
  { cx: 705, cy: 50, r: 2.1 },
  { cx: 755, cy: 118, r: 1.8 },
  { cx: 805, cy: 44, r: 2.3 },
  { cx: 855, cy: 94, r: 1.7 },
  { cx: 340, cy: 64, r: 2.1 },
  { cx: 260, cy: 46, r: 1.9 },
  { cx: 180, cy: 98, r: 2.2 },
  { cx: 940, cy: 62, r: 2.0 },
  { cx: 1020, cy: 48, r: 1.8 },
  { cx: 1100, cy: 92, r: 2.1 },
];

export function AtmosphericScene({ period }: { period: TimePeriod }) {
  const sceneRef = useRef<HTMLDivElement | null>(null);
  useSceneAnimations(sceneRef, period);

  return (
    <div
      ref={sceneRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
      style={{
        background:
          'linear-gradient(180deg, var(--sky-top) 0%, var(--sky-mid) 56%, var(--sky-horizon) 100%)',
        transition: 'background 0.6s ease',
      }}
    >
      {/* Layer 1: Sky details (stars and clouds) */}
      <svg
        viewBox="0 0 1200 320"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 h-full w-full"
      >
        {period === 'afternoon' && (
          <g>
            <g data-cloud fill="#FFFFFF" fillOpacity="0.82">
              <path d="M470 112c0-15 12-27 27-27 4 0 8 1 11 3 6-14 20-23 36-23 22 0 40 18 40 40 12 2 21 12 21 24 0 13-11 24-24 24H488c-15 0-27-11-27-25 0-7 4-13 9-16z" />
            </g>
            <g data-cloud fill="#FFFFFF" fillOpacity="0.72">
              <path d="M675 152c0-11 9-20 20-20 3 0 6 1 9 2 5-10 15-17 27-17 16 0 30 13 30 29 9 2 16 9 16 18 0 10-8 18-18 18h-68c-11 0-20-8-20-18 0-5 2-9 4-12z" />
            </g>
            <g data-cloud fill="#FFFFFF" fillOpacity="0.68">
              <path d="M845 118c0-10 8-18 18-18 3 0 6 1 8 2 4-9 13-15 24-15 14 0 26 11 26 25 8 1 14 8 14 16 0 9-7 16-16 16h-60c-10 0-18-7-18-16 0-4 2-8 4-10z" />
            </g>
          </g>
        )}

        {period === 'night' && (
          <g>
            {NIGHT_STARS.map((star, idx) => (
              <circle key={idx} data-star cx={star.cx} cy={star.cy} r={star.r} fill="#FFFFFF" />
            ))}
          </g>
        )}
      </svg>

      {/* Layer 2: Primary Celestial Object (always safely framed on 360px - 1440px+) */}
      {period === 'morning' && (
        <div className="absolute bottom-[18px] right-3 h-28 w-28 sm:bottom-[22px] sm:right-10 sm:h-40 sm:w-40 lg:bottom-[28px] lg:right-20 lg:h-48 lg:w-48">
          <svg viewBox="0 0 200 200" className="h-full w-full overflow-visible">
            <defs>
              <radialGradient id="morningSunGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#FFE66D" stopOpacity="0.95" />
                <stop offset="48%" stopColor="#FFD98A" stopOpacity="0.55" />
                <stop offset="100%" stopColor="#FFD98A" stopOpacity="0" />
              </radialGradient>
            </defs>
            <circle
              data-celestial-glow="morning"
              cx="100"
              cy="108"
              r="98"
              fill="url(#morningSunGlow)"
            />
            <circle data-celestial="sun-morning" cx="100" cy="108" r="50" fill="#FFE66D" />
          </svg>
        </div>
      )}

      {period === 'afternoon' && (
        <div className="absolute right-4 top-3 h-24 w-24 sm:right-12 sm:top-5 sm:h-32 sm:w-32 lg:right-24 lg:top-6 lg:h-40 lg:w-40">
          <svg viewBox="0 0 200 200" className="h-full w-full overflow-visible">
            <defs>
              <radialGradient id="afternoonSunGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#FFF2A6" stopOpacity="0.95" />
                <stop offset="55%" stopColor="#FFF2A6" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#FFF2A6" stopOpacity="0" />
              </radialGradient>
            </defs>
            <g data-celestial="sun-afternoon" style={{ transformOrigin: '100px 100px' }}>
              <circle cx="100" cy="100" r="92" fill="url(#afternoonSunGlow)" />
              <circle cx="100" cy="100" r="46" fill="#FFF2A6" />
            </g>
          </svg>
        </div>
      )}

      {period === 'evening' && (
        <div className="absolute bottom-[10px] right-3 h-28 w-28 sm:bottom-[14px] sm:right-10 sm:h-40 sm:w-40 lg:bottom-[18px] lg:right-20 lg:h-48 lg:w-48">
          <svg viewBox="0 0 200 200" className="h-full w-full overflow-visible">
            <defs>
              <radialGradient id="eveningSunGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#FFD36A" stopOpacity="0.95" />
                <stop offset="50%" stopColor="#FFB77E" stopOpacity="0.55" />
                <stop offset="100%" stopColor="#FFB77E" stopOpacity="0" />
              </radialGradient>
            </defs>
            <circle
              data-celestial-glow="evening"
              cx="100"
              cy="112"
              r="98"
              fill="url(#eveningSunGlow)"
            />
            <circle data-celestial="sun-evening" cx="100" cy="112" r="48" fill="#FFD36A" />
          </svg>
        </div>
      )}

      {period === 'night' && (
        <div className="absolute right-4 top-4 h-20 w-20 sm:right-12 sm:top-5 sm:h-28 sm:w-28 lg:right-24 lg:top-6 lg:h-36 lg:w-36">
          <svg viewBox="0 0 200 200" className="h-full w-full overflow-visible">
            <defs>
              <radialGradient id="moonGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#FFF8E8" stopOpacity="0.34" />
                <stop offset="100%" stopColor="#FFF8E8" stopOpacity="0" />
              </radialGradient>
            </defs>
            <g data-celestial="moon-night">
              <circle cx="102" cy="100" r="92" fill="url(#moonGlow)" />
              <path
                d="M122 48c-28 6-49 30-49 60 0 34 27 61 61 61 15 0 29-5 39-14-7 2-15 3-22 3-33 0-59-26-59-59 0-21 11-40 30-51z"
                fill="#FFF8E8"
              />
            </g>
          </svg>
        </div>
      )}

      {/* Layer 3: Layered Horizon Hills (naturally occludes lower arc of rising/setting sun) */}
      <svg
        viewBox="0 0 1200 320"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 h-full w-full"
      >
        <path
          d="M0 248 Q220 198 460 228 T900 214 T1200 230 L1200 320 L0 320 Z"
          fill="var(--landscape)"
          fillOpacity="0.34"
        />
        <path
          d="M0 268 Q280 224 580 250 T1020 236 T1200 252 L1200 320 L0 320 Z"
          fill="var(--landscape)"
          fillOpacity="0.56"
        />
        <path
          d="M0 288 Q320 252 680 278 T1200 268 L1200 320 L0 320 Z"
          fill="var(--landscape)"
          fillOpacity="0.88"
        />
      </svg>
    </div>
  );
}
