# Planora Repository Memory

Persistent engineering log of implemented work, verified state, design decisions, and operational context for future sessions in `D:\Planora`.

**Last Updated:** 2026-12-17  
**Active Phase Completed:** Phase 0 (Foundation), Phase 1 (Classic CRUD + Atmospheric UI/UX), Phase 1B `WP-1B-01`, `WP-1B-02` (Trash & Undo), and `WP-1B-03` (Projects & Tags Organization)  
**Next Eligible Work Package:** Phase 1B `WP-1B-04` (Subtasks & Checklists) — awaiting explicit Product Owner authorization.

---

## 1. Chronological Record of Work Completed (2026-12-16)

### A. Deep Repository & Specification Analysis

- Audited all baseline documents: [AGENTS.md](../AGENTS.md), [README.md](../README.md), [.env.example](../.env.example), [DOCUMENTATION_BASELINE.md](DOCUMENTATION_BASELINE.md), [SRS.md](SRS.md) (v1.2), [ARCHITECTURE.md](ARCHITECTURE.md), [PHASES.md](PHASES.md), and [SECURITY.md](SECURITY.md).
- Identified pre-implementation spec gaps and recorded them in [TECHNICAL_DEBT.md](TECHNICAL_DEBT.md) (including SRS v1.2 multi-model/fallback/budget additions and Option A vs. SRS §9.1 naming).

### B. Local PostgreSQL 18.4 Setup

- Verified native `postgresql-x64-18` service running on `localhost:5432` (`psql (PostgreSQL) 18.4`).
- User created `planora_dev` (development) and `planora_test` (integration testing) databases and configured runtime `.env` without exposing secrets.

### C. Phase 0 — Foundation

- **Tooling & Dependencies:** Initialized Next.js `16.5.2`, React `19.3.1`, TypeScript `5.9.3` (strict + `noUncheckedIndexedAccess`), Tailwind CSS `4.3.5`, Drizzle ORM `0.45.4`, `pg` `8.23.1`, Zod `4.6.7`, ESLint `9.39.5` (with `no-restricted-imports` layer boundary rules in [eslint.config.mjs](../eslint.config.mjs)), Prettier `3.10.3`, Vitest `5.1.2`, Drizzle Kit `0.31.11`.
- **Standardized Naming (Option A):** Adopted `src/db/client.ts`, `src/db/schema.ts`, `src/lib/http.ts`, `src/lib/dates.ts`, and `drizzle/` per [ARCHITECTURE.md](ARCHITECTURE.md) §4 and [PHASES.md](PHASES.md).
- **Core Modules:** Built [env.ts](../src/lib/env.ts), [errors.ts](../src/lib/errors.ts), [logger.ts](../src/lib/logger.ts) (with sensitive key redaction), [http.ts](../src/lib/http.ts) (`handleRoute`), [current-user.ts](../src/lib/current-user.ts) (`'local-user'`), [dates.ts](../src/lib/dates.ts), [instrumentation.ts](../src/instrumentation.ts), [schema.ts](../src/db/schema.ts) (`tasks` table + indexes), [client.ts](../src/db/client.ts), and `GET /api/health` (`health.repository.ts` -> `health.service.ts` -> `app/api/health/route.ts`).
- **Migrations & Tests:** Generated [0000_icy_slipstream.sql](../drizzle/0000_icy_slipstream.sql) and applied to both `planora_dev` and `planora_test`. Configured Vitest projects (`unit`, `agent`, `integration`, `live`) in [vitest.config.mts](../vitest.config.mts).

### D. Phase 1 UI/UX Design Integration & Planning

- Inspected [Planora_UIUX_Design_Reference_Package](Planora_UIUX_Design_Reference_Package/README.md) (`design-tokens.json`, `planora-tokens.css`, `ANTIGRAVITY_IMPLEMENTATION_BRIEF.md`, `02_time_of_day_palette_reference.webp`, `03_planora_four_period_dashboard_concept.png`).
- Documented that `01_dashboard_atmosphere_reference.webp` (listed in `MANIFEST.json`) is missing from `reference-images/` and no reference ZIP exists in `D:\Planora`.
- Saved the integration prompt to [prompt/phase1-uiux-design-integration-prompt.md](../prompt/phase1-uiux-design-integration-prompt.md) and produced the audited [PHASE1_FINAL_IMPLEMENTATION_PLAN.md](PHASE1_FINAL_IMPLEMENTATION_PLAN.md).

