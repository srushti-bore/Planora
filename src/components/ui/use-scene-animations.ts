'use client';

import gsap from 'gsap';
import { useEffect, type RefObject } from 'react';
import type { TimePeriod } from '@/lib/dates';

export function useSceneAnimations(
  containerRef: RefObject<HTMLDivElement | null>,
  period: TimePeriod,
) {
  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let isVisibleInViewport = true;
    const timelines: gsap.core.Animation[] = [];

    const syncPlayback = () => {
      const shouldPlay = !document.hidden && isVisibleInViewport && !reducedMotion;
      for (const anim of timelines) {
        if (shouldPlay) {
          anim.resume();
        } else {
          anim.pause();
        }
      }
    };

    const ctx = gsap.context(() => {
      if (reducedMotion) {
        gsap.set('[data-celestial]', { clearProps: 'transform,opacity' });
        gsap.set('[data-star]', { opacity: 0.9 });
        return;
      }

      gsap.fromTo(container, { opacity: 0.86 }, { opacity: 1, duration: 0.75, ease: 'power2.out' });

      if (period === 'morning') {
        const sunRise = gsap.fromTo(
          '[data-celestial="sun-morning"]',
          { yPercent: 52, scale: 0.92, opacity: 0.65 },
          { yPercent: 0, scale: 1, opacity: 1, duration: 1.6, ease: 'power2.out' },
        );
        const glow = gsap.fromTo(
          '[data-celestial-glow="morning"]',
          { opacity: 0.35, scale: 0.94 },
          { opacity: 1, scale: 1, duration: 1.8, ease: 'power2.out' },
        );
        timelines.push(sunRise, glow);
      } else if (period === 'afternoon') {
        const sunPulse = gsap.to('[data-celestial="sun-afternoon"]', {
          scale: 1.04,
          duration: 6,
          yoyo: true,
          repeat: -1,
          ease: 'sine.inOut',
        });
        const clouds = gsap.utils.toArray<HTMLElement>('[data-cloud]');
        clouds.forEach((cloud, index) => {
          const drift = gsap.fromTo(
            cloud,
            { xPercent: -6 },
            {
              xPercent: 8,
              duration: 32 + index * 7,
              yoyo: true,
              repeat: -1,
              ease: 'sine.inOut',
            },
          );
          timelines.push(drift);
        });
        timelines.push(sunPulse);
      } else if (period === 'evening') {
        const sunSet = gsap.fromTo(
          '[data-celestial="sun-evening"]',
          { yPercent: -35, opacity: 1 },
          { yPercent: 28, opacity: 0.88, duration: 1.8, ease: 'power2.inOut' },
        );
        const glow = gsap.fromTo(
          '[data-celestial-glow="evening"]',
          { opacity: 0.95 },
          { opacity: 0.6, duration: 1.8, ease: 'power2.inOut' },
        );
        timelines.push(sunSet, glow);
      } else if (period === 'night') {
        const moon = gsap.fromTo(
          '[data-celestial="moon-night"]',
          { opacity: 0, y: 12 },
          { opacity: 1, y: 0, duration: 1.2, ease: 'power2.out' },
        );
        timelines.push(moon);

        const stars = gsap.utils.toArray<HTMLElement>('[data-star]');
        stars.forEach((star, idx) => {
          const twinkle = gsap.fromTo(
            star,
            { opacity: 0.45 },
            {
              opacity: 1,
              duration: 3.2 + (idx % 4) * 0.6,
              delay: (idx % 5) * 0.35,
              yoyo: true,
              repeat: -1,
              ease: 'sine.inOut',
            },
          );
          timelines.push(twinkle);
        });
      }
    }, container);

    const observer = new IntersectionObserver(
      (entries) => {
        isVisibleInViewport = entries[0]?.isIntersecting ?? true;
        syncPlayback();
      },
      { threshold: 0.05 },
    );
    observer.observe(container);
    document.addEventListener('visibilitychange', syncPlayback);

    return () => {
      document.removeEventListener('visibilitychange', syncPlayback);
      observer.disconnect();
      ctx.revert();
    };
  }, [containerRef, period]);
}
