# Planora — WP-1B-08 Calendar View Implementation Report

**Work Package:** `WP-1B-08` — Calendar View (`FR-EXT-007`)  
**Date:** `2026-12-18`  
**Baseline Commit:** `5882075` (`main` @ `origin/main`)  
**Status:** **Product Owner ACCEPTED (`2026-12-18`) — Phase 1B Complete** _(14/14 final browser acceptance audit PASS; 86.96% automated line coverage across 28 files / 132 tests; 22.9ms median 1,000-task Calendar benchmark; `TD-TEST-003` and `TD-UI-003` documented limitations retained)_

---

## 1. Requirements & Acceptance-Criteria Traceability

| ID / Decision                                  | Status | Verification Summary & Code / Test Evidence                                                                                                                                                  |
| ---------------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `FR-EXT-007` / `D-051` (Calendar, no Kanban)   | PASS   | Implemented `CalendarView.tsx` (Month, Week, Mobile Agenda); Kanban excluded (`0` Kanban files/routes).                                                                                      |
| `PO-1B-EDGE-06` (No drag-and-drop)             | PASS   | Zero drag-and-drop handlers; rescheduling persists through `TaskFormDialog` -> `PATCH /api/tasks/:id`.                                                                                       |
| `PO-1B-07-08-DEC-01` (Materialized only)       | PASS   | Renders persisted `tasks` rows only; zero projected future recurrence ghosts/dashed pills (`calendar-api.test.ts`, live Chrome check).                                                       |
| `PO-1B-07-08-DEC-05` (Scheduled & 4+3 nav)     | PASS   | Server `dueAfter`/`dueBefore` + client `dueDate !== null` guard exclude undated tasks cleanly; zero Unscheduled drawer; mobile nav uses `grid-cols-4` (`4 + 3`, `min-h-[44px]`).             |
| `AC-1B-021` (Month/Week/Agenda, filters, IDOR) | PASS   | `dates-period.test.ts`, `task.schema.test.ts`, `CalendarView.test.tsx`, `PlanoraWorkspace.test.tsx`, `calendar-api.test.ts`, live Chrome audit.                                              |
| `AC-1B-022` (1,000-task `< 300ms` benchmark)   | PASS   | `min=21.0ms`, `median=22.9ms`, `max=35.0ms` standalone (`1` warm-up + `5` measured repetitions on `planora_test`).                                                                           |
| `AC-1B-023` (Themes, A11y, 360px–1440px)       | PASS   | Dark/Light/System contrast verified (including Dark Week/Month `--overdue-fg` fix), `>= 44px` mobile targets, `:focus-visible`, arrow-key grid navigation, `prefers-reduced-motion: reduce`. |
| `AC-1B-024` (`>= 80%` coverage & regression)   | PASS   | Full `npm.cmd run test:coverage` passed: `28/28` files, `132/132` tests, **`86.96%`** line coverage (`+6.96` pts above `80%`).                                                               |

---

## 2. Files Changed & Architectural Decisions

