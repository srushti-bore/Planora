# Planora — WP-1B-05 Complete Implementation Plan & Readiness Audit

## Today & Upcoming Views (`FR-EXT-003`)

**Product:** Planora — AI-Powered To-Do & Personal Assistant  
**Phase / Work Package:** Phase 1B — `WP-1B-05` (Today & Upcoming Views)  
**Document Type:** Architecture, Date/Timezone Design, API & UX Specification, Test Strategy & Readiness Audit (**Planning Only**)  
**Status:** `WP-1B-05 PLAN APPROVED — AWAITING EXPLICIT IMPLEMENTATION AUTHORIZATION`  
**Date:** 2026-12-17

> [!IMPORTANT]
> **STRICT AUTHORIZATION GATE:** This is a **planning-only deliverable**. No application source code, database schemas, Drizzle migrations, package dependencies, tests, or Git commits have been created or modified for `WP-1B-05`. Implementation begins **only** after explicit Product Owner approval.

---

## 1. Mandatory Pre-Flight Inspection & Repository Reconciliation

### 1.1 Git Branch & Committed Milestone Verification

- **Active Branch:** `main`, tracking `origin/main` (`0` ahead, `0` behind; `nothing to commit, working tree clean`).
- **Verified Committed & Pushed Milestones:**
  - `96234ac`: Phase 0 (Foundation) + Phase 1 (Classic CRUD & Four-Period UI)
  - `dd2a495`: Phase 1B Master Plan + `WP-1B-01` (Governance & Dark Mode Closure)
  - `bbcf21c`: `WP-1B-02` (Soft-Delete Foundation, Trash & 30-Day Retention)
  - `378e455`: `WP-1B-03` (Projects & Tags Organization)
  - `ff0e6cf`: `WP-1B-04` (Subtasks & Flat Checklists — `feat(wp-1b-04): implement flat subtasks and checklists (FR-EXT-002, D-046, PO-1B-EDGE-05)`)
- **Drizzle Migration State Verified:** `0000_icy_slipstream.sql`, `0001_spicy_fixer.sql`, `0002_purple_skin.sql`, `0003_loud_toxin.sql`.

### 1.2 Actual Codebase Findings (Reconciled Against Docs)

1. **Home / Today View Gap (`TD-UI-001`):**
   - In [PlanoraWorkspace.tsx](../src/components/tasks/PlanoraWorkspace.tsx), the `Home` view renders under `"Today's Tasks"` using `homeTasks = pendingTasks.length > 0 ? pendingTasks : allTasks`.
   - This currently mixes overdue tasks, today's due tasks, future due tasks, and undated tasks into a single undifferentiated list instead of enforcing `APP_TIMEZONE` today boundaries (`D-047`, `PO-1B-EDGE-06`).
2. **Date Filter Timezone Drift (`TD-UI-002`):**
   - In [PlanoraWorkspace.tsx](../src/components/tasks/PlanoraWorkspace.tsx), `filteredTasksUrl` constructs `dueAfter: `${filters.dueAfterDate}T00:00:00.000Z`` and `dueBefore: `${filters.dueBeforeDate}T23:59:59.999Z`` in UTC instead of `APP_TIMEZONE` day bounds.
3. **Mobile Navigation Capacity (`RISK-1B-07`):**
   - [PlanoraWorkspace.tsx](../src/components/tasks/PlanoraWorkspace.tsx) currently renders `5` `NAV_ITEMS` (`home`, `tasks`, `completed`, `trash`, `settings`) inside `grid-cols-5` on mobile (`< md`). Adding `Upcoming` produces `6` items, requiring a clean layout adjustment (`grid-cols-3` two-row mobile grid) so `360px` viewports maintain `>= 44×44px` touch targets with zero horizontal overflow or truncated labels.
4. **Existing Date Utilities ([src/lib/dates.ts](../src/lib/dates.ts)):**
   - Already provides `getHourInTimeZone`, `getTimePeriod`, `isTaskOverdue`, `toDateTimeLocalInput`, `fromDateTimeLocalInput` (iterative `Intl.DateTimeFormat` UTC convergence), and private `getZonedParts`.
   - No `getZonedDayBounds`, calendar-day stepping, or `getUpcomingWindowBounds` helpers exist yet.
5. **Existing Backend & Indexes ([src/db/schema.ts](../src/db/schema.ts), [src/repositories/task.repository.ts](../src/repositories/task.repository.ts)):**
   - `tasks_user_active_due_idx` `(user_id, deleted_at, due_date)` and `tasks_user_active_completed_idx` `(user_id, deleted_at, completed)` already exist, along with `hydrateTasksWithExecutor` (batch-loading `projects`, `tags`, and `task_subtasks` summaries with zero N+1 queries).
6. **Environment & Security:**
   - [src/lib/env.ts](../src/lib/env.ts) validates `APP_TIMEZONE` as an IANA timezone defaulting to `'Asia/Kolkata'`. (`.env` / `.env.local` were never inspected.)

