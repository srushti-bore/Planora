# Planora Phase 1 — Final Implementation Plan (Classic CRUD + Atmospheric UI/UX)

**Product:** Planora — AI-Powered To-Do & Personal Assistant  
**Phase:** Phase 1 — Classic CRUD and UI  
**Status:** Updated Consolidated Plan — Pending Final Product Owner Implementation Approval  
**Authoritative Inputs:**
- [AGENTS.md](../AGENTS.md)
- [docs/SRS.md](SRS.md) (v1.2)
- [docs/ARCHITECTURE.md](ARCHITECTURE.md)
- [docs/PHASES.md](PHASES.md)
- [docs/SECURITY.md](SECURITY.md)
- [docs/Planora_UIUX_Design_Reference_Package/](Planora_UIUX_Design_Reference_Package/README.md) (`design-tokens.json`, `planora-tokens.css`, `ANTIGRAVITY_IMPLEMENTATION_BRIEF.md`, `02_time_of_day_palette_reference.webp`, `03_planora_four_period_dashboard_concept.png`)

> **Execution Gate:** This document is a planning and reconciliation specification only. No Phase 1 code, package installations, schema changes, or component implementations may begin until the Product Owner gives final implementation approval. Phase 0 files remain untouched.

---

## 1. Phase 1 Objectives and Scope

### 1.1 Objectives
Deliver a complete, responsive, accessible, offline-capable Classic To-Do web application backed by local PostgreSQL and Drizzle ORM, styled with Planora's **four-period atmospheric sky identity** (`Morning`, `Afternoon`, `Evening`, `Night`), powered by GSAP and Lenis within strict performance and accessibility bounds.