- **Pure Timezone & Grid Arithmetic ([src/lib/dates.ts](file:///d:/Planora/src/lib/dates.ts)):** Added `CALENDAR_WEEKDAY_LABELS`, `CalendarViewMode`, `CalendarGridBounds`, `buildCalendarGridBounds()` (`28..42` Sunday–Saturday Month cells or `7` Week days in `APP_TIMEZONE` with DST-safe bounds), `stepCalendarAnchor()` (month-end clamping on `Jan 31 -> Feb 28`), `formatCalendarHeading()`, `formatCalendarDayHeader()`, and `getCalendarDefaultDueDate()` (`09:00` local).
- **Bounded Query Validation ([src/validation/task.schema.ts](file:///d:/Planora/src/validation/task.schema.ts)):** Exported `MAX_CALENDAR_RANGE_DAYS = 42` and added optional `calendar: z.enum(['true', 'false'])` refinement to `listTasksQuerySchema` requiring both `dueAfter` and `dueBefore`, enforcing `dueAfter <= dueBefore`, and capping span at `42` days (`+2h` Fall-back DST tolerance) while leaving general `All Tasks` filters unchanged.
- **Client API Helper ([src/components/tasks/task-client.ts](file:///d:/Planora/src/components/tasks/task-client.ts)):** Added `buildCalendarTasksUrl()` targeting `GET /api/tasks?calendar=true&dueAfter=...&dueBefore=...&sortBy=dueDate&sortOrder=asc`.
- **Calendar UI & Prefill ([src/components/tasks/CalendarView.tsx](file:///d:/Planora/src/components/tasks/CalendarView.tsx), [src/components/tasks/TaskFormDialog.tsx](file:///d:/Planora/src/components/tasks/TaskFormDialog.tsx), [src/components/tasks/PlanoraWorkspace.tsx](file:///d:/Planora/src/components/tasks/PlanoraWorkspace.tsx)):**
  - `CalendarView` renders Month (`<= 3` pills + `"+N more"` Day `ModalDialog` on `md+`, compact dot tiles on `< md`), Week (`grid-cols-1 md:grid-cols-7` with inline completion toggle), and Mobile Agenda (`default < 768px`, full `TaskItem` controls including Subtasks & Skip), plus `Project`/`Tag`/`Status`/`Priority` filters, `< Today >`, keyboard arrow navigation, loading/error retry, and empty state.
  - `TaskFormDialog` accepts `defaultDueDate` keyed in `TaskFormBody` for date-cell `+ New Task` prefill (`09:00` local time).
  - `PlanoraWorkspace` adds `{ id: 'calendar', label: 'Calendar' }` (`7` total nav tabs) and updates Mobile Navigation from `grid-cols-3` to `grid-cols-4` (`4 + 3` layout per `PO-1B-07-08-DEC-05`).
- **Tests:** Created [CalendarView.test.tsx](file:///d:/Planora/tests/ui/CalendarView.test.tsx) and [calendar-api.test.ts](file:///d:/Planora/tests/integration/calendar-api.test.ts); extended [dates-period.test.ts](file:///d:/Planora/tests/unit/dates-period.test.ts), [task.schema.test.ts](file:///d:/Planora/tests/unit/task.schema.test.ts), [task-client.test.ts](file:///d:/Planora/tests/unit/task-client.test.ts), and [PlanoraWorkspace.test.tsx](file:///d:/Planora/tests/ui/PlanoraWorkspace.test.tsx).
- **Docs:** Updated [API.md](file:///d:/Planora/docs/API.md), [ARCHITECTURE.md](file:///d:/Planora/docs/ARCHITECTURE.md), [WP_1B_IMPLEMENTATION_PLAN.md](file:///d:/Planora/docs/WP_1B_IMPLEMENTATION_PLAN.md), [PHASES.md](file:///d:/Planora/docs/PHASES.md), [REPO_MEMORY.md](file:///d:/Planora/docs/REPO_MEMORY.md), and [TECHNICAL_DEBT.md](file:///d:/Planora/docs/TECHNICAL_DEBT.md).

---

## 3. API & Database Changes

- **Database Schema / Migrations:** **None** (`0` schema changes; reuses `tasks.due_date` and existing `tasks_user_active_due_idx` composite index per plan §8.3 / §18.3).
- **API Endpoints:** Zero redundant endpoints added (`0` `/api/tasks/calendar` routes). Reuses `GET /api/tasks` with optional `calendar=true` strict `<= 42`-day validation, preserving user scoping (`getCurrentUserId()`), `deleted_at IS NULL` exclusion, batched hydration (`hydrateTasksWithExecutor`), and all existing routes (`POST /api/tasks/:id/complete`, `/skip`, `PATCH`/`DELETE`, `restore`).

---

## 4. Automated Test Results

- `npm.cmd run lint`: **PASS** (`0` errors, `0` warnings)
- `npm.cmd run typecheck`: **PASS** (`tsc --noEmit`, `0` errors)
- `npm.cmd run test:coverage` (`unit` + `ui` + `agent` + sequential `integration`): **PASS** (`28 passed (28)` files, `132 passed (132)` tests)
- Standalone `calendar-api.test.ts`: **PASS** (`2 passed (2)` tests covering DST/timezone boundaries, materialized recurring spawn & skip, Trash/Restore, Project/Tag/Priority/Status filters, 42-day bound validation, 2-user isolation, and 1,000-task latency)
- `npm.cmd run build`: **PASS** (Turbopack production build)

---

## 5. V8 Automated Coverage Report (`npm.cmd run test:coverage`)

| Metric     | Covered / Total | Percentage   | Threshold (`AC-1B-024`)          |
| ---------- | --------------- | ------------ | -------------------------------- |
| Lines      | `2856 / 3284`   | **`86.96%`** | `>= 80%` (**PASS**, `+6.96` pts) |
| Statements | `2931 / 3369`   | `86.99%`     | —                                |
| Functions  | `647 / 781`     | `82.84%`     | —                                |
| Branches   | `1988 / 2563`   | `77.56%`     | —                                |

---

## 6. Performance Benchmark Results (`planora_test`)

Measured via `performance.now()` around direct Next.js `GET /api/tasks?calendar=true` route-handler calls over `1,000` seeded tasks (scheduled inside & outside 42-day window, undated, trashed, completed, with Projects, Tags, Subtasks), using **`1` warm-up + `5` measured repetitions** (excluding external HTTP TCP socket latency):

- **Isolated `calendar-api.test.ts` run:** **`min=21.0ms`**, **`median=22.9ms`**, **`max=35.0ms`** (`< 300ms` **PASS**)
- **Inside full sequential `npm.cmd run test:coverage` run:** **`min=31.6ms`**, **`median=33.6ms`**, **`max=45.3ms`** (`< 300ms` **PASS**)

---

## 7. Live Chrome DevTools Verification (Desktop & Mobile)

- **Initial Production Build Audit (`http://localhost:3000`, `85/85` HTTP requests `200`/`204`, `0` console/hydration errors, `1` benign daytime `[data-star]` GSAP warning):**
  - Verified `7`-item desktop sidebar (`1440x900`), `Month` default, `+` `09:00` date prefill, exclusion of undated task (`DEC-05`), materialized-only daily recurring item with zero projected ghosts (`DEC-01`), `"+N more"` day modal -> completion spawning `#2` onto tomorrow, `Week` view + stepping, filters + `Clear filters`, and keyboard `Tab`/`ArrowRight`/`ArrowDown` navigation with visible focus rings.
  - Verified `360x800` mobile (`grid-cols-4` `4 + 3` nav, `Agenda` default, compact `Month` dot tiles -> Day modal, zero overflow) and `1024x800` layout.
  - Identified and fixed two visual defects: (1) Dark theme Week/Month overdue text contrast (`white`/`muted` text on light-rose `--overdue-bg`), and (2) narrow `768px` tablet Month pill `↻` edge clipping.
- **Post-Fix Focused Production Build Re-Verification (`4/4` PASS, `33/33` HTTP requests `200`/`204`, `0` console messages, `0` errors):**
  - Confirmed Dark-theme Month & Week (`1440x900`) overdue cards render dark crimson (`--overdue-fg` on `--overdue-bg`) with crisp contrast and `768x800` tablet Month pills hide inline time (`hidden lg:inline` + `overflow-hidden`) with zero `↻` clipping.
  - Confirmed full cleanup (`0` test tasks left across `Calendar`, `Tasks`, `Completed`, `Trash`).

---

## 8. Theme, Accessibility & Reduced-Motion Verification

- Tested `System`, `Light`, and `Dark` theme switching (`D-040`): zero `backdrop-blur`, zero green accents, WCAG-readable contrast across Calendar surfaces and overlays.
- Verified `?previewPeriod=morning` cleanly; in `next start` production builds, `?previewPeriod=afternoon|evening|night` query overrides are intentionally gated off in [src/app/page.tsx](file:///d:/Planora/src/app/page.tsx#L16-L19) (`NODE_ENV !== 'production'`).
- Verified `>= 44px` mobile touch targets, `:focus-visible` outlines, `aria-current="date"` on Today, `aria-live="polite"` range heading announcements, arrow-key Month cell navigation, and Chrome DevTools `prefers-reduced-motion: reduce` emulation with zero errors or regressions.

---

## 9. Regression Results (`WP-1B-01` through `WP-1B-07`)

All 28 Vitest suites (`132/132` tests) pass sequentially after final `CalendarView` edits, including:

- `WP-1B-01`: Theme persistence & period tests (`theme.test.ts`, `dates-period.test.ts`)
- `WP-1B-02`: Trash & 30-day retention/restore (`trash-api.test.ts`, `task.repository.test.ts`)
- `WP-1B-03`: Projects & Tags (`projects-tags-api.test.ts` — `203ms` under `--no-file-parallelism`)
- `WP-1B-04`: Subtasks & `D-046` concurrent completion (`subtasks-api.test.ts`, `SubtaskChecklist.test.tsx`)
- `WP-1B-05`: Today & Upcoming 14-day bounds (`today-upcoming-api.test.ts`)
- `WP-1B-06`: Bulk Complete, Bulk Trash & atomic Bulk Restore (`bulk-tasks-api.test.ts`, `PlanoraWorkspace.test.tsx`)
- `WP-1B-07`: Recurrence DST engine, concurrent `complete`, skip, scopes & bulk undo (`recurrence.test.ts`, `recurrence-api.test.ts`)

---

## 10. Known Limitations & Technical Debt

- **`TD-TEST-003` (`WP-1B-03` parallel-worker contention):** Retained transparently in [TECHNICAL_DEBT.md](file:///d:/Planora/docs/TECHNICAL_DEBT.md) — `projects-tags-api.test.ts` `tagId` `EXISTS` query can exceed `300ms` under default multi-worker parallel `npm run test:integration` (`381.23ms` historic), while passing cleanly (`203ms`) under `--no-file-parallelism` and isolated runs (`193ms`–`229ms`).
- **Browser Audit Tooling & Prod Preview Constraint:** `chrome_devtools/evaluate_script` was denied by user permission settings, so zero horizontal overflow was confirmed via viewport emulation & screenshots rather than JS `scrollWidth`; `?previewPeriod=` query previews are non-production only (`page.tsx`).
- **Phase 2+ Items (`TD-DOC-001`..`003`, `TD-SPEC-001`..`003`, `TD-GIT-001`):** Pre-existing deferred items remain untouched.

---

## 11. Git Status & Changed-File Summary

Uncommitted on `main` (HEAD `5882075`, synced with `origin/main`; `.env*` untouched; zero commits/pushes made):

- **Modified (`5`):** `src/lib/dates.ts`, `src/validation/task.schema.ts`, `src/components/tasks/task-client.ts`, `src/components/tasks/TaskFormDialog.tsx`, `src/components/tasks/PlanoraWorkspace.tsx`
- **Modified tests (`4`):** `tests/unit/dates-period.test.ts`, `tests/unit/task.schema.test.ts`, `tests/unit/task-client.test.ts`, `tests/ui/PlanoraWorkspace.test.tsx`
- **Modified docs (`6`):** `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/WP_1B_IMPLEMENTATION_PLAN.md`, `docs/PHASES.md`, `docs/REPO_MEMORY.md`, `docs/TECHNICAL_DEBT.md`
- **Untracked (`4`):** `src/components/tasks/CalendarView.tsx`, `tests/ui/CalendarView.test.tsx`, `tests/integration/calendar-api.test.ts`, `docs/WP_1B_08_IMPLEMENTATION_REPORT.md`