---

## 2. Approved Requirements & Scope Boundaries

### 2.1 Governing Decisions

- **`FR-EXT-003` (Today and Upcoming views):** Dedicated `Today` (Home) and `Upcoming` views bucketed in `APP_TIMEZONE`.
- **`D-047` (`Confirmed` in [SRS.md](SRS.md) §15):**
  - Home / Today displays tasks due today.
  - Undated active tasks (`dueDate === null`) appear in a separate **Undated Tasks** section on Home (never mixed into due-today).
  - Dedicated **Upcoming** view for future scheduled tasks.
- **`PO-1B-EDGE-06` (`Provisional V1 Default` in [SRS.md](SRS.md) §15):**
  - Today displays overdue pending tasks in a separate **Overdue** section.
- **`PO-1B-EDGE-07` (`Provisional V1 Default` in [SRS.md](SRS.md) §15):**
  - Fixed Upcoming horizon: **`14` days** (`UPCOMING_HORIZON_DAYS = 14`).
  - No unnecessary pagination or complex custom query engine.

### 2.1.1 Approved `WP-1B-05` Product Owner Decisions

| ID            | Decision                  | Approved Behavior                                                                                                                                                                                                                                                                                                                                                          | Status       |
| ------------- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| `PO-1B-05-01` | Completed tasks due today | Completed tasks due today MUST remain visible and appear at the bottom of **Today's Tasks** (`completed ASC, due_date ASC, priority DESC, created_at DESC`), with pending tasks always appearing before completed tasks.                                                                                                                                                   | **Approved** |
| `PO-1B-05-02` | Completed Upcoming tasks  | Completed Upcoming tasks are hidden by default (`includeCompleted = false`). Provide a user-controlled `"Show completed"` toggle; when enabled (`includeCompleted = true`), completed tasks render within the **same fixed 14-day Upcoming horizon** (`[startOfTomorrow, endExclusive)`), sorted after pending items per day. The toggle must never expand the date range. | **Approved** |

### 2.2 Explicit Exclusions

- **No `WP-1B-06`–`08` scope:** No bulk selection/complete/trash bars, no recurring task rules, and no Calendar grid view.
- **No Phase 2+ AI/Agent scope:** Zero `src/agent/*` changes or AI packages (`eslint.config.mjs` enforced).
- **No schema changes or migrations:** Reuses existing `tasks`, `projects`, `tags`, `task_tags`, `task_subtasks` tables and indexes.

---

## 3. Functional Design: Today & Upcoming Experiences

### 3.A Today View (Home)