### 1.2 In Scope (Phase 1 Only)
- **Backend (`FR-TASK-001` to `FR-TASK-010`):** Shared Zod schemas, `TaskRepository` (strictly `user_id`-scoped), `TaskService` (business logic + idempotent completion), and REST API routes (`/api/tasks`, `/api/tasks/[id]`, `/api/tasks/[id]/complete`).
- **Frontend (`FR-UI-001` to `FR-UI-007` & Approved Design Package):**
  - Four-period atmospheric sky scene driven by `APP_TIMEZONE` with exact underlying period boundaries (`06:00–10:59`, `11:00–15:59`, `16:00–18:59`, `19:00–05:59`) and approved display labels (`06:00 – 11:00`, `11:00 – 16:00`, `16:00 – 19:00`, `19:00 – 06:00`).
  - Large visible celestial artwork: animated rising sun (`Morning`), bright sun and drifting clouds (`Afternoon`), animated setting sun (`Evening`), and crescent moon with twinkling stars (`Night`).
  - Navigation views: **Home** (Dashboard with Today's Tasks, Quick Add, and Total/Pending/Completed summary), **Tasks** (full filter/search/sort task management), **Completed** (completed tasks view), and **Settings** (`System` / `Light` / `Dark` appearance selector and read-only timezone info).
  - Full task CRUD: Quick Add, full Create/Edit form, inline completion toggle, accessible Delete Confirmation dialog, overdue highlighting, loading/empty/error states with retry.
  - Responsive layouts for Mobile (`360px+`), Tablet (`768px+`), Desktop (`1024px+`), and Wide Desktop (`1440px+`).
- **Tests & Docs:** Service unit tests, repository & route integration tests (including 2-user isolation against `planora_test`), deterministic time-period unit tests, `docs/API.md`, and Phase 1 checklist updates in `docs/PHASES.md`.

### 1.3 Strictly Out of Scope for Phase 1
- Any AI SDK, Gemini integration, `src/agent/*`, `/api/chat`, conversations, or voice features (Phases 2–7).
- Phase 1B optional extensions (`FR-EXT-001` to `FR-EXT-007`: tags, subtasks, recurring tasks, bulk delete, trash/undo, kanban).
- Authentication, multi-user login, user profile avatars, notification bells/feeds, or unrelated dashboard widgets (`SRS.md` §14).
- Unrequested decorative corner botanicals, glowing AI orbs, glassmorphism, or green accents.
- React DOM component test dependencies (`@testing-library/react`, `@testing-library/jest-dom`, `jsdom`) — explicitly deferred to Phase 4 per `docs/PHASES.md`.

---

## 2. Requirements Traceability

| Requirement ID | Description | Implementation Artifact(s) | Verification |
|---|---|---|---|
| `FR-TASK-001` | Create task (`201`) | `task.schema.ts`, `task.repository.ts`, `task.service.ts`, `POST /api/tasks` | Unit + Integration API test |
| `FR-TASK-002` | List tasks with filters, search, sort | `listTasksQuerySchema`, `task.repository.ts#list`, `GET /api/tasks` | Unit + Integration repo/API tests |
| `FR-TASK-003` | Retrieve task by ID (`404` if missing/foreign) | `task.service.ts#getById`, `GET /api/tasks/[id]` | Unit + Integration isolation test |
| `FR-TASK-004` | Partial update (`PATCH`) | `updateTaskSchema`, `task.repository.ts#update`, `PATCH /api/tasks/[id]` | Unit + Integration API test |
| `FR-TASK-005` | Delete task (`204`) | `task.service.ts#delete`, `DELETE /api/tasks/[id]` | Unit + Integration API test |
| `FR-TASK-006` | Idempotent complete | `task.service.ts#complete`, `POST /api/tasks/[id]/complete` | Unit + Integration repeat-call test |
| `FR-TASK-007` | List pending tasks | `task.service.ts#getPending`, `GET /api/tasks?status=pending` | Unit + Integration test |
| `FR-TASK-008` | Zod input validation (`400`) | `src/validation/task.schema.ts`, `handleRoute` | Unit schema + API `400` tests |
| `FR-TASK-009` | Uniform error format | `src/lib/errors.ts`, `src/lib/http.ts` | Integration API error tests |
| `FR-TASK-010` | User-scoped queries (`user_id`) | Every query in `task.repository.ts` | Integration 2-user isolation test |
| `FR-UI-001` | Display title, priority, due date, completion | `TaskItem.tsx`, `TaskList.tsx` | Responsive & browser DOM verification |
| `FR-UI-002` | Create, edit, delete, complete without AI | `QuickAddCard.tsx`, `TaskFormDialog.tsx`, `PlanoraWorkspace.tsx` | Live browser E2E & API integration |
| `FR-UI-003` | Filters, search, sorting | `TaskFilters.tsx`, Header Search trigger | Live browser filter/query verification |
| `FR-UI-004` | Visually highlight overdue pending tasks | `TaskItem.tsx` (`!completed && dueDate < now`) | Unit date helper + visual check |
| `FR-UI-005` | Delete confirmation dialog | `ConfirmDialog.tsx` | Keyboard/click confirmation verification |
| `FR-UI-006` | Loading, empty, error states (with retry) | `TaskList.tsx` | Browser state verification |
| `FR-UI-007` | Responsive (`360px+`) & keyboard accessible | `PlanoraWorkspace.tsx`, CSS Grid/Flexbox | Multi-viewport & keyboard audit |
| `SRS §6.3` / `D-028, D-029` *(and `D-040` pending formal decision)* | System (default), Light, and Dark themes | `ThemeProvider.tsx`, `SettingsView.tsx`, `globals.css` | Browser theme switching + OS media test |
| `Design Brief` | 4-period sky/sun/moon/stars + GSAP + Lenis | `AtmosphericScene.tsx`, `dates.ts`, `use-scene-animations.ts` | `previewPeriod` 4-period visual & reduced-motion audit |
| `NFR-PERF-001` | Local CRUD `< 300ms` p95 (up to 1,000 tasks) | Indexed queries (`user_id`, `completed`, `due_date`) | Integration query performance check |
| `NFR-MAINT-002` | `>= 80%` service line coverage | `tests/unit/task.service.test.ts` | Unit test coverage verification |
| `NFR-A11Y-001` | Keyboard nav, visible focus, WCAG AA | Semantic HTML, `:focus-visible`, token contrast | Accessibility & contrast audit |

---

## 3. Screen-by-Screen UI/UX Specification (All 14 Required Screens & States)

All views share one persistent `PlanoraWorkspace` shell (so switching views never breaks or resets the atmospheric sky scene) and keep all task surfaces minimal, spacious, opaque, and free of glassmorphism or green accents.

### 3.1 Main Dashboard (`Home` view — Default)
* **Visual Alignment:** `03_planora_four_period_dashboard_concept.png` (without unrequested widgets or decorative botanicals).
* **Layout (Desktop):**
  * **Left Sidebar (`220px`):** Brand mark + `Planora`, vertical navigation (`Home`, `Tasks`, `Completed`, `Settings`). No decorative corner botanicals.
  * **Upper Atmospheric Hero & Header:**
    * Top-right utility control: **Task Search** trigger (`FR-UI-003`) that opens/focuses task search. **No notification bell, no user avatar, no auth UI.**
    * Left text block:
      * Time range + period label (`06:00 – 11:00 | Morning`, `11:00 – 16:00 | Afternoon`, `16:00 – 19:00 | Evening`, `19:00 – 06:00 | Night`)
      * Greeting with original emoji colors (`Good Morning ☀️`, `Good Afternoon ☁️`, `Good Evening 🌇`, `Good Night 🌙`)
      * Supporting sentence from `design-tokens.json` (`A fresh start to your day.`, `Stay focused. Keep creating.`, `Slow down and recharge.`, `A quieter space for deeper thoughts.`).
    * Background/Right Hero: Layered atmospheric sky, layered hills, and large dominant celestial body (sun or crescent moon + stars).
  * **Lower Content Grid (2 columns on desktop `~62% / 38%`):**
    * **Left Card — `Today's Tasks`:** Header (`Today's Tasks` + task count badge) + clean list of active tasks (`checkbox`, `title`, `priority` pill, `due time`, overdue indicator if overdue, quick Edit & Delete actions). Includes `"View all tasks"` action to switch to `Tasks`.
    * **Right Stack:**
      1. **`Quick Add` Card:** `+ Quick Add` header, title input (`"Add a task..."`), submit arrow button (`>= 44px` touch target), plus a `"More options"` toggle revealing `description`, `priority` (`LOW`/`MEDIUM`/`HIGH`), and `dueDate`.
      2. **Compact Stats Summary Card:** 3 equal-width tiles: **Total**, **Pending** (warm peach tint), **Completed** (soft sky-blue tint — **no green**).

### 3.2 Task Management (`Tasks` and `Completed` views)
* Accessible from sidebar/mobile nav (`Tasks` and `Completed`).
* Retains the atmospheric hero header so the time-of-day identity stays prominent.
* Full **`TaskFilters`** toolbar (on `Tasks`):
  * Status filter (`All` | `Pending` | `Completed`)
  * Priority filter (`All` | `High` | `Medium` | `Low`)
  * Search input (`title` and `description`, debounced 250ms)
  * Due date range (`Due After`, `Due Before`) and Sort (`Newest`, `Due Date`, `Priority`)
  * Primary `+ New Task` button opening `TaskFormDialog`.
* **`Completed` view:** Pre-filtered to completed tasks (`status=completed`) with clean reopen (`PATCH { completed: false }`) and delete actions.

### 3.3 Create Task
* Triggered via **`Quick Add`** (Home) or **`+ New Task`** dialog (`Tasks`).
* Fields: `Title` (required, 1–200 chars), `Description` (optional, max 2000 chars), `Priority` (`LOW`, `MEDIUM` default, `HIGH`), `Due Date & Time` (optional, interpreted in `APP_TIMEZONE`, stored as UTC ISO 8601).
* Client-side Zod validation + server `VALIDATION_ERROR` field messages displayed inline.

### 3.4 Edit Task
* Triggered via `Edit` button on any `TaskItem`.
* Opens `TaskFormDialog` pre-populated with current fields (`dueDate` converted to `APP_TIMEZONE` input format, plus `"Clear due date"` control).
* Sends `PATCH /api/tasks/:id` with only modified fields (`FR-TASK-004`).

### 3.5 Delete Confirmation
* Triggered via `Delete` button on any `TaskItem` (`FR-UI-005`).
* Opens focus-trapped `ConfirmDialog` showing the task title as plain text (never `dangerouslySetInnerHTML`), warning that deletion is permanent, with `Cancel` (initial focus) and destructive crimson `Delete` (`#B42318`) buttons. `Escape` closes safely and restores focus.

### 3.6 Empty State
* Distinct calm empty states inside the task container:
  * **No tasks yet:** Short guidance + button to focus `Quick Add` or open `Create Task`.
  * **No filter matches:** Active filter summary + `"Clear filters"` button.
  * **No completed tasks:** `"No completed tasks yet"`.

### 3.7 Loading State
* Skeleton task rows and stats digit placeholders matching exact row/card geometry (`aria-busy="true"`, `role="status"`), with pulse animation disabled under `prefers-reduced-motion`.
* Row-level pending indicator during completion/deletion and button disabled state during form submission.

### 3.8 Error State
* Calm inline error card (`--priority-high-bg` / `--priority-high-fg` tokens) with friendly message (never stack traces or SQL errors) and a `"Retry"` button calling SWR `mutate()`.
* Mutation errors surface inline without discarding unsaved form input.

### 3.9 Responsive Mobile Layout (`360px – 767px`)
* **Navigation:** Sidebar collapses into a compact top bar (`Planora` + Search trigger) and a 4-item compact navigation strip (`Home`, `Tasks`, `Completed`, `Settings`) with `>= 44×44px` touch targets.
* **Atmospheric Hero:** Compact height (`190px–220px`); celestial sun/crescent moon + stars scaled and positioned cleanly in the upper-right so **100% of the celestial body remains clearly visible** without overlapping greeting text.
* **Content Stack:** Single-column vertical stack: Hero → `Quick Add` → `Today's Tasks` → `Total / Pending / Completed` 3-up compact row.
* **Forms & Dialogs:** Full-width with `16px` safe viewport margins; zero horizontal overflow at `360px`.

### 3.10 Responsive Tablet Layout (`768px – 1023px`)
* **Navigation:** Compact icon+label rail (`80px`) or top horizontal bar preserving horizontal content room.
* **Hero & Grid:** Hero height `230px–250px` with full celestial visibility; task grid adapts cleanly (`1-col` at `768px–899px`, `2-col` at `900px–1023px`). Centered modal (`max-w-[520px]`).

### 3.11 Responsive Desktop Layout (`1024px – 1439px` & `1440px+` Wide)
* **1024px–1439px:** Persistent `220px` sidebar, `260px–300px` hero, and 2-column workspace (`~62%` Tasks / `~38%` Quick Add + Stats).
* **1440px+ Wide:** Centered content max-width (`1280px`) inside the atmospheric canvas, preserving generous padding and readable task widths without stretching cards excessively.

### 3.12 Light Theme (`[data-theme="light"]`)
* Forces light UI surfaces (`--page-bg: #FAFBFD`, `--card-bg: #FFFFFF`, `--border-color: #E7EAF0`, `--text-color: #202938`, `--muted-color: #687386`) for task cards, inputs, dialogs, and navigation surfaces.
* **Night period exception (approved):** During Night (`19:00–05:59`), the sky remains deep midnight blue (`#172342` → `#26365E` → `#465887`) with light greeting text (`#F4F6FF`) while task cards and sidebar/app surfaces use Light theme surface tokens (`#F4F5FC` / `#FFFFFF`).

### 3.13 Dark Theme (`[data-theme="dark"]`)
* Forces dark UI surfaces (`--page-bg: #111827`, `--card-bg: #1B2433`, `--border-color: #303B4D`, `--text-color: #F3F6FC`, `--muted-color: #AAB5C5`) for task cards, inputs, dialogs, and navigation surfaces.
* **Time-of-day sky preservation (approved):** Morning, Afternoon, and Evening retain their pastel sky gradients, sun/clouds, and high-contrast period greeting text (`--scene-text`) over the sky, while Night keeps its midnight-blue sky with dark task surfaces (`#1B2433` cards and `#F3F6FC` text).

### 3.14 System Theme (Default)
* Default setting persisted in `localStorage` (`planora-theme`, default `'system'`).
* Tracks `window.matchMedia('(prefers-color-scheme: dark)')` dynamically for `[data-theme="light" | "dark"]`, while `APP_TIMEZONE` local time independently drives `[data-period="morning|afternoon|evening|night"]`.
* Includes a minimal inline theme-init script in `layout.tsx` to avoid surface flash before hydration.

---

## 4. Design Token Integration

* **Source Integrity:** Files in `docs/Planora_UIUX_Design_Reference_Package/` remain unmodified.
* **Application CSS (`src/app/globals.css`):**
  * Incorporates all variables from `planora-tokens.css` and `design-tokens.json`: spacing (`4px`–`80px`), radii (`8px`–`999px`), shadows (`--shadow-card`, `--shadow-floating`), priority badges (`high`, `medium`, `low`), `[data-period="morning|afternoon|evening|night"]` palettes, `[data-theme="light|dark"]` surface tokens, and `@media (prefers-reduced-motion: reduce)` rules.
  * Adds overdue warning tokens (`--overdue-bg: #FCE4E4`, `--overdue-fg: #B42318`) and accessible focus ring tokens (`--focus-ring`).
  * **Strict Visual Guardrails:**
    * Zero `backdrop-filter` / `backdrop-blur-*` (no glassmorphism).
    * Zero CSS `filter: blur(...)` on layout surfaces or motion blur.
    * Zero green accent tokens or utility classes (`emerald-*`, `green-*`, `teal-*`) anywhere in the UI.
    * Original emoji colors preserved (`☀️`, `☁️`, `🌇`, `🌙`).

---

## 5. Four-Period Atmospheric Scene Implementation

### 5.1 Deterministic Period Selection & Display Labels (`src/lib/dates.ts`)
Pure helper `getTimePeriod(date: Date, timeZone: string): TimePeriod`:
* Extracts the `0–23` hour in `APP_TIMEZONE` via `Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hour12: false })`.
* Exact period selection logic vs. approved display range labels:

| Period | Exact Time Logic (`APP_TIMEZONE`) | Displayed Header Range | Greeting |
|---|---|---|---|
| `morning` | `06:00–10:59` (`hour >= 6 && hour <= 10`) | `06:00 – 11:00` | `Good Morning ☀️` |
| `afternoon` | `11:00–15:59` (`hour >= 11 && hour <= 15`) | `11:00 – 16:00` | `Good Afternoon ☁️` |
| `evening` | `16:00–18:59` (`hour >= 16 && hour <= 18`) | `16:00 – 19:00` | `Good Evening 🌇` |
| `night` | `19:00–05:59` (`hour >= 19 \|\| hour <= 5`) | `19:00 – 06:00` | `Good Night 🌙` |

* **Dev/Test-Only Deterministic Preview (`previewPeriod`):** When `process.env.NODE_ENV !== 'production'`, `?previewPeriod=morning|afternoon|evening|night` overrides the active period cleanly for deterministic visual and screenshot testing without waiting for wall-clock time. Disabled in production builds.

### 5.2 Independent Layered Scene (`AtmosphericScene.tsx`)
Built from responsive, resolution-independent **SVG + CSS layers** (never a stretched screenshot or corner botanical overlay):
1. **Sky Backdrop (`aria-hidden="true"`):** Full-bleed vertical gradient (`--sky-top` → `--sky-mid` → `--sky-horizon`).
2. **Celestial Layer:**
   * **Morning:** Large SVG sun disc (`#FFE66D`) + radial SVG glow (`#FFD98A`), rising from behind the horizon hills (`120–160px` on desktop, `76–96px` on mobile).
   * **Afternoon:** Bright SVG sun (`#FFF2A6`, `100–136px` desktop, `68–84px` mobile) in upper-right sky + 3–4 soft flat SVG clouds (`#FFFFFF`).
   * **Evening:** Large SVG sun (`#FFD36A` + `#FFB77E` halo) visibly descending toward and behind the horizon hills.
   * **Night:** Large luminous SVG crescent moon (`#FFF8E8`, `96–128px` desktop, `64–80px` mobile) + 18–24 crisp SVG stars (`#FFFFFF` at varied sizes `1.5px–3.5px`).
3. **Horizon & Layered Hills:** 3 layered SVG mountain/hill silhouettes using `--landscape` tones that frame the horizon and naturally mask the rising/setting sun arc.

---

## 6. Animation and Motion Specification

### 6.1 Engine & Scroll Rules
* **GSAP (`3.15.1`):** Scoped via `gsap.context()` inside `use-scene-animations.ts` for leak-free React cleanup.
* **Lenis (`1.3.30`):** Enabled in `SmoothScrollProvider.tsx` **only** when `prefers-reduced-motion` is false AND `(pointer: fine)` matches desktop/mouse scrolling. Automatically calls `lenis.stop()` while any modal dialog is open and `lenis.start()` on close so native mobile scrolling, dialog scrolling, and keyboard navigation are never impaired.
* **3D Rule:** Phase 1 uses crisp layered 2D SVG/CSS artwork (zero heavy WebGL canvas or glowing AI orb). If any subtle secondary 3D transform (`perspective` / `translateZ`) is applied, it remains purely subordinate to the primary sun/moon.

### 6.2 Final GSAP Timeline Specification (`transform` & `opacity` Only)
1. **Morning Sunrise:** Sun animates upward from behind the horizon (`yPercent: 55 -> 0`, `scale: 0.92 -> 1`, `opacity: 0.65 -> 1`, `1.6s`, `power2.out`) while horizon glow eases in (`opacity: 0.35 -> 1`).
2. **Afternoon Daylight:** Sun halo breathes calmly (`scale: 1 -> 1.04`, `6s`, `yoyo: true`, `repeat: -1`, `sine.inOut`); 3–4 clouds drift horizontally across the sky (`xPercent` slow linear drift `30s–48s`, `repeat: -1`).
3. **Evening Sunset:** Sun descends visibly toward and partially below the horizon (`yPercent: -35 -> 30`, `opacity: 1 -> 0.85`, `1.8s`, `power2.inOut`) as warm sunset glow softens.
4. **Night Moon & Stars:** Crescent moon fades and lifts subtly (`opacity: 0 -> 1`, `y: 12 -> 0`, `1.2s`, `power2.out`); star groups stagger in (`0.8s`) and twinkle calmly (`opacity: 0.45 <-> 1`, `3.2s–5.2s`, `sine.inOut`, `repeat: -1`, never rapid flashing).
5. **Period Transition:** Calm opacity crossfade (`0.75s`, `power2.out`) + CSS variable transitions (`0.6s ease`) when period changes.
6. **UI Micro-Interactions:** Subtle CSS transitions (`120ms–180ms`) on buttons, checkboxes, and task rows.
7. **Visibility & Reduced Motion:**
   * Pauses all looping GSAP timelines when `document.hidden` is true or hero is scrolled out of view (`IntersectionObserver`).
   * Under `prefers-reduced-motion: reduce`, skips all timelines, snaps celestial elements immediately (`gsap.set`) to their resting scene positions, and disables Lenis interpolation.

---

## 7. Responsive Behaviour

| Breakpoint | Range | Navigation | Hero & Celestial Scene | Workspace Grid | Dialogs / Controls |
|---|---|---|---|---|---|
| **Mobile** | `360px–767px` | Compact top bar + 4-item nav strip | `190px–220px` height; sun/moon upper-right, 100% visible | 1-col stack (`Quick Add` → `Tasks` → `Stats`) | Full-width (`16px` margin), `>= 44×44px` touch targets, no horizontal scroll |
| **Tablet** | `768px–1023px` | Compact rail (`80px`) or top bar | `230px–250px` height; celestial scaled cleanly | 1-col (`768–899px`) or 2-col (`900–1023px`) | Centered modal (`max-w-[520px]`), `>= 44px` targets |
| **Desktop** | `1024px–1439px` | Persistent `220px` sidebar | `270px–300px` height; full horizon | 2-col CSS Grid (`minmax(0, 1.6fr) minmax(300px, 1fr)`) | Centered modal (`max-w-[540px]`), `24px` padding |
| **Wide** | `1440px+` | Persistent `240px` sidebar | `300px` height inside `max-w-[1280px]` shell | Same 2-col ratio capped cleanly | Centered modal (`max-w-[560px]`), comfortable line lengths |

---

## 8. Component Architecture

* **Server Component (`src/app/page.tsx`):** Reads `APP_TIMEZONE` via `getEnv()`, computes initial `TimePeriod`, checks non-prod `searchParams.previewPeriod`, and renders `<PlanoraWorkspace />`. Zero direct imports of `services`, `repositories`, or `db`.
* **Client Components (`src/components/**`):** Call `/api/tasks*` exclusively via `src/components/tasks/task-client.ts` + SWR. Zero imports from `services`, `repositories`, `db`, or `agent`.
* **Folder Layout (Strict `ARCHITECTURE.md` §4 compliance):**
```text
src/components/
├── ui/
│   ├── Button.tsx
│   ├── ModalDialog.tsx
│   ├── ConfirmDialog.tsx
│   ├── ThemeProvider.tsx
│   ├── SmoothScrollProvider.tsx
│   ├── AtmosphericScene.tsx
│   └── use-scene-animations.ts
└── tasks/
    ├── task-client.ts
    ├── PlanoraWorkspace.tsx
    ├── QuickAddCard.tsx
    ├── TaskStatsCard.tsx
    ├── TaskFilters.tsx
    ├── TaskList.tsx
    ├── TaskItem.tsx
    ├── TaskFormDialog.tsx
    └── SettingsView.tsx
```

---

## 9. Backend Implementation Sequence

1. **`src/lib/dates.ts`:** Add `TimePeriod`, `getTimePeriod(date, timeZone)`, `getTimePeriodMetadata(period)`, `formatTaskDueDate(iso, timeZone)`, and `isTaskOverdue(dueDate, completed, now)`.
2. **`src/validation/task.schema.ts`:** Shared Zod schemas (`taskIdSchema`, `taskPrioritySchema`, `createTaskSchema`, `updateTaskSchema`, `listTasksQuerySchema`) and TypeScript DTO/input types.
3. **`src/repositories/task.repository.ts`:** Drizzle ORM CRUD + filtered/sorted listing, every query strictly scoped with `eq(tasks.userId, userId)`.
4. **`src/services/task.service.ts`:** Business rules (`create`, `list`, `getById`, `update`, `delete`, `complete` idempotent, `getPending`), throwing `NotFoundError` for missing or foreign tasks.
5. **Route Handlers:**
   * `src/app/api/tasks/route.ts` (`GET`, `POST`)
   * `src/app/api/tasks/[id]/route.ts` (`GET`, `PATCH`, `DELETE`)
   * `src/app/api/tasks/[id]/complete/route.ts` (`POST`)
6. **API Reference:** Create `docs/API.md` documenting `GET /api/health` and all `/api/tasks*` endpoints.

---

## 10. Frontend Implementation Sequence

1. **Tokens & Theme Base:** Update `src/app/globals.css` with `planora-tokens.css` variables, `[data-period]`, `[data-theme]`, and reduced-motion rules; add non-flashing theme script in `src/app/layout.tsx`.
2. **Providers & Atmospheric Scene:** Implement `ThemeProvider.tsx`, `SmoothScrollProvider.tsx`, `AtmosphericScene.tsx`, and `use-scene-animations.ts`.
3. **UI Primitives:** Implement `Button.tsx`, `ModalDialog.tsx`, and `ConfirmDialog.tsx`.
4. **Task Client & Views:** Implement `task-client.ts`, `TaskItem.tsx`, `TaskList.tsx`, `TaskFilters.tsx`, `TaskFormDialog.tsx`, `QuickAddCard.tsx`, `TaskStatsCard.tsx`, `SettingsView.tsx`, and `PlanoraWorkspace.tsx`.
5. **Page Wiring:** Connect `src/app/page.tsx` to pass `APP_TIMEZONE`, initial `TimePeriod`, and dev-only `previewPeriod`.

---

## 11. Updated Dependency Approval List

Approved Phase 1 runtime dependencies (React component test libraries `@testing-library/react`, `@testing-library/jest-dom`, and `jsdom` are **deferred to Phase 4** per `docs/PHASES.md`):

| Package | Version | Classification | Purpose | Reason Needed |
|---|---|---|---|---|
| `swr` | `2.5.1` | Runtime | Client data fetching, caching, revalidation | Required by `SRS.md` §2.4 (`D-009`) and `PHASES.md` Phase 1 for task queries, loading/error states, and post-mutation revalidation. |
| `gsap` | `3.15.1` | Runtime | Timeline animation engine | Required by Design Brief for sunrise, sunset, cloud drift, star twinkle, and period transitions (`gsap.context()` handles cleanup without needing `@gsap/react`). |
| `lenis` | `1.3.30` | Runtime | Smooth scrolling engine | Required by Design Brief for restrained desktop smooth scroll with clean disable/pause hooks for modals, touch devices, and `prefers-reduced-motion`. |

---

## 12. Unit and Integration Testing Strategy

1. **Unit Tests (`tests/unit/` — no DB, no network):**
   * `task.schema.test.ts`: Title bounds (`1–200`), description max (`2000`), default priority (`MEDIUM`), ISO datetime validation, empty `PATCH` rejection, invalid UUID rejection (`FR-TASK-008`).
   * `task.service.test.ts`: Every `taskService` method tested with mocked `taskRepository`, including `NotFoundError` mapping and idempotent `complete` (`FR-TASK-006`), targeting `>= 80%` line coverage (`NFR-MAINT-002`).
   * `dates-period.test.ts`: Boundary tests for `getTimePeriod` at `05:59`, `06:00`, `10:59`, `11:00`, `15:59`, `16:00`, `18:59`, `19:00` in `Asia/Kolkata` and UTC, plus `isTaskOverdue` (`FR-UI-004`).
2. **Integration Tests (`tests/integration/` against `planora_test`):**
   * `task.repository.test.ts`: CRUD, all filters/search/sorting, and **2-user isolation (`user-a` vs `user-b`)** (`FR-TASK-010`).
   * `tasks-api.test.ts`: All 6 REST operations (`POST 201`, `GET list`, `GET :id`, `PATCH :id`, `DELETE :id 204`, `POST :id/complete` repeat idempotency `200`), `400 VALIDATION_ERROR`, `404 NOT_FOUND`, `FR-TASK-010` isolation, and `1,000`-task `< 300ms` latency verification (`NFR-PERF-001`).

---

## 13. Responsive and Visual Verification Strategy

1. **Deterministic 4-Period Control:** Use `?previewPeriod=morning|afternoon|evening|night` (non-production only) to inspect and capture all four scenes deterministically without waiting for real clock transitions.
2. **Viewport × Period × Theme Verification Matrix (via Chrome DevTools / Live Browser):**
   * **Widths:** `360px` (Mobile), `768px` (Tablet), `1024px` (Desktop), `1440px` (Wide Desktop).
   * **Periods:** `Morning`, `Afternoon`, `Evening`, `Night` across `System`, `Light`, and `Dark` themes.
   * **Checks:**
     * Compare desktop renders side-by-side against `03_planora_four_period_dashboard_concept.png` and `02_time_of_day_palette_reference.webp`.
     * Confirm `scrollWidth <= innerWidth` (zero horizontal overflow) at every breakpoint.
     * Confirm sun, crescent moon, and stars are clearly visible at `360px`, `768px`, `1024px`, and `1440px`.
     * Verify sunrise/sunset GSAP movement, cloud drift, moon/star fade + slow twinkle, and static fallback under `prefers-reduced-motion: reduce`.
     * Verify keyboard-only navigation, visible focus rings, `Escape`/focus-trap on dialogs, and WCAG AA contrast.

---

## 14. Performance and Accessibility Requirements

* **Performance:**
  * PostgreSQL queries utilize `(user_id, completed)` and `(user_id, due_date)` indexes (`NFR-PERF-001` `< 300ms` p95).
  * Animations use `transform` and `opacity` only; zero `backdrop-filter`, zero CSS `filter: blur`, zero continuous WebGL.
  * GSAP timelines pause on `document.hidden` and offscreen observer.
* **Accessibility (`NFR-A11Y-001`):**
  * Semantic HTML (`<nav>`, `<main>`, `<header>`, `<section>`, `<button>`, explicit `<label>`), `h1`/`h2` hierarchy, `:focus-visible` outlines.
  * Modal focus trapping, `Escape` close, and focus restoration.
  * `>= 44×44px` touch targets on mobile/tablet; WCAG AA contrast across all 4 periods × Light/Dark themes.

---

## 15. Remaining Risks and Investigation Findings

1. **Missing Asset — `01_dashboard_atmosphere_reference.webp` (Investigated, Unrecovered):**
   * *Investigation:* Searched the entire `D:\Planora` workspace and `docs/` directory (`Planora_UIUX_Design_Reference_Package/`). No design reference `.zip` archive is present in the repository, and `reference-images/` contains only `02_time_of_day_palette_reference.webp` and `03_planora_four_period_dashboard_concept.png`.
   * *Impact & Handling:* Per instruction, no replacement was invented. Implementation will follow `02_time_of_day_palette_reference.webp`, `03_planora_four_period_dashboard_concept.png`, `design-tokens.json`, and `planora-tokens.css` (and can incorporate `01_dashboard_atmosphere_reference.webp` if provided before/during visual verification).
2. **`SRS.md` `D-040` Governance Status (`Pending`):**
   * `SRS.md` §15 `D-040` ("Manual theme override") remains **`Pending`** until its formal decision is approved by the Product Owner. Do not change `D-040` in `SRS.md` without explicit formal decision approval.
3. **Browser Verification Dependency:**
   * Full visual/motion verification at `360px`/`768px`/`1024px`/`1440px` requires running the local dev/start server and inspecting via browser DevTools after Phase 1 implementation.

---

## 16. Phase 1 Complete Acceptance Checklist

- [ ] Approved Phase 1 dependencies (`swr`, `gsap`, `lenis`) installed at compatible stable versions; no Phase 4 test libs installed early.
- [ ] `src/validation/task.schema.ts`, `src/repositories/task.repository.ts`, `src/services/task.service.ts`, and `/api/tasks*` routes implemented following `ARCHITECTURE.md` layer rules.
- [ ] All `FR-TASK-001` to `FR-TASK-010` unit and `planora_test` integration tests pass (including 2-user isolation, idempotent `complete`, and `< 300ms` query check).
- [ ] Service layer achieves `>= 80%` line coverage (`NFR-MAINT-002`).
- [ ] All 14 screens/states/theme modes implemented cleanly with zero AI/agent code and zero Phase 1B extensions.
- [ ] All 4 periods (`06:00 – 11:00`, `11:00 – 16:00`, `16:00 – 19:00`, `19:00 – 06:00`) match approved tokens and exact boundary logic (`06:00–10:59`, `11:00–15:59`, `16:00–18:59`, `19:00–05:59`).
- [ ] Night sky remains midnight blue in `System`, `Light`, and `Dark` themes while task cards/surfaces adapt to the selected theme.
- [ ] All four celestial scenes and their GSAP animations (Morning rising sun, Afternoon sun + drifting clouds, Evening setting sun, Night crescent moon + twinkling stars), Lenis smooth scroll, and `prefers-reduced-motion: reduce` static fallback work cleanly.
- [ ] Zero decorative corner botanicals, zero notification bells/user avatars/auth UI, zero glassmorphism, zero green accents.
- [ ] Sun, crescent moon, and stars remain clearly visible with zero horizontal overflow at `360px`, `768px`, `1024px`, and `1440px`.
- [ ] `docs/API.md` created and `docs/PHASES.md` Phase 1 checklist updated (`SRS.md` `D-040` kept `Pending` until formal decision approval).
- [ ] `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run test`, `npm.cmd run test:integration`, and `npm.cmd run build` all pass.
- [ ] Phase 0 files remain intact (aside from additive `getTimePeriod`/date helpers in `src/lib/dates.ts` and token/layout additions in `src/app/globals.css` & `layout.tsx`).