### E. Phase 1 — Classic CRUD & Atmospheric UI Implementation

- **Dependencies:** Installed `swr@2.5.1`, `gsap@3.15.1`, `lenis@1.3.30`. Deferred React DOM test packages (`@testing-library/react`, `@testing-library/jest-dom`, `jsdom`) to Phase 4.
- **Backend:**
  - Extended [dates.ts](../src/lib/dates.ts) with `getTimePeriod`, `getTimePeriodMetadata`, `isTaskOverdue`, and `APP_TIMEZONE` datetime-local helpers.
  - Added shared `parseJsonBody()` in [http.ts](../src/lib/http.ts).
  - Implemented [task.schema.ts](../src/validation/task.schema.ts), [task.repository.ts](../src/repositories/task.repository.ts) (`user_id`-scoped), [task.service.ts](../src/services/task.service.ts) (idempotent `complete`, `NotFoundError` mapping), and routes `/api/tasks`, `/api/tasks/[id]`, `/api/tasks/[id]/complete`.
- **Frontend & Motion:**
  - Integrated `planora-tokens.css` tokens, `[data-period]`, `[data-theme]`, and `prefers-reduced-motion` rules in [globals.css](../src/app/globals.css) and non-flashing init script + providers in [layout.tsx](../src/app/layout.tsx), [ThemeProvider.tsx](../src/components/ui/ThemeProvider.tsx) (`useSyncExternalStore`), and [SmoothScrollProvider.tsx](../src/components/ui/SmoothScrollProvider.tsx) (Lenis).
  - Built 4-period layered SVG [AtmosphericScene.tsx](../src/components/ui/AtmosphericScene.tsx) + GSAP timelines in [use-scene-animations.ts](../src/components/ui/use-scene-animations.ts) (with `visibilitychange`/offscreen pause and `prefers-reduced-motion` fallback).
  - Built accessible UI primitives ([Button.tsx](../src/components/ui/Button.tsx), [ModalDialog.tsx](../src/components/ui/ModalDialog.tsx), [ConfirmDialog.tsx](../src/components/ui/ConfirmDialog.tsx)) and Classic task workspace ([PlanoraWorkspace.tsx](../src/components/tasks/PlanoraWorkspace.tsx), [QuickAddCard.tsx](../src/components/tasks/QuickAddCard.tsx), [TaskStatsCard.tsx](../src/components/tasks/TaskStatsCard.tsx), [TaskFilters.tsx](../src/components/tasks/TaskFilters.tsx), [TaskList.tsx](../src/components/tasks/TaskList.tsx), [TaskItem.tsx](../src/components/tasks/TaskItem.tsx), [TaskFormDialog.tsx](../src/components/tasks/TaskFormDialog.tsx), [SettingsView.tsx](../src/components/tasks/SettingsView.tsx), [task-client.ts](../src/components/tasks/task-client.ts)), wired in [page.tsx](../src/app/page.tsx) with non-production `?previewPeriod=` support, plus [icon.svg](../src/app/icon.svg).
- **Live Browser Debugging & Fixes:**
  - Caught and fixed `1024px` priority badge overlap in `TaskItem.tsx` (`flex-wrap xl:flex-nowrap` + `overflow-hidden`).
  - Caught and fixed `360px` mobile horizontal overflow in `QuickAddCard.tsx` (`min-w-0 w-full` input) and stacked 4-tab mobile nav in `PlanoraWorkspace.tsx`.
  - Refactored `AtmosphericScene.tsx` so the sun and crescent moon render in a dedicated responsive right-aligned SVG layer behind the horizon hills, staying 100% visible at `360px`–`1440px`.
  - Verified full CRUD lifecycle, filtering, search, `System`/`Light`/`Dark` themes, and all 4 periods in a clean isolated Chrome context (`0` console/network errors), cleaning up all test tasks afterward.
- **Documentation & Git:**
  - Created [API.md](API.md), ticked Phase 0 & Phase 1 in [PHASES.md](PHASES.md), updated versions in [README.md](../README.md), committed `90` files in `96234ac` on `main`, and pushed to `origin/main`.

---

## 2. Locked Decisions & Constraints for Future Phases