1. **Section Structure & Recommended Ordering:**
   Render three clearly separated, self-contained sections in the Home main column (below `QuickAddCard` on mobile, left primary column on `lg:` desktop):
   1. **Overdue** _(shown whenever `overdue.length > 0`; collapsed/omitted or compact empty state — see §3.A.6)_
   2. **Today's Tasks** _(always rendered with task count and `+ New Task` CTA)_
   3. **Undated Tasks** _(always rendered separately below Today's Tasks per `D-047`)_
   - _Ordering rationale:_ Resolving overdue work first (`Overdue` -> `Today's Tasks` -> `Undated Tasks`) matches standard daily triage workflows and `WP_1B_IMPLEMENTATION_PLAN.md` §3.3, while hiding an empty `Overdue` banner avoids visual noise when the user is caught up.

2. **Exact Bucket Classification (`APP_TIMEZONE`):**
   Let `[startOfToday, startOfTomorrow)` be the exact UTC instant interval for today's calendar date in `APP_TIMEZONE`:
   - **Overdue:** `deleted_at IS NULL` AND `completed = false` AND `due_date IS NOT NULL` AND `due_date < startOfToday`.
     - _Rationale for `< startOfToday` vs. `< now`:_ Matches `AC-1B-008` (`[startOfToday, startOfTomorrow)`), ensures tasks due earlier _today_ (e.g., 10:00 AM today when current time is 2:00 PM) remain inside **Today's Tasks** for the entire local calendar day instead of jumping sections mid-day, while `TaskItem` continues displaying its inline `Overdue` badge via `isTaskOverdue(dueDate, completed, now)`!
     - Completed tasks from previous days are excluded from Overdue (they belong in `Completed` / `All Tasks`).
     - Sorted by `due_date ASC, priority DESC, created_at DESC` (oldest overdue first).
   - **Today's Tasks:** `deleted_at IS NULL` AND `due_date >= startOfToday` AND `due_date < startOfTomorrow`.
     - **Completed tasks (`PO-1B-05-01`):** Completed tasks due today MUST remain visible at the bottom of **Today's Tasks**, with pending tasks appearing before completed tasks (`completed ASC, due_date ASC, priority DESC, created_at DESC`), consistent with `D-046` subtask auto-completion and `D-047`.
   - **Undated Tasks:** `deleted_at IS NULL` AND `due_date IS NULL` AND `completed = false`.
     - _Rationale:_ Shows active pending undated tasks so quick-added undated tasks remain immediately actionable on Home (`D-047`), while historical completed undated tasks stay in the `Completed` view without cluttering Home.
     - Sorted by `priority DESC, created_at DESC`.

3. **Completed-Task Lifecycle & Visibility Rules (All 6 Cases):**
   - **Completed tasks due today (`PO-1B-05-01`):** Remain visible checked/strikethrough at the bottom of **Today's Tasks** (`completed ASC`), after all pending Today tasks.
   - **Completed overdue tasks (`dueDate < startOfToday`, `completed = true`):** Excluded from **Overdue** (`isTaskOverdue` is `false` once completed); visible in `Completed` and `All Tasks`.
   - **Completed undated tasks (`dueDate IS NULL`, `completed = true`):** Excluded from Home **Undated Tasks**; visible in `Completed` and `All Tasks`.
   - **Completed Upcoming tasks (`dueDate` in `[startOfTomorrow, endExclusive)`, `completed = true` — `PO-1B-05-02`):** Hidden by default (`includeCompleted = false`); revealed via the `"Show completed"` toggle strictly within the **same fixed 14-day horizon** (`Show completed` never expands the 14-day date window).
   - **Tasks completed after the view has loaded:** Completion (manual checkbox or `D-046` final subtask auto-complete) triggers `revalidateAll()` so Overdue, Undated, and pending Upcoming tasks (when `"Show completed"` is off) leave those active lists immediately, while Today tasks remain visible at the bottom of **Today's Tasks** (`PO-1B-05-01`).
   - **Tasks reopened after completion:** Unchecking a completed task (`PATCH /api/tasks/:id { completed: false }`) triggers `revalidateAll()` and immediately restores it into Overdue (`< startOfToday`), Today (`[startOfToday, startOfTomorrow)` — sorted into the pending section above completed items), Undated (`null`), or Upcoming (`[startOfTomorrow, endExclusive)`), or keeps it in `All Tasks` if `>= endExclusive`. Reopening a completed _subtask_ keeps the parent completed per `PO-1B-EDGE-05`.

4. **Subtasks, Edits, Date Moves & Refresh:**
   - All three sections render `TaskItem` via `TaskList`, preserving `subtaskSummary` pills, expandable `SubtaskChecklist` drawers, project/tag clickable badges, and `Edit`/`Delete` actions.
   - Completing a task (or its final subtask via `D-046`) or editing `dueDate` in `TaskFormDialog` calls `revalidateAll()`, immediately refreshing `/api/tasks/today`, `/api/tasks/upcoming`, `/api/tasks*`, `/api/projects*`, `/api/tags*`, and `TaskStatsCard` counts:
     - Moving a task from Undated -> Today moves it from **Undated Tasks** to **Today's Tasks**.
     - Moving a task from Overdue -> Today/Tomorrow removes it from **Overdue** and places it into **Today's Tasks** or **Upcoming**.
     - Moving a task from Today -> Next week removes it from **Today's Tasks** and places it into **Upcoming**.

5. **Empty States:**
   - **Overdue:** Omitted when `overdue.length === 0` (zero clutter when caught up).
   - **Today's Tasks:** Clean dashed empty state (`"Nothing due today"`, `"Tasks with today's due date appear here. Add one or pick a date below."` + `+ Add a task` CTA focusing `QuickAddCard`).
   - **Undated Tasks:** Clean dashed empty state (`"No undated tasks"`, `"Tasks created without a due date appear here until you schedule them."`).

---

### 3.B Upcoming View

1. **Fixed 14-Day Inclusive Horizon (`PO-1B-EDGE-07`):**
   - **Horizon Evaluation:** A configurable `days` parameter (e.g., `1..30`) conflicts with `PO-1B-EDGE-07`'s approved `14`-day horizon and adds API/UI surface without V1 user value. Therefore, `WP-1B-05` enforces a **fixed 14-day horizon** (`UPCOMING_HORIZON_DAYS = 14`), and `/api/tasks/upcoming` **does not permit callers to request 15–30 days**.
   - **Exact Inclusive Boundaries in `APP_TIMEZONE`:**
     - `startDateKey`: `addCalendarDays(todayDateKey, +1)` (Tomorrow, Day `+1`).
     - `endDateKey`: `addCalendarDays(todayDateKey, +14)` (Day `+14`, **inclusive**).
     - Exact UTC instant interval: `[startOfTomorrow, endExclusive)` where `startOfTomorrow` is `00:00:00.000` local on `startDateKey` (`due_date >= startOfTomorrow`) and `endExclusive` is `00:00:00.000` local on `addCalendarDays(todayDateKey, +15)` (`due_date < endExclusive`, covering through `23:59:59.999` local on `endDateKey`).
     - Zero overlap with Today (`< startOfTomorrow`), strictly excludes **Overdue** (`< startOfToday`), and strictly excludes **Undated** (`dueDate IS NULL`).

2. **Grouping, Ordering & Completed Visibility:**
   - Tasks are grouped by local calendar date key (`YYYY-MM-DD` in `APP_TIMEZONE`), sorted chronologically ascending (`dateKey ASC`).
   - Day group headers render clear human labels: e.g., `Tomorrow — Fri, Dec 18`, `Sat, Dec 19`, ..., through Day `+14`, with a per-day task count badge. Only non-empty days render sections so sparse 14-day schedules stay clean and scannable.
   - Within each day group, tasks sort by `completed ASC, due_date ASC, priority DESC, created_at DESC`.
   - **Completed tasks (`PO-1B-05-02`):** Hidden by default (`includeCompleted = false`) so Upcoming focuses on pending work, with a user-controlled `"Show completed"` toggle in the Upcoming header (`aria-pressed`) that re-queries `includeCompleted=true` strictly within the **same fixed 14-day horizon** (`[startOfTomorrow, endExclusive)`). The toggle must never expand the date range.

3. **Filters, Date Changes & Empty State:**
   - Upcoming header includes **Project** filter (`All projects`, `Inbox (No project)`, or specific Project), **Tag** filter, and `"Show completed"` toggle (reusing existing `projects` and `tags` SWR data).
   - Editing any task's `dueDate` via `TaskFormDialog` triggers `revalidateAll()`, moving the task seamlessly between day groups, out of Upcoming (if moved to Today, Past, Undated, or >14 days), or into Upcoming.
   - Empty state: When 0 tasks fall in the next 14 days (or match the active Project/Tag filter), render a clean empty state with a `+ New Task` CTA (or `Reset filters` button if filtered).

---

## 4. Date & Timezone Correctness (`src/lib/dates.ts`)

All timezone logic lives exclusively in [src/lib/dates.ts](../src/lib/dates.ts) using the server-validated `APP_TIMEZONE` (`getEnv().APP_TIMEZONE`, passed into `PlanoraWorkspace` from [src/app/page.tsx](../src/app/page.tsx)). **No second timezone library or duplicate implementation is added.**

1. **`dueDate` Storage vs. Interpretation Semantics:**
   - In [schema.ts](../src/db/schema.ts), `tasks.due_date` is stored as PostgreSQL `timestamp with time zone` (`timestamptz`, UTC) and validated via `isoDateTimeSchema` (`offset: true`). `TaskFormDialog` / `QuickAddCard` convert local `datetime-local` inputs (`YYYY-MM-DDTHH:mm`) to exact UTC instants using `fromDateTimeLocalInput(value, APP_TIMEZONE)`.
   - Therefore, `dueDate` is **always a `timestamptz` instant** (never a date-only database column).
   - **Consistent Boundary Rule:** Never compare `due_date` against UTC midnight strings (`T00:00:00.000Z`) or raw UTC calendar dates. For example, in `Asia/Kolkata` (`UTC+05:30`), `2026-12-18T02:00:00+05:30` is stored in PostgreSQL as `2026-12-17T20:30:00.000Z`. Converting `APP_TIMEZONE` local midnights (`2026-12-18 00:00 IST` = `2026-12-17T18:30:00.000Z`) to UTC `Date` bounds and grouping via `getZonedDateKey(dueDate, APP_TIMEZONE)` guarantees zero off-by-one-day shifts.
   - Similarly, `TaskFilters` date-only `<input type="date">` values (`YYYY-MM-DD`) are converted via `getZonedFilterBounds` into `APP_TIMEZONE` local day UTC bounds (`[startOfDay(dueAfterDate), endExclusiveOf(dueBeforeDate) - 1ms]`), eliminating `TD-UI-002`.

2. **Refactored Single Shared Zoned Conversion Core:**
   - Export existing `getZonedParts(date, timeZone)` and extract `zonedLocalToUtcDate(year, month, day, hour, minute, timeZone): Date` from `fromDateTimeLocalInput` so both datetime-local parsing and midnight boundary resolution share one tested `Intl.DateTimeFormat` iterative convergence path.
3. **DST-Safe Calendar Stepping (Zero `86_400_000ms` Drift):**
   - Add `addCalendarDays(year, month, day, offsetDays)` using `Date.UTC(year, month - 1, day + offsetDays)` -> `getUTCFullYear() / getUTCMonth() + 1 / getUTCDate()`.
   - Resolve `startOfDay(year, month, day)` via `zonedLocalToUtcDate(year, month, day, 0, 0, timeZone)`.
   - Resolve `endExclusive` as `startOfDay(nextYear, nextMonth, nextDay)` — automatically handling 23-hour spring-forward DST days, 25-hour fall-back DST days, and non-integer offsets like `Asia/Kolkata` (`UTC+05:30`) with exact midnight accuracy (`23:59:59.999` vs `00:00:00.000`).
4. **New Pure Helpers in `src/lib/dates.ts`:**
   - `getZonedDateKey(dateOrIso, timeZone): string` -> `'YYYY-MM-DD'` in `timeZone`.
   - `getZonedDayBounds(dateOrDateKey, timeZone)` -> `{ dateKey, start: Date, endExclusive: Date }`.
   - `getUpcomingWindowBounds(now, timeZone, days = 14)` -> `{ todayDateKey, startDateKey, endDateKey, start: Date, endExclusive: Date, dayKeys: string[] }`.
   - `getZonedFilterBounds(dueAfterDate?, dueBeforeDate?, timeZone)` -> fixes `TD-UI-002`.
   - `formatUpcomingDayLabel(dateKey, todayDateKey, timeZone)` -> `'Tomorrow — Fri, Dec 18'` for `day +1`, `'Fri, Dec 19'` otherwise.

---

## 5. Backend Architecture & API Impact

### 5.1 Database & Migration Impact

- **Zero schema changes and zero Drizzle migrations.**
- Uses existing `tasks_user_active_due_idx (user_id, deleted_at, due_date)` and `tasks_user_active_completed_idx (user_id, deleted_at, completed)` from `0001_spicy_fixer.sql`, plus `hydrateTasksWithExecutor` for batched project, tag, and `subtaskSummary` loading.

### 5.2 Validation & DTO Schemas ([src/validation/task.schema.ts](../src/validation/task.schema.ts))

- Add:
  - `UPCOMING_HORIZON_DAYS = 14`
  - `upcomingTasksQuerySchema` (strict — no `days` override permitted, enforcing the fixed 14-day `PO-1B-EDGE-07` horizon):
    ```ts
    z.object({
      includeCompleted: z
        .enum(['true', 'false'])
        .optional()
        .transform((v) => v === 'true'),
      projectId: z.union([z.literal('unassigned'), projectIdSchema]).optional(),
      tagId: tagIdSchema.optional(),
    }).strict();
    ```
    _(Any unrecognized parameter such as `?days=15` or `?days=30` fails Zod `.strict()` with `400 VALIDATION_ERROR`.)_
  - `TodayTasksResponseDto`: `{ meta: { timeZone: string; todayDateKey: string }; overdue: TaskDto[]; today: TaskDto[]; undated: TaskDto[] }`
  - `UpcomingDayGroupDto`: `{ dateKey: string; label: string; tasks: TaskDto[] }`
  - `UpcomingTasksResponseDto`: `{ meta: { timeZone: string; startDateKey: string; endDateKey: string; days: 14 }; groups: UpcomingDayGroupDto[] }`

### 5.3 Repository & Service Design

- **[src/repositories/task.repository.ts](../src/repositories/task.repository.ts):**
  - Extend `list` or add focused, minimal repository helpers reusing `activeTaskCondition(userId)` + `hydrateTasksWithExecutor`:
    - `findTodayBuckets(userId: string, startOfToday: Date, startOfTomorrow: Date)`: executes targeted SQL queries using `activeTaskCondition(userId)` (`deleted_at IS NULL`) and `due_date` bounds for `overdue` (`completed = false AND due_date < startOfToday`), `today` (`due_date >= startOfToday AND due_date < startOfTomorrow`), and `undated` (`completed = false AND due_date IS NULL`), then batch-hydrates all returned rows via a single `hydrateTasksWithExecutor` call (zero N+1 queries!).
    - `findUpcomingWindow(userId: string, start: Date, endExclusive: Date, options: { includeCompleted: boolean; projectId?: string; tagId?: string })`: queries active tasks in `[start, endExclusive)` with optional `completed = false`, `projectId`, `tagId` filters, ordered by `completed ASC, dueDate ASC, priority DESC, createdAt DESC`, hydrated via `hydrateTasksWithExecutor`.
- **[src/services/task.service.ts](../src/services/task.service.ts):**
  - `getToday(userId: string, timeZone: string, now: Date = nowUtc()): Promise<TodayTasksResponseDto>` — computes `[startOfToday, startOfTomorrow)` from server `now` and `timeZone` via `getZonedDayBounds`, fetches buckets, maps via `toTaskDto`.
  - `getUpcoming(userId: string, query: UpcomingTasksQuery, timeZone: string, now: Date = nowUtc()): Promise<UpcomingTasksResponseDto>` — computes `[start, endExclusive)` via `getUpcomingWindowBounds`, fetches tasks, groups them by `getZonedDateKey(task.dueDate, timeZone)` into ordered `UpcomingDayGroupDto[]`.

### 5.4 REST API Routes

1. **`GET /api/tasks/today`** ([src/app/api/tasks/today/route.ts](../src/app/api/tasks/today/route.ts)):
   - Uses `handleRoute()`, `getCurrentUserId()`, `getEnv().APP_TIMEZONE`, and `taskService.getToday`.
   - Returns `200 OK` `{ meta, overdue, today, undated }`.
2. **`GET /api/tasks/upcoming`** ([src/app/api/tasks/upcoming/route.ts](../src/app/api/tasks/upcoming/route.ts)):
   - Uses `handleRoute()`, `getCurrentUserId()`, `upcomingTasksQuerySchema.parse(rawParams)` (strict: fixed 14-day horizon, `includeCompleted`, `projectId`, `tagId`; rejects `?days=15..30`), `getEnv().APP_TIMEZONE`, and `taskService.getUpcoming`.
   - Returns `200 OK` `{ meta, groups }`, `400 VALIDATION_ERROR` on invalid or disallowed query params.
3. **Existing `GET /api/tasks`:** Contract remains 100% unchanged for existing callers, Phase 1/1B tests, and future Phase 3 tools.

---

## 6. Frontend Architecture & UX Plan

1. **Client Helpers ([src/components/tasks/task-client.ts](../src/components/tasks/task-client.ts)):**
   - Add `TODAY_URL = '/api/tasks/today'`, `buildUpcomingUrl(query)`, `fetchTodayTasks(url)`, `fetchUpcomingTasks(url)`.
   - `revalidateAll()` in `PlanoraWorkspace.tsx` keeps `/api/tasks` (excluding `/subtasks`) which already matches `/api/tasks/today` and `/api/tasks/upcoming`! _(Wait: double-check `!/subtasks` — `/api/tasks/today` and `/api/tasks/upcoming` start with `/api/tasks` and do NOT end with `/subtasks`, so `revalidateAll()` automatically refreshes Today & Upcoming too!)_
2. **Navigation & Mobile `360px` Layout ([PlanoraWorkspace.tsx](../src/components/tasks/PlanoraWorkspace.tsx)):**
   - Add `{ id: 'upcoming', label: 'Upcoming' }` to `NAV_ITEMS` right after `home` (optionally label `Home` icon/text clearly or keep `'Home'` with `"Today's Tasks"` heading so existing labels/accessibility remain familiar).
   - Update mobile navigation `<nav>` from `grid-cols-5` to `grid-cols-3 gap-1` (2 neat rows of 3 items, each `~106px` wide × `44px` tall) so all 6 views fit cleanly at `360px` with zero truncation, zero horizontal overflow, and `>= 44×44px` touch targets.
3. **Home / Today View ([PlanoraWorkspace.tsx](../src/components/tasks/PlanoraWorkspace.tsx)):**
   - Fetch `todayQuery = useSWR<TodayTasksResponseDto, TaskClientError>(activeView === 'home' ? TODAY_URL : null, fetchTodayTasks)` (while retaining `allTasksQuery` for `TaskStatsCard` counts and sidebar `unassignedCount` / `Completed` view).
   - Render the 3 Home sections in order inside the primary column:
     - **Overdue** card (`--overdue-border` subtle accent header, count badge, `TaskList` with `onToggleComplete`, `onEdit`, `onDelete`, `onSelectProject`, `onSelectTag`, `onTasksChanged`) — rendered when `overdue.length > 0` (and showing loading/error cleanly if `todayQuery` fails).
     - **Today's Tasks** card (`today.length` count, `View all`, `+ New Task`, `TaskList` with empty state).
     - **Undated Tasks** card (`undated.length` count, `TaskList` with `"No undated tasks"` empty state).
   - Also pass a quick-default due helper or keep `QuickAddCard` clean: creating an undated task via `QuickAddCard` appears immediately in **Undated Tasks**; creating a task due today appears immediately in **Today's Tasks**.
4. **Upcoming View (New [src/components/tasks/UpcomingView.tsx](../src/components/tasks/UpcomingView.tsx)):**
   - Card-wrapped header overlapping `-mt-6`/`-mt-8` hero zone (`--card-bg` surface card per `PROCESS.md` §4.4 Light-mode Night sky contrast rule!).
   - Controls: 14-day date range subtitle, Project filter select, Tag filter select, `"Show completed"` toggle, and `+ New Task` button.
   - Loading skeleton, error alert + `Retry`, empty state, and chronological day cards (`group.label` + count + `TaskList`).
5. **`TaskFilters` Date Fix (`TD-UI-002`):**
   - Update `filteredTasksUrl` in `PlanoraWorkspace.tsx` to use `getZonedFilterBounds(filters.dueAfterDate, filters.dueBeforeDate, timeZone)` instead of `${date}T00:00:00.000Z` / `${date}T23:59:59.999Z`.
6. **Preserved Visual Guardrails:**
   - Zero `backdrop-blur`/glassmorphism, zero green accents, zero corner botanicals, zero unrequested widgets, preserve `System`/`Light`/`Dark` themes, 4 sky periods, `prefers-reduced-motion`, and `360px`–`1440px` zero overflow.

---

## 7. Projects, Tags, Subtasks & Trash Compatibility

| Existing WP                  | Compatibility Guarantee                                                                                                                                                                                                                                                                                       |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `WP-1B-02` (Trash & Restore) | All Today & Upcoming queries enforce `isNull(tasks.deletedAt)`. Trashed tasks vanish from Today/Upcoming immediately; `POST /api/tasks/:id/restore` + `revalidateAll()` returns restored tasks to Overdue, Today, Undated, or Upcoming based on their `dueDate`.                                              |
| `WP-1B-03` (Projects & Tags) | `hydrateTasksWithExecutor` preserves `project` and `tags[]` on all Today/Upcoming DTOs; clicking a project/tag pill on any Today/Upcoming task jumps to `Tasks` filtered by that project/tag; `UpcomingView` also supports filtering by Project & Tag without changing `project.taskCount` / `tag.taskCount`. |
| `WP-1B-04` (Subtasks)        | `hydrateTasksWithExecutor` preserves `subtaskSummary`; `SubtaskChecklist` works identically inside Today & Upcoming `TaskItem` drawers and `TaskFormDialog`; completing the final subtask auto-completes the parent (`D-046`) and reopening a subtask does not reopen the parent (`PO-1B-EDGE-05`).           |

---

## 8. Performance & Security

- **Index Usage & No N+1 Queries (`NFR-PERF-001`):** `findTodayBuckets` and `findUpcomingWindow` filter on `(user_id, deleted_at, due_date)` backed by `tasks_user_active_due_idx` and hydrate projects, tags, and subtask counts in one `hydrateTasksWithExecutor` batch (`< 300ms` p95 on `1,000` tasks).
- **Server-Authoritative Clock & Isolation (`NFR-SEC-001`, `SECURITY.md` T2/T3):** `userId` comes strictly from `getCurrentUserId()`; Today & Upcoming date boundaries are computed server-side from `nowUtc()` and `getEnv().APP_TIMEZONE` so client clock tampering cannot leak or skew server queries; Zod validates all `/api/tasks/upcoming` query parameters (`400 VALIDATION_ERROR`).

---

## 9. Detailed Test Matrix

_(Note: `TD-TEST-002` remains open until measurable source-mapped V8 coverage tooling is configured; no coverage percentage is claimed.)_

| Layer                                | Suite / File                                   | Scenarios Verified                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------ | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Unit**                             | `tests/unit/dates-period.test.ts`              | `getZonedDateKey`, `getZonedDayBounds`, `getUpcomingWindowBounds` (14-day inclusive), `getZonedFilterBounds`; `23:59:59` vs `00:00:00` midnight boundaries in `Asia/Kolkata` (`UTC+05:30`), `UTC`, and `America/New_York` across 23h spring-forward and 25h fall-back DST transitions (`AC-1B-009`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| **Unit**                             | `tests/unit/task.schema.test.ts`               | `upcomingTasksQuerySchema` defaults (`includeCompleted=false`), valid `projectId`/`tagId`, and strict `400` rejection of unknown/disallowed `days` overrides (`?days=15`, `?days=30`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| **Unit**                             | `tests/unit/task.service.test.ts`              | `taskService.getToday` (`meta`, bucket pass-through) and `taskService.getUpcoming` (fixed 14-day horizon, chronological grouping by `dateKey`, non-empty days only, empty horizon).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| **Integration** (`planora_test`)     | `tests/integration/today-upcoming-api.test.ts` | 1. 2-user isolation (`user-b` tasks never appear in `user-a` Today/Upcoming).<br>2. Today classification: `< startOfToday` pending -> Overdue; `< startOfToday` completed -> excluded; `[startOfToday, startOfTomorrow)` pending & completed -> Today; `dueDate = null` pending -> Undated; `dueDate = null` completed -> excluded; midnight `23:59:59` vs `00:00:00` in `APP_TIMEZONE` (including `20:30Z` = `02:00+05:30` next day).<br>3. Upcoming 14-day boundary: day `+1` (`Tomorrow`) and day `+14` (`23:59:59`) included; today, overdue, undated, and day `+15` (`00:00:00`) excluded; `?days=30` rejected with `400 VALIDATION_ERROR`.<br>4. `includeCompleted=false` vs `true` (never expands past day `+14`), `projectId`/`tagId` filters, `PATCH` dueDate moves between Today/Upcoming/Undated, and task completion/reopen transitions.<br>5. Trash & Restore: soft-deleted tasks excluded from Today & Upcoming; restore returns them to exact bucket.<br>6. Projects, Tags, and Subtasks (`subtaskSummary` + `D-046` auto-complete) preserved.<br>7. `1,000`-task Today & Upcoming endpoint latency `< 300ms` (`TD-TEST-003`, `NFR-PERF-001`). |
| **Frontend / E2E** (Chrome DevTools) | Live audit (`http://localhost:3000`)           | Nav switching (`Home` <-> `Upcoming` <-> `Tasks`), section ordering (`Overdue` -> `Today's Tasks` -> `Undated Tasks`), empty states, task completion & subtask auto-complete refresh, dueDate edit moving task between Today and Upcoming, `System`/`Light`/`Dark` themes, all 4 periods (`?previewPeriod=*`), `360px`/`768px`/`1024px`/`1440px` zero horizontal overflow, keyboard focus, `0` console/network errors, DB cleanup.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| **Regression**                       | Existing suites                                | `tests/unit/*`, `tests/integration/health.test.ts`, `task.repository.test.ts`, `tasks-api.test.ts`, `projects-tags-api.test.ts`, `subtasks-api.test.ts`, `prettier`, `eslint`, `tsc --noEmit`, `next build`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

---

## 10. Exact Files Planned for Creation / Modification

### New Files

- `src/app/api/tasks/today/route.ts`
- `src/app/api/tasks/upcoming/route.ts`
- `src/components/tasks/UpcomingView.tsx`
- `tests/integration/today-upcoming-api.test.ts`

### Modified Files

- `src/lib/dates.ts` (DST-safe day/window bounds + filter bounds + upcoming labels)
- `src/validation/task.schema.ts` (`upcomingTasksQuerySchema`, `TodayTasksResponseDto`, `UpcomingTasksResponseDto`)
- `src/repositories/task.repository.ts` (`findTodayBuckets`, `findUpcomingWindow`)
- `src/services/task.service.ts` (`getToday`, `getUpcoming`)
- `src/components/tasks/task-client.ts` (`TODAY_URL`, `buildUpcomingUrl`, `fetchTodayTasks`, `fetchUpcomingTasks`)
- `src/components/tasks/TaskList.tsx` (optional `emptyVariant` additions for `'today'` / `'undated'` / `'upcoming'`)
- `src/components/tasks/PlanoraWorkspace.tsx` (3-section Home Today view, `Upcoming` nav + view, `grid-cols-3` mobile nav, `TaskFilters` timezone fix)
- `tests/unit/dates-period.test.ts`, `tests/unit/task.schema.test.ts`, `tests/unit/task.service.test.ts`
- `docs/API.md`, `docs/PHASES.md`, `docs/TECHNICAL_DEBT.md` (`TD-UI-001`, `TD-UI-002`, `TD-TEST-003`), `docs/REPO_MEMORY.md`

---

## 11. Risks, Mitigations & Decision Check

1. **Midnight / DST Off-by-One Drift (`RISK-1B-04`):** Mitigated by computing all bounds server-side via `getZonedParts` + `Date.UTC` calendar stepping + `zonedLocalToUtcDate` convergence (`AC-1B-009`), covered by `Asia/Kolkata` and `America/New_York` DST unit tests.
2. **Mobile `360px` Navigation Overflow (`RISK-1B-07`):** Mitigated by switching mobile nav from `grid-cols-5` to `grid-cols-3` (2 rows × 3 items, `min-h-[44px]`), verified in Chrome at `360x800`.
3. **Stale `today` / `upcoming` Cache Across Date Edits or Subtasks:** Mitigated by keeping `/api/tasks/today` and `/api/tasks/upcoming` under the `/api/tasks` SWR prefix so `revalidateAll()` updates every active view atomically without touching `/subtasks` keys.
4. **Unresolved Product Owner Decisions:** **None.** `D-047`, `PO-1B-EDGE-06`, `PO-1B-EDGE-07`, `PO-1B-05-01`, and `PO-1B-05-02` are formally approved and resolve all Today and Upcoming behavior.

---

## 12. Final Acceptance Criteria (`WP-1B-05`)

- **`AC-1B-008` (`FR-EXT-003`, `D-047`, `PO-1B-EDGE-06`, `PO-1B-05-01`):** Home renders `Overdue` (pending tasks `< startOfToday`), `Today's Tasks` (`[startOfToday, startOfTomorrow)` in `APP_TIMEZONE`, with pending tasks ordered before completed tasks due today at the bottom), and a separate `Undated Tasks` section (`dueDate = null`, pending only).
- **`AC-1B-009` (`FR-EXT-003`):** Date boundary helpers in [src/lib/dates.ts](../src/lib/dates.ts) resolve `23:59:59` vs `00:00:00` in `APP_TIMEZONE` and across 23h/25h DST transitions without ±1h drift, and `TaskFilters` date inputs use `APP_TIMEZONE` bounds (`TD-UI-002` resolved).
- **`AC-1B-010` (`FR-EXT-003`, `PO-1B-EDGE-07`, `PO-1B-05-02`):** `Upcoming` renders strictly Day `+1` through Day `+14` inclusive in `APP_TIMEZONE` with zero overlap against Today/Overdue/Undated; API rejects any `days` horizon override (`400`); completed Upcoming tasks are hidden by default and only shown within the same fixed 14-day window when `"Show completed"` is toggled on.
- **`AC-1B-022` / `AC-1B-023` / `AC-1B-024`:** `prettier`, `lint`, `typecheck`, `test`, `test:integration` (including 1,000-task `< 300ms` latency benchmark), `build`, and Chrome DevTools checks (`360px`–`1440px`, 4 sky periods, `System`/`Light`/`Dark`, 0 console/network errors) pass cleanly.

---

**Planning Readiness Verdict: `WP-1B-05 PLAN APPROVED — AWAITING EXPLICIT IMPLEMENTATION AUTHORIZATION`**
