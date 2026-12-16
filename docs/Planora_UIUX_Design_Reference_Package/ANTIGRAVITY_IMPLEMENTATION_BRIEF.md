# Antigravity Implementation Brief — Planora UI/UX

## Authority and workflow

This package records the user's selected visual direction. Treat the three supplied reference images and `design-tokens.json` as the design source of truth. Do not invent a different visual direction, replace the celestial scenes, or silently substitute effects. If a requirement conflicts with the existing SRS/Phase 1 scope or cannot be implemented as specified, stop and report the conflict for Product Owner approval.

This package is a design handoff, not permission to start coding. The user must separately approve the Phase 1 implementation plan and UI/UX specification before implementation.

## Reference image interpretation

- `01_dashboard_atmosphere_reference.webp`: take inspiration from the atmospheric hero, restrained sidebar, clear dashboard hierarchy, and structured cards. Do not copy its unrelated AI email/research/automation widgets.
- `02_time_of_day_palette_reference.webp`: exact time-period concept and color mood.
- `03_planora_four_period_dashboard_concept.png`: selected visual direction for Planora's dashboard across all four periods. Use it as the main visual comparison target.

Do not use the four-panel collage as a background image. Implement each scene as independent responsive layers (sky, horizon/landscape, sun or moon, stars/clouds) so it can animate and scale correctly.

## Required dashboard composition

1. Brand/navigation sidebar: Planora, Home, Tasks, Completed, Settings.
2. Main content: time range, greeting, one short supporting sentence.
3. Large atmospheric hero region: dominant visible sun or moon/stars.
4. Today's Tasks list: title, task count, completion control, priority, due time.
5. Quick Add panel.
6. Compact Total / Pending / Completed summary.

Do not add unrequested AI widgets, email summaries, research cards, analytics panels, charts, or decorative modules. Keep the interface uncluttered and generous in spacing.

## Exact time-of-day scene behavior

Use the user's local timezone (the app's configured `APP_TIMEZONE`) to choose the period:
- Morning: 06:00–10:59. Show a large sun emerging from below the horizon and moving upward into its morning position. Warm cream/peach palette.
- Afternoon: 11:00–15:59. Keep a clearly visible sun in a bright pale-blue sky; a few soft clouds may drift slowly.
- Evening: 16:00–18:59. Show the large sun moving visibly down toward and below the horizon. Transition to pastel blush/rose/peach.
- Night: 19:00–05:59. Show a clearly visible crescent moon and multiple stars against muted midnight navy. Moon and stars must not be reduced to tiny icons.

The sun/moon must remain a major visible hero element on desktop, tablet, and mobile. On narrow screens, reduce hero height and reposition/scale the scene rather than cropping or hiding the celestial object.

## Animation requirements

- Use GSAP timelines for sunrise, sunset, period transitions, and restrained scene motion.
- Sunrise: sun travels from below horizon to its morning resting position.
- Sunset: sun travels toward and below horizon.
- Night transition: fade in moon and stars; star twinkle is slow and subtle, never flashing.
- Afternoon clouds may drift slowly.
- Scene changes should crossfade/transition calmly, not abruptly jump.
- Small UI interactions (button press, task completion, hover) should be quick and purposeful.
- Any 3D floating object is optional and strictly secondary; no unrelated glowing AI orb. Do not let it compete with the sun/moon.
- Use Lenis for smooth scrolling only where scrolling exists and it improves usability. It must not break native mobile scrolling, keyboard navigation, focus, or accessibility.
- Prefer transforms and opacity. Avoid expensive filters, large blur, motion blur, constant heavy WebGL, and animations that cause dropped frames.
- Pause nonessential animation when the page is hidden or the scene is offscreen.
- Respect `prefers-reduced-motion`: disable parallax, floating movement, star twinkle, and smooth-scroll interpolation; render the correct static time-of-day scene.

## Responsive requirements

- Mobile: 360px minimum; one-column task content; compact/collapsible navigation; touch targets at least 44px; forms/dialogs fit viewport; no horizontal overflow; sun/moon remains visible.
- Tablet: adaptive two-column layout where useful; navigation can compact; scene scales without hiding celestial elements.
- Desktop: persistent sidebar; spacious task list and quick-add area; large hero scene.
- Wide desktop: use additional whitespace and max-width constraints; do not stretch cards or text lines excessively.
- Use fluid CSS Grid/Flexbox, content-driven height, responsive typography and spacing. Avoid fixed desktop-only canvas dimensions.

## Light/Dark/System behavior

Provide System (default), Light, and Dark appearance settings:
- System: follow OS appearance for UI surfaces; select the time-of-day scene using local time.
- Light: force light task surfaces and text contrast while retaining the correct time-of-day scene.
- Dark: force dark task surfaces and text contrast while retaining the correct time-of-day scene.
- Night's atmospheric sky remains midnight navy in every appearance mode.

## Quality gates

Before requesting visual sign-off:
1. Compare desktop screenshots against the four-panel concept.
2. Verify sun rise and sunset movement, and moon/stars visibility.
3. Verify all four time periods using a controllable test clock or deterministic scene selector; do not wait for real time.
4. Verify mobile at 360px and common tablet/desktop widths.
5. Verify no glassmorphism, green accent, crowded widgets, or generic AI-style decoration.
6. Verify `prefers-reduced-motion`, keyboard use, focus visibility, and contrast.
7. Check performance for smooth animation and no visible blur/lag.
8. Report deviations explicitly; do not mark a visual requirement complete without evidence.

## Required deliverable from Antigravity

Before implementation, return a screen-by-screen design specification and component/animation breakdown for user approval. After implementation is authorized, provide screenshots at mobile, tablet, and desktop sizes for all four time periods, plus a checklist mapping each requirement to evidence.
