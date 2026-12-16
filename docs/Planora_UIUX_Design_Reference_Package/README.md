# Planora UI/UX Design Reference Package

This package is the implementation handoff for Planora Phase 1 UI/UX. It contains the user's two original reference screenshots, the approved four-period Planora dashboard concept, design tokens, responsive rules, motion rules, and strict implementation instructions.

## Files

- `reference-images/01_dashboard_atmosphere_reference.webp` — user's dashboard atmosphere/layout reference.
- `reference-images/02_time_of_day_palette_reference.webp` — user's four time-of-day palette reference.
- `reference-images/03_planora_four_period_dashboard_concept.png` — generated four-panel Planora concept; this is the selected visual direction.
- `design-tokens.json` — structured source of truth for colors, spacing, typography, periods, layout, motion, responsiveness, and accessibility.
- `planora-tokens.css` — CSS custom properties corresponding to the token set.
- `ANTIGRAVITY_IMPLEMENTATION_BRIEF.md` — detailed execution brief for Antigravity.

## Non-negotiable visual requirements

1. The four time periods must be visually distinct:
   - Morning 06:00–10:59: large visible sun rising above the horizon; warm pastel cream/peach.
   - Afternoon 11:00–15:59: visible bright sun, pale blue sky and restrained clouds.
   - Evening 16:00–18:59: large visible sun visibly descending below the horizon; pastel blush/rose/peach.
   - Night 19:00–05:59: large visible crescent moon and multiple visible stars; muted midnight navy.
2. The sun and moon are large hero scene elements, not tiny icons, emojis, or optional decoration.
3. The task UI remains simple, spacious, and easy to scan.
4. No glassmorphism, frosted glass, backdrop blur, generic AI gradients, green accent, or crowded dashboard widgets.
5. Keep original icon and emoji colors.
6. Include responsive layouts for mobile (360px+), tablet, desktop, and wide desktop.
7. Include Light and Dark appearance overrides. In System mode, the time period controls the scene. Explicit Light/Dark mode changes interface surfaces and text contrast but must not remove the time-specific celestial scene.
8. GSAP is the animation engine. Lenis is the smooth-scrolling library. Motion must remain restrained and performant.
9. Respect `prefers-reduced-motion`; provide static scene fallback.
10. Do not start Phase 1 implementation until the user explicitly approves the Phase 1 plan and UI/UX specification.

## Important interpretation

The four-panel concept image is a visual reference, not a single image to stretch as a page background. Build the four scenes as responsive UI layers/components so the sun, moon, stars, sky, and horizon can animate independently and remain visible at every breakpoint.