- **Option A File Convention:** `src/db/client.ts`, `src/db/schema.ts`, `src/lib/http.ts`, `src/lib/dates.ts`, `drizzle/`.
- **Time-Period Display vs. Logic:** Displayed ranges are `06:00 – 11:00`, `11:00 – 16:00`, `16:00 – 19:00`, `19:00 – 06:00`; underlying `APP_TIMEZONE` logic uses `[6,11)`, `[11,16)`, `[16,19)`, `[19,24) ∪ [0,6)`.
- **Theme Behavior:** `System` is default; `Light` and `Dark` adapt task/app surfaces while keeping the time-of-day sky (Night always stays midnight blue). `SRS.md` `D-040` remains `Pending` formal sign-off.
- **Strict Visual Rules:** No glassmorphism/`backdrop-blur`, no green accents, no corner botanicals, no unrequested notification bells/avatars/AI widgets, preserve original emoji colors.
- **Environment Rule:** `AI_PROVIDER=google` is enforced in `src/lib/env.ts`. Never read or modify `.env*`.

---

## 3. Verified Baseline Snapshot (Last Run)

- `npx.cmd prettier --check`: PASS
- `npm.cmd run lint`: PASS (0 errors)
- `npm.cmd run typecheck`: PASS (0 errors)
- `npm.cmd run test`: PASS (8 files, 42/42 unit tests including `WP-1B-03` schema/project/tag/task tests)
- `npm.cmd run test:integration`: PASS (4 files, 13/13 integration tests against `planora_test`, including 1,000-task project/tag filter latency test `< 300ms`)
- `npm.cmd run build`: PASS (`next build` Turbopack)
- **Live Chrome DevTools Audit (`WP-1B-03`):** Verified end-to-end in isolated Chrome context (`http://localhost:3000`): Project & Tag creation/management (`ManageOrganizationDialog`), QuickAddCard & TaskFormDialog project/tag assignment, Project/Tag filtering in Tasks view, Trash/Restore association preservation, Light & Dark contrast (including fixed `--card-bg` header card over Night sky hero), `360x800` responsive zero overflow, 0 console/hydration errors, and 0 failed network requests.
- **Live Chrome DevTools Audit (`WP-1B-02`):** Verified in isolated Chrome contexts (`http://localhost:3000`): Move-to-Trash `ConfirmDialog` defers `DELETE` until confirmed, `UndoToast` restores immediately via `POST /api/tasks/:id/restore`, `Trash` view displays 30-day notice & `daysRemaining`, `Restore` returns tasks to active views, `Delete forever` confirms before `DELETE /api/trash/:id`, `--danger-fg` (`#fca5a5` in Dark theme) has verified crisp contrast, `360x800` 5-tab mobile nav has zero horizontal overflow, 0 console/hydration errors, and 0 failed network requests.
- **Live Chrome DevTools Audit (`WP-1B-01`, `AC-1B-022`):** Verified in isolated Chrome contexts (`http://localhost:3000`): `System` default follows `prefers-color-scheme` dark/light emulation, `Dark` & `Light` manual overrides work and persist across reloads (`9/9` consecutive immediate-reload tests passed across follow-up verification, confirming the single `c376da3a` first-reload revert was a transient browser-context/MCP artifact with no app code defect), all 4 periods (`morning`, `afternoon`, `evening`, `night`) render readable contrast with Night midnight-blue sky preserved in Light theme, zero console/hydration errors, zero failed network requests, zero horizontal overflow at `1280x800` and `360x800`.
- **Service Coverage Tooling (`TD-TEST-002`):** Investigated `NODE_V8_COVERAGE` with Vitest (`--pool=threads` & `--pool=forks`); Vite-transformed `.ts` modules evaluate as `evalmachine.<anonymous>`, so automated `>= 80%` line-coverage `%` remains unmeasured until `@vitest/coverage-v8` or source-mapped coverage is configured.

### F. Phase 1B `WP-1B-02` — Soft-Delete Foundation, Trash & Undo (`FR-EXT-005`, `D-049`)

- **Database & Migration:** Added nullable `tasks.deleted_at` (`timestamptz`) and replaced old indexes with `tasks_user_active_completed_idx`, `tasks_user_active_due_idx`, and `tasks_user_deleted_at_idx` in [schema.ts](../src/db/schema.ts); generated [0001_spicy_fixer.sql](../drizzle/0001_spicy_fixer.sql) and applied sequentially to `planora_test` then `planora_dev`.
- **Backend & Retention:** Added 30-day retention helpers in [dates.ts](../src/lib/dates.ts), `listTrashQuerySchema` + `TrashedTaskDto` in [task.schema.ts](../src/validation/task.schema.ts), active-task `deleted_at IS NULL` guards, `softDelete`, transactional lazy `purgeExpiredTrash`, `listTrash`, idempotent concurrency-safe `restore`, and `hardDelete` in [task.repository.ts](../src/repositories/task.repository.ts) & [task.service.ts](../src/services/task.service.ts).
- **APIs & UI:** Migrated `DELETE /api/tasks/:id` to soft-delete, added `GET /api/trash`, `POST /api/tasks/:id/restore`, and single-item `DELETE /api/trash/:id` (bulk Empty Trash excluded per `D-048`/`FR-SAFE-001`). Built [TrashView.tsx](../src/components/tasks/TrashView.tsx), non-blocking [UndoToast.tsx](../src/components/ui/UndoToast.tsx), Move-to-Trash + Delete-forever `ConfirmDialog` flows in [PlanoraWorkspace.tsx](../src/components/tasks/PlanoraWorkspace.tsx), and dark-mode `--danger-fg`/`--danger-hover-bg` tokens in [globals.css](../src/app/globals.css).
- **Verification:** Verified `30/30` unit tests, `9/9` PostgreSQL integration tests (isolation, 30-day boundary lazy purge, concurrent restore/hardDelete), Prettier, ESLint, `tsc --noEmit`, `next build`, and isolated Chrome verification (`1280x800` & `360x800`, Light & Dark themes, 0 console/network errors).

### G. Phase 1B `WP-1B-03` — Projects & Tags Organization (`FR-EXT-001`, `D-045`)

- **Database & Migration:** Added `projects` (`user_id`, case-insensitive unique name, `color_key`, `archived`), `tags` (`user_id`, case-insensitive unique name, `color_key`), `task_tags` (composite PK + cascading FK), and `tasks.project_id` (`ON DELETE SET NULL`) in [schema.ts](../src/db/schema.ts); generated [0002_purple_skin.sql](../drizzle/0002_purple_skin.sql) and applied sequentially to `planora_test` and `planora_dev`.
- **Backend & APIs:** Added [organization.schema.ts](../src/validation/organization.schema.ts), [project.schema.ts](../src/validation/project.schema.ts), [tag.schema.ts](../src/validation/tag.schema.ts), [project.repository.ts](../src/repositories/project.repository.ts), [tag.repository.ts](../src/repositories/tag.repository.ts), [project.service.ts](../src/services/project.service.ts), [tag.service.ts](../src/services/tag.service.ts), atomic cross-user ownership guards + `MAX_TAGS_PER_TASK = 20` enforcement + batched tag/project hydration in [task.repository.ts](../src/repositories/task.repository.ts) & [task.service.ts](../src/services/task.service.ts), and routes `/api/projects`, `/api/projects/[id]`, `/api/tags`, `/api/tags/[id]`, `/api/tasks/[id]/tags`, `/api/tasks/[id]/tags/[tagId]`.
- **Frontend UI:** Added non-green Light/Dark `--org-*` tokens in [globals.css](../src/app/globals.css), [organization-colors.ts](../src/components/tasks/organization-colors.ts), [ManageOrganizationDialog.tsx](../src/components/tasks/ManageOrganizationDialog.tsx), project/tag pickers in [QuickAddCard.tsx](../src/components/tasks/QuickAddCard.tsx) & [TaskFormDialog.tsx](../src/components/tasks/TaskFormDialog.tsx), project/tag filters in [TaskFilters.tsx](../src/components/tasks/TaskFilters.tsx), clickable badges in [TaskItem.tsx](../src/components/tasks/TaskItem.tsx), badge preservation in [TrashView.tsx](../src/components/tasks/TrashView.tsx), and sidebar project list + card-wrapped Tasks header in [PlanoraWorkspace.tsx](../src/components/tasks/PlanoraWorkspace.tsx).
- **Verification:** Verified `42/42` unit tests, `13/13` PostgreSQL integration tests (including 2-user isolation, 20-tag cap, Trash/Restore preservation, permanent delete cleanup, and 1,000-task filter latency `< 300ms`), Prettier, ESLint, `tsc --noEmit`, `next build`, and isolated Chrome verification (`1280x800` & `360x800`, Light & Dark themes, 0 console/network errors).
