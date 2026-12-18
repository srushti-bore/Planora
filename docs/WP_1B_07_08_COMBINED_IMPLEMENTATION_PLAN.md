# Planora — Combined WP-1B-07 + WP-1B-08 Implementation Plan

## Recurring Tasks (`FR-EXT-006`) + Calendar View (`FR-EXT-007`)

**Product:** Planora — AI-Powered To-Do & Personal Assistant  
**Phase / Work Packages:** Phase 1B — `WP-1B-07` (Recurring Tasks Engine) & `WP-1B-08` (Calendar View)  
**Document Type:** Combined Architecture, Data Model, API, UX, Security & QA Plan (**Planning Only**)  
**Status:** `WP-1B-07 + WP-1B-08 FINAL COMBINED PLAN READY FOR PRODUCT OWNER REVIEW`  
**Date:** 2026-12-17

> [!IMPORTANT]
> **STRICT AUTHORIZATION GATE:** This is a **planning-only deliverable**. Zero application source code, database schemas, Drizzle migrations, package dependencies, tests, `.env*` files, or Git commits have been created or modified. Implementation of either `WP-1B-07` or `WP-1B-08` requires explicit Product Owner implementation authorization. (`WP-1B-06` has been formally **Product Owner ACCEPTED** as of `2026-12-17`.)

---

## 1. Executive Summary

`WP-1B-07` (Recurring Tasks, `FR-EXT-006`, `D-050`) and `WP-1B-08` (Calendar View, `FR-EXT-007`, `D-051`) share core calendar-day arithmetic, occurrence lifecycle rules, edit/reschedule dialogs, and timezone boundaries in `APP_TIMEZONE`. Planning them together prevents mismatched contracts between recurring task generation and calendar date rendering while preserving two distinct, independently verifiable work packages:

- **`WP-1B-07` (Recurring Tasks):** Adds a normalized `recurrence_rules` series table and links materialized task occurrences via `tasks.recurrence_rule_id`, `tasks.occurrence_index`, and `tasks.occurrence_status` with a partial `UNIQUE` constraint to guarantee duplicate-free next-on-completion generation (`D-050`), DST-safe local wall-clock calculation, occurrence skipping, subtask cloning (`PO-1B-EDGE-04`), edit-scope prompts (`PO-1B-EDGE-03`), and Trash-scope handling (`PO-1B-EDGE-02`).
- **`WP-1B-08` (Calendar View):** Delivers an accessible Month, Week, and mobile Agenda calendar experience (`PO-1B-EDGE-06`; Kanban excluded per `D-051`, zero drag-and-drop) built on Planora's existing `APP_TIMEZONE` date bounds, design tokens, theme switcher (`D-040`), and `TaskFormDialog` / `TaskItem` components with zero additional database migrations.

---

## 2. Scope and Exclusions

### 2.1 Approved Governing Decisions

| ID              | Package           | Approved Rule / Decision                                                                                                     | Source               |
| --------------- | ----------------- | ---------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| `D-040`         | `WP-1B-08`        | Reuse verified `System` / `Light` / `Dark` manual theme override (`System` default) across 4 sky periods.                    | [SRS.md](SRS.md) §15 |
| `D-050`         | `WP-1B-07`        | **Next-on-completion** recurrence strategy (spawn next active occurrence transactionally when current occurrence completes). | [SRS.md](SRS.md) §15 |
| `D-051`         | `WP-1B-08`        | **Calendar view selected** (`FR-EXT-007`); **Kanban explicitly excluded**.                                                   | [SRS.md](SRS.md) §15 |
| `PO-1B-EDGE-01` | `WP-1B-07`        | Missed recurring occurrence advances next due date from `max(dueDate, now)`.                                                 | [SRS.md](SRS.md) §15 |
| `PO-1B-EDGE-02` | `WP-1B-07` / `02` | Moving a recurring task to Trash asks `"This occurrence"` (default) vs `"Stop series"` (refined by `PO-1B-07-08-DEC-06`).    | [SRS.md](SRS.md) §15 |
| `PO-1B-EDGE-03` | `WP-1B-07`        | Editing a recurring task asks `"This occurrence"` vs `"Future series"`.                                                      | [SRS.md](SRS.md) §15 |
| `PO-1B-EDGE-04` | `WP-1B-07` / `04` | Clone recurring task's subtasks onto the next spawned occurrence, initially unchecked.                                       | [SRS.md](SRS.md) §15 |
| `PO-1B-EDGE-05` | `WP-1B-04`        | Parent completion is allowed independently of incomplete subtasks; reopening a subtask does not reopen parent.               | [SRS.md](SRS.md) §15 |
| `PO-1B-EDGE-06` | `WP-1B-08` / `05` | Calendar supports Month, Week, and simple mobile Agenda views (no drag-and-drop); Home retains separate Overdue section.     | [SRS.md](SRS.md) §15 |
| `PO-1B-EDGE-07` | `WP-1B-03`–`06`   | Existing numeric bounds preserved (`100` bulk max, `20` tags/task, `50` subtasks/task, `14`-day Upcoming horizon).           | [SRS.md](SRS.md) §15 |

### 2.1.1 Approved Combined `WP-1B-07` + `WP-1B-08` Product Owner Decisions

| Decision ID          | Topic                                          | Approved Product Owner Behavior                                                                                                                                                                                                                                                                                                                                                                                                                                            | Status       |
| -------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| `PO-1B-07-08-DEC-01` | Calendar Future Previews                       | Calendar displays **only materialized task occurrences** (`tasks` rows); zero projected future previews and zero dashed projected entries.                                                                                                                                                                                                                                                                                                                                 | **Approved** |
| `PO-1B-07-08-DEC-02` | Bulk Operations & Recurrence                   | Bulk Complete generates next recurring occurrence transactionally; Bulk Trash requires an explicit scope choice for recurring tasks (`occurrence` vs `series`, never silently stopping a series); Bulk Undo restores according to original Trash scope atomically.                                                                                                                                                                                                         | **Approved** |
| `PO-1B-07-08-DEC-03` | Missed Recurrence Wall-Clock Time              | Preserve the series' canonical local wall-clock time (`timeOfDay` in `APP_TIMEZONE` with DST handling) while calculating the next valid recurrence date from `max(dueDate, now)`.                                                                                                                                                                                                                                                                                          | **Approved** |
| `PO-1B-07-08-DEC-04` | Restore After Stop Series                      | Restore trashed task as standalone/paused (`recurrence_rules.active` stays `false`); never silently reactivate a stopped recurrence rule.                                                                                                                                                                                                                                                                                                                                  | **Approved** |
| `PO-1B-07-08-DEC-05` | Calendar Undated Tasks & Mobile Nav Grid       | Calendar displays **scheduled tasks only** (no Unscheduled drawer); mobile navigation uses `grid-cols-4` arranged as `4 + 3` with `>= 44px` touch targets.                                                                                                                                                                                                                                                                                                                 | **Approved** |
| `PO-1B-07-08-DEC-06` | Recurring Trash, Bulk Undo & Restore Lifecycle | 1. **Occurrence Trash:** Trash only the selected occurrence; recurrence series remains active and future occurrences continue. 2. **Entire Series Trash:** Stop the recurrence series and trash the applicable tasks. 3. **Immediate Bulk Undo:** Atomically reverse the original bulk operation, including reactivating any recurrence series stopped by that operation. 4. **Later Manual Restore:** Restore the task as standalone/paused; recurrence remains inactive. | **Approved** |

### 2.2 Explicit Exclusions

- **No Kanban board (`D-051`).**
- **No Calendar drag-and-drop (`PO-1B-EDGE-06`):** Rescheduling uses `TaskFormDialog` (`Edit`) and `+ New Task`.
- **No projected future previews or dashed calendar pills (`PO-1B-07-08-DEC-01`).**
- **No Unscheduled/undated drawer in Calendar (`PO-1B-07-08-DEC-05`).**
- **No background cron/scheduler workers ([SRS.md](SRS.md) §14):** Next occurrences spawn lazily/synchronously inside `complete` / `skip` transactions.
- **No arbitrary RFC-5545 RRULE scripting or sub-daily (hourly/minutely) frequencies.**
- **No permanent bulk deletion (`D-048`, `FR-SAFE-001`) and no Phase 2–8 AI/Agent/Voice/Auth features.**

---

## 3. Existing Architecture Assessment

- **Repository State Inspected (`main` @ `520ee7f`, clean working tree):**
  - `WP-1B-01` through `WP-1B-06` are committed and pushed (`0000_icy_slipstream.sql` through `0003_loud_toxin.sql`), and `WP-1B-06` is formally **Product Owner ACCEPTED** (`2026-12-17`) in [PHASES.md](PHASES.md) and [REPO_MEMORY.md](REPO_MEMORY.md) with documented limitations retained.
- **Schema ([src/db/schema.ts](../src/db/schema.ts)):**
  - Tables: `projects`, `tags`, `tasks`, `task_tags` (cascade delete), `task_subtasks` (cascade delete).
  - Existing index `tasks_user_active_due_idx (user_id, deleted_at, due_date)` directly accelerates bounded Calendar date-range scans (`dueAfter..dueBefore`).
- **Date & Timezone Layer ([src/lib/dates.ts](../src/lib/dates.ts)):**
  - Already provides DST-safe helpers `getZonedParts`, `zonedLocalToUtcDate`, `addCalendarDays`, `getZonedDateKey`, `getZonedDayBounds`, `getUpcomingWindowBounds`, `getZonedFilterBounds`, and `formatTaskDueDateTime` / `formatTaskDueTime`.
- **Repository & Hydration ([src/repositories/task.repository.ts](../src/repositories/task.repository.ts)):**
  - `hydrateTasksWithExecutor()` currently batches `projects`, `task_tags JOIN tags`, and `task_subtasks GROUP BY` in `O(1)` queries regardless of result size.
  - `complete`, `completeMany`, `softDelete`, `softDeleteMany`, `restore`, `restoreMany`, `hardDelete`, and `subtask.repository.ts` (`D-046` parent auto-completion) all exist and must coordinate cleanly with recurrence rules.
- **UI Shell ([PlanoraWorkspace.tsx](../src/components/tasks/PlanoraWorkspace.tsx), [TaskFormDialog.tsx](../src/components/tasks/TaskFormDialog.tsx), [TaskFilters.tsx](../src/components/tasks/TaskFilters.tsx)):**
  - Mobile navigation currently uses a `grid-cols-3` 2-row grid for `6` `NAV_ITEMS` (`Home`, `Upcoming`, `Tasks`, `Completed`, `Trash`, `Settings`). Adding `Calendar` increases `NAV_ITEMS` to `7` (`grid-cols-4` arranged `4 + 3` per `PO-1B-07-08-DEC-05`).
  - Tokens in [globals.css](../src/app/globals.css) provide complete Light/Dark/4-period CSS custom properties with zero glassmorphism and zero green accents.

---

## 4. WP-1B-07 Functional Requirements (`FR-EXT-006`)

1. **Supported Frequencies & Intervals:**
   - `DAILY`: every `interval` calendar days (`1..365`, default `1`).
   - `WEEKLY`: every `interval` weeks (`1..52`) on selected `daysOfWeek` (`0..6`, Sunday=0 through Saturday=6; defaults to the weekday of the initial `dueDate` if omitted).
   - `MONTHLY`: every `interval` months (`1..24`) on `dayOfMonth` (`1..31`, defaults to the day-of-month of the initial `dueDate`), clamped to month end for shorter months (e.g., `31` -> Feb `28`/`29`, Apr `30`, then returning to `31` in May).
   - `CUSTOM_DAYS`: every `N` days (`interval` `1..365`).
2. **Due Date & Wall-Clock Time:**
   - A recurring task **requires** an initial `dueDate` (server rejects creating a recurring rule on an undated task with `400 VALIDATION_ERROR`).
   - Series stores `timeOfDay` (`HH:mm`) and `timezone` (`APP_TIMEZONE`) derived from the initial `dueDate` (or user override in `TaskFormDialog`) so future occurrences preserve wall-clock local time across DST boundaries.
3. **End Conditions (`PO-1B-EDGE-07`-style bounded V1 simplicity):**
   - `Never` (unbounded until paused/stopped).
   - `On date` (`endsAt`: inclusive UTC upper bound in `APP_TIMEZONE` end-of-day).
   - `After N occurrences` (`maxOccurrences`: integer `1..1000`).
4. **Next-on-Completion Spawning (`D-050`, `PO-1B-EDGE-01`, `PO-1B-EDGE-04`):**
   - Completing an active occurrence transitions `completed: false -> true` and **within the same transaction** computes `nextDueDate`, clones `title`, `description`, `priority`, `projectId`, `tags`, and `subtasks` (initially `completed = false` per `PO-1B-EDGE-04`), increments `generatedCount`, and inserts occurrence `occurrenceIndex + 1` with `occurrenceStatus = 'ACTIVE'`.
   - **Auto-complete via final subtask (`D-046`):** When completing the last pending subtask of a recurring parent task auto-completes that parent inside `subtask.repository.ts`, the parent's completion **must trigger the exact same atomic next-occurrence spawn** cleanly.
   - **Missed Recurrence (`PO-1B-EDGE-01`, `PO-1B-07-08-DEC-03`):** Computes from `anchor = max(dueDate, now)` in `APP_TIMEZONE` and advances to the next valid interval slot strictly after `anchor` while preserving the series' canonical local `timeOfDay` (`HH:mm`) across DST transitions (no wall-clock drift to `now`'s time of day).
5. **Skip Occurrence:**
   - `"Skip"` sets the current active occurrence `occurrenceStatus = 'SKIPPED'` (not `completed`), hides it from active pending queues (Home Overdue/Today, Upcoming, pending lists), and atomically spawns `occurrenceIndex + 1` if end bounds permit.
6. **Edit Scope (`PO-1B-EDGE-03`):**
   - Editing a recurring task prompts `"This occurrence"` vs `"Future series"` in `TaskFormDialog`:
     - **`This occurrence`:** Mutates only this `tasks` row (`title`, `description`, `dueDate`, `priority`, `projectId`, `tags`), preserving `recurrence_rules` unchanged so future spawned occurrences revert to the series template.
     - **`Future series`:** Updates `recurrence_rules` (content, schedule, end conditions) AND updates the current active occurrence row inside one transaction without rewriting already-completed/skipped historical occurrences.
7. **Trash & Stop Scope (`PO-1B-EDGE-02`, `PO-1B-07-08-DEC-06`):**
   - Single-item Trash prompt asks `"This occurrence"` (default) vs `"Stop series"`:
     - **`"This occurrence"` (Occurrence Trash):** Soft-deletes (`deleted_at = now`) only the selected occurrence; keeps `recurrence_rules.active = true`; and if that occurrence was active and uncompleted (`!completed && occurrenceStatus === 'ACTIVE'`), atomically spawns `occurrenceIndex + 1` inside the same transaction (respecting `endsAt`/`maxOccurrences`, `max(dueDate, now)`, and canonical `timeOfDay`) so future occurrences continue immediately.
     - **`"Stop series"` (Entire Series Trash):** Sets `recurrence_rules.active = false` and soft-deletes the applicable active task(s) (no new occurrence is spawned).
8. **History & Auditability:**
   - Completed and skipped past occurrences retain their `recurrenceRuleId` and monotonic `occurrenceIndex` (`1, 2, 3, ...`) so Completed view, Calendar history, and series inspection preserve full occurrence provenance.

---

## 5. WP-1B-08 Functional Requirements (`FR-EXT-007`)

1. **Three Views (`PO-1B-EDGE-06`):**
   - **Month View (Tablet/Desktop default):** Standard 7-column calendar grid (`Sun`–`Sat` in `APP_TIMEZONE`) displaying `5–6` weeks covering the month, highlighting Today (`--scene-accent`), with prev/next month controls.
   - **Week View (Tablet/Desktop toggle):** 7-day horizontal column grid (`Sun`–`Sat`) for the active week, showing fuller task cards (time in `APP_TIMEZONE`, title, completion state, overdue badge, project dot, repeat icon).
   - **Mobile Agenda View (`< md` / `360px` default):** Clean chronological day-grouped agenda covering the active Month/Week date window with zero cramped multi-column month cells at `360px` (while allowing users on mobile to toggle compact Month dot-overview -> tap day -> agenda list if desired).
2. **Navigation & Today Jump:**
   - Controls: `< Previous`, `Today`, `Next >`, and `Month | Week | Agenda` switcher (with explicit responsive visibility). Jumping `Today` re-centers to `APP_TIMEZONE` current day.
3. **Task Indicators & States:**
   - Completed tasks show muted strikethrough/check treatment; overdue pending tasks (`dueDate < now` / prior day) use approved `--overdue-bg` / `--overdue-fg` / `--overdue-border` tokens; priority uses `--priority-*-dot`; recurring tasks display a crisp subtle repeat glyph (`↻`).
4. **Dense-Day Overflow & Popover/Sheet:**
   - In Month grid cells, show up to `3` task pills per day cell plus a clickable `"+N more"` button that opens a clean day-detail drawer/modal (`ModalDialog`) listing all tasks for that day with full `TaskItem` controls (Complete, Edit, Subtasks, Skip, Trash).
5. **Filtering & Editing:**
   - Reuses Project (`All` / `Inbox` / owned project), Tag, Priority, and Status (`All` / `Pending` / `Completed`) filters inside Calendar.
   - Clicking a task opens `TaskFormDialog` (supports reschedule, completion, subtasks, recurring edits); `+ New Task` on a day prefills that day's date at `09:00` (or sensible default) in `APP_TIMEZONE`.
6. **Undated Tasks & Empty States (`PO-1B-07-08-DEC-05`):**
   - Calendar displays **scheduled tasks only** (`dueDate !== null`); no Unscheduled drawer is included. Undated tasks remain accessible in `Home -> Undated Tasks` (`D-047`) and `All Tasks`.
   - Empty month/week/filter views display a minimal card prompt offering `Clear filters` (when filtered) or `+ New Task`.

---

## 6. Combined Architecture: Recurrence + Calendar

```text
+-------------------------------------------------------------------------+
| Pure Domain Engine: src/lib/recurrence.ts + src/lib/dates.ts            |
|  - computeNextDueDate(rule, currentDue, now) [DST & wall-clock safe]    |
|  - buildCalendarGridBounds(anchorDateKey, mode, timeZone)               |
+-----------------------------------+-------------------------------------+
                                    | (shared pure TypeScript)
           +------------------------+------------------------+
           ▼                                                 ▼
+----------------------------------+     +----------------------------------+
| Backend (tx-safe PostgreSQL)     |     | Frontend (SWR + PlanoraWorkspace)|
| - taskService / recurrenceService|     | - CalendarView (Month/Week/Agenda|
| - complete / skip / bulkComplete |     |   materialized rows only)        |
|   -> atomically spawn #k+1 in tx |     | - TaskFormDialog (Recurrence UI +|
| - GET /api/tasks (bounded window)|     |   This occurrence vs Future)     |
| - bulkTrash (occ vs series scope)|     | - ConfirmDialog (Occ vs Stop)    |
+----------------------------------+     +----------------------------------+
```

### Cross-Package Synchronization Mechanics

1. **Materialized Occurrences Only (`PO-1B-07-08-DEC-01`):** Calendar Month, Week, and Agenda views render **only persisted `tasks` rows** with non-null `dueDate` in `[gridStart, gridEndExclusive)`, bucketed strictly by `getZonedDateKey(task.dueDate, timeZone)`. Zero projected future previews or dashed unmaterialized entries are generated or shown.
2. **Instant Spawn Visibility on Completion:** Completing occurrence `#k` on Calendar, Home, Upcoming, or All Tasks (via single complete, final subtask auto-complete `D-046`, or `bulk-complete`) spawns materialized occurrence `#k+1` in PostgreSQL inside the same transaction; SWR `revalidateAll()` immediately updates Calendar so `#k` shows completed and `#k+1` renders on its future cell without reload.
3. **Series Edits vs. Occurrence Edits:** Editing `"Future series"` updates `recurrence_rules` and the active occurrence `#k` together in Calendar; editing `"This occurrence"` updates only `#k`, leaving `#k+1` to spawn cleanly from `recurrence_rules` later. Moving `#k` to Trash removes it from Calendar immediately; Restore returns it.

---

## 7. Proposed Data Model (Additive Migration for `WP-1B-07`; None for `WP-1B-08`)

### 7.1 Schema Changes (`src/db/schema.ts`)

- **New Enums:**
  - `recurrenceFrequencyEnum = pgEnum('recurrence_frequency', ['DAILY', 'WEEKLY', 'MONTHLY', 'CUSTOM_DAYS'])`
  - `occurrenceStatusEnum = pgEnum('occurrence_status', ['ACTIVE', 'SKIPPED'])`
- **New Table `recurrence_rules`:**
  - `id`: `uuid('id').defaultRandom().primaryKey()`
  - `userId`: `text('user_id').notNull().default('local-user')`
  - `title`: `varchar('title', { length: 200 }).notNull()`
  - `description`: `text('description')`
  - `priority`: `taskPriorityEnum('priority').notNull().default('MEDIUM')`
  - `projectId`: `uuid('project_id').references(() => projects.id, { onDelete: 'set null' })`
  - `frequency`: `recurrenceFrequencyEnum('frequency').notNull()`
  - `interval`: `integer('interval').notNull().default(1)`
  - `daysOfWeek`: `smallint('days_of_week').array()` _(PostgreSQL `smallint[]`, `0..6` for `WEEKLY`)_
  - `dayOfMonth`: `integer('day_of_month')` _(`1..31` for `MONTHLY`)_
  - `timeOfDay`: `varchar('time_of_day', { length: 5 }).notNull()` _(`HH:mm` in `timezone`)_
  - `timezone`: `text('timezone').notNull()` _(authoritative `APP_TIMEZONE` snapshot)_
  - `anchorDate`: `timestamp('anchor_date', { withTimezone: true }).notNull()`
  - `endsAt`: `timestamp('ends_at', { withTimezone: true })`
  - `maxOccurrences`: `integer('max_occurrences')`
  - `generatedCount`: `integer('generated_count').notNull().default(1)`
  - `active`: `boolean('active').notNull().default(true)`
  - `createdAt`, `updatedAt`: `timestamp(..., { withTimezone: true }).notNull().defaultNow()`
  - **Index:** `index('recurrence_rules_user_active_idx').on(table.userId, table.active)`
- **Additive Columns & Indexes on `tasks`:**
  - `recurrenceRuleId`: `uuid('recurrence_rule_id').references(() => recurrenceRules.id, { onDelete: 'set null' })`
  - `occurrenceIndex`: `integer('occurrence_index')`
  - `occurrenceStatus`: `occurrenceStatusEnum('occurrence_status')`
  - **Partial Unique Index (Duplicate Prevention):** `uniqueIndex('tasks_recurrence_occurrence_uidx').on(table.recurrenceRuleId, table.occurrenceIndex).where(sql\`${table.recurrenceRuleId} IS NOT NULL\`)`
  - **Series Lookup Index:** `index('tasks_user_recurrence_rule_idx').on(table.userId, table.recurrenceRuleId)`

### 7.2 Batched DTO Hydration Extension

Extend `TaskDto` (`src/validation/task.schema.ts`) with:

```ts
export interface TaskRecurrenceSummaryDto {
  ruleId: string;
  occurrenceIndex: number;
  occurrenceStatus: 'ACTIVE' | 'SKIPPED';
  frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM_DAYS';
  interval: number;
  daysOfWeek: number[] | null;
  dayOfMonth: number | null;
  timeOfDay: string;
  timezone: string;
  endsAt: string | null;
  maxOccurrences: number | null;
  active: boolean;
}
```

Added cleanly into `hydrateTasksWithExecutor()` via **1 conditional batched `SELECT` from `recurrence_rules`** (`only if` at least one hydrated task has `recurrenceRuleId !== null`), preserving `O(1)` statement count and zero N+1 loops!

---

## 8. Proposed API Contracts

All handlers resolve `userId` via `getCurrentUserId()` inside `handleRoute()` and validate inputs strictly via Zod.

### 8.1 Recurrence Extensions on Existing Task Routes

- **`POST /api/tasks`:** Accepts optional `recurrence?: RecurrenceRuleInput`. Validates `dueDate` is non-null when `recurrence` is provided; atomically inserts `recurrence_rules` row + `tasks` occurrence `#1` (with `recurrenceRuleId`, `occurrenceIndex = 1`, `occurrenceStatus = 'ACTIVE'`) inside one transaction (`201 Created { task }`).
- **`PATCH /api/tasks/:id`:** Accepts optional `editScope?: 'occurrence' | 'series'` (`default 'occurrence'`) and `recurrence?: RecurrenceUpdateInput | null`:
  - `editScope = 'occurrence'`: updates only `tasks` row (`PO-1B-EDGE-03`).
  - `editScope = 'series'`: updates `recurrence_rules` and the active `tasks` row transactionally (`404` if rule missing/foreign, `400` if updating completed/skipped occurrence as future series without active rule).
- **`DELETE /api/tasks/:id?scope=occurrence|series`:** Backward-compatible default `scope = 'occurrence'` (`204 No Content`):
  - `'occurrence'`: soft-deletes only this task (`deleted_at = now`), keeps `recurrence_rules.active = true`, and if it is an active uncompleted recurring occurrence (`!completed && occurrenceStatus === 'ACTIVE'`), atomically invokes `spawnNextOccurrenceTx()` so future occurrences continue (`PO-1B-07-08-DEC-06`).
  - `'series'`: sets `recurrence_rules.active = false` and soft-deletes the applicable active tasks for that series (selected task plus any other active pending occurrences tied to the stopped rule; `PO-1B-EDGE-02`, `PO-1B-07-08-DEC-06`).
- **`POST /api/tasks/:id/restore` (Existing Route Enhanced, `PO-1B-07-08-DEC-04`, `PO-1B-07-08-DEC-06`):** Restores a soft-deleted task within 30 days as **standalone/paused** (`recurrence remains inactive`: stopped rules stay `active = false`, and if an active series already spawned a newer occurrence `generatedCount > occurrenceIndex`, clears recurrence linkage on the restored task so it restores standalone without violating `tasks_recurrence_occurrence_uidx`).

### 8.2 Dedicated Recurrence & Updated Bulk Endpoints

- **`POST /api/tasks/:id/skip`:** Marks active recurring occurrence `occurrenceStatus = 'SKIPPED'`, atomically generates `occurrenceIndex + 1` (respecting `endsAt`/`maxOccurrences` and cloning subtasks unchecked per `PO-1B-EDGE-04`) -> returns `200 OK { skippedTask: TaskDto, nextTask: TaskDto | null }`. Non-recurring or already-completed tasks return `409 CONFLICT` (`404` if missing/trashed/foreign).
- **`POST /api/tasks/:id/complete` (Existing Route Enhanced):** Returns `200 OK { task: TaskDto, nextOccurrence?: TaskDto | null }` (keeping top-level `task` key 100% backward-compatible with existing clients and tests).
- **`GET /api/recurrences`:** Lists active/stopped rules owned by `userId` (`200 OK { recurrences: RecurrenceRuleDto[] }`).
- **`PATCH /api/recurrences/:id` / `DELETE /api/recurrences/:id`:** Stop (`active = false`) or update a rule directly (`200` / `204` / `404`).
- **`POST /api/tasks/bulk-complete` (`PO-1B-07-08-DEC-02`):** Preserves existing `{ taskIds }` (`1..100` UUID) contract and atomically spawns the next occurrence for each newly completed active recurring task inside `completeMany`, returning `{ tasks: TaskDto[], updatedCount: number, nextOccurrences: TaskDto[] }`.
- **`POST /api/tasks/bulk-trash` (`PO-1B-07-08-DEC-02`, `PO-1B-07-08-DEC-06`):** Accepts `{ taskIds, recurrenceScope?: 'occurrence' | 'series' }` (strict Zod; defaults safely to `'occurrence'` so a series is never stopped silently):
  - When `recurrenceScope === 'occurrence'`: soft-deletes only the selected tasks, keeps referenced `recurrence_rules.active = true`, and atomically calls `spawnNextOccurrenceTx()` for each newly trashed active uncompleted recurring occurrence so future occurrences continue.
  - When `recurrenceScope === 'series'`: stops referenced active `recurrence_rules` (`active = false`) and soft-deletes all applicable active tasks (selected tasks plus any active pending occurrences in those stopped series) inside the same transaction.
  - Returns `{ trashedIds: string[], count: number, expiresAt: string, recurrenceScope: 'occurrence' | 'series', stoppedRuleIds: string[], spawnedOccurrenceIds: string[] }`.
- **`POST /api/tasks/bulk-restore` (`PO-1B-07-08-DEC-02`, `PO-1B-07-08-DEC-04`, `PO-1B-07-08-DEC-06`):** Accepts `{ taskIds, reactivateRuleIds?: string[], revertSpawnedTaskIds?: string[] }`:
  - **Later Manual Restore (`reactivateRuleIds` and `revertSpawnedTaskIds` omitted):** Restores rows within 30 days as **standalone/paused** (`recurrence remains inactive`: stopped rules stay `active = false`, and restored tasks whose active rule already spawned newer occurrences clear recurrence linkage to restore standalone without colliding with `tasks_recurrence_occurrence_uidx`).
  - **Immediate Bulk Undo (`UndoToast`):** Atomically reverses the original bulk operation inside one transaction: after `'series'` Trash (`reactivateRuleIds: stoppedRuleIds`), validates rule ownership and association, restores `trashedIds`, and sets `active = true` on `reactivateRuleIds`; after `'occurrence'` Trash (`revertSpawnedTaskIds: spawnedOccurrenceIds`), validates ownership and restores `trashedIds` while atomically deleting still-unmodified auto-spawned next occurrences (decrementing `generatedCount`) so the series returns to its exact pre-Trash state cleanly.

### 8.3 Calendar Query Contract (`WP-1B-08`, `PO-1B-07-08-DEC-01`)

- Reuses existing **`GET /api/tasks`** (`dueAfter`, `dueBefore`, `projectId`, `tagId`, `status`, `priority`) with `APP_TIMEZONE`-aligned UTC bounds computed via `getZonedFilterBounds(startDateKey, endDateKey, timeZone)` across a bounded `<= 42`-day grid window (`status` / `priority` / `projectId` / `tagId` already supported; `dueAfter` + `dueBefore` require non-null `dueDate`, cleanly excluding undated tasks per `PO-1B-07-08-DEC-05`). Zero redundant `/api/tasks/calendar` endpoint is added.

---

## 9. Timezone and DST Strategy

- **Single Timezone Source:** `APP_TIMEZONE` read server-side via `getEnv().APP_TIMEZONE` and passed to UI from Server Component [page.tsx](../src/app/page.tsx).
- **DST Wall-Clock Preservation (`WP-1B-07`):** Store `(year, month, day)` + `timeOfDay ('HH:mm')` and resolve target instants via `zonedLocalToUtcDate()` from [src/lib/dates.ts](../src/lib/dates.ts). A daily `09:00` rule in `America/New_York` stays `09:00` across `23`-hour Spring-forward and `25`-hour Fall-back transitions rather than drifting to `08:00` / `10:00`.
- **Short-Month Clamping:** Monthly rules configured for `dayOfMonth = 31` compute `Math.min(dayOfMonth, daysInMonth(targetYear, targetMonth))` (`Jan 31 -> Feb 28/29 -> Mar 31 -> Apr 30 -> May 31`).
- **Calendar Date Bucketing (`WP-1B-08`):** Compute local calendar grids strictly via `addCalendarDays()` and `getZonedFilterBounds(startDateKey, endDateKey, timeZone)`. Assign each task to a calendar cell strictly via `getZonedDateKey(task.dueDate, timeZone)` so `23:59:59 IST` (`18:29:59Z`) and `00:00:00 IST` (`18:30:00Z`) never shift across UTC midnight.

---

## 10. Transaction and Concurrency Strategy

1. **Idempotent Atomic Completion & Duplicate Prevention (`RISK-1B-03`):**
   - Inside `db.transaction()`:
     - Execute `UPDATE tasks SET completed = true, updated_at = $now WHERE id = $id AND user_id = $userId AND deleted_at IS NULL AND completed = false RETURNING *`.
     - If `0` rows returned: check active existence (`SELECT ...`) -> if present and already `completed = true`, return `{ task, nextOccurrence: null }` idempotently without spawning; if absent/trashed/foreign, return `404`.
     - **Only** when the `UPDATE` transitioned `completed: false -> true`: lock the parent `recurrence_rules` row (`SELECT ... FROM recurrence_rules WHERE id = $ruleId AND user_id = $userId FOR UPDATE`), verify `rule.active && currentTask.occurrenceStatus === 'ACTIVE'`, verify end bounds (`endsAt` & `maxOccurrences`), compute `nextDueDate`, insert occurrence `currentIndex + 1` (guarded by `tasks_recurrence_occurrence_uidx`), clone `task_tags` and unchecked `task_subtasks` (`PO-1B-EDGE-04`), and increment `generatedCount`.
2. **Shared Atomic Occurrence Spawner (`D-046` + `D-050` + `PO-1B-07-08-DEC-02` + `PO-1B-07-08-DEC-06`):**
   - Extract a shared repository transaction helper `spawnNextOccurrenceTx(tx, userId, triggerTask, now)` (using deterministic sorted rule-lock acquisition `ORDER BY id ASC FOR UPDATE` across multi-task batches) called inside existing DB transactions across all advancement paths:
     1. Single `taskRepository.complete`
     2. `taskRepository.completeMany` (`POST /api/tasks/bulk-complete`) for every task transitioned `completed: false -> true`
     3. `taskRepository.skipOccurrence` (`POST /api/tasks/:id/skip`)
     4. Single `taskRepository.softDelete` (`scope = 'occurrence'`) and `taskRepository.softDeleteMany` (`recurrenceScope = 'occurrence'`) for active uncompleted recurring occurrences so future occurrences continue (`PO-1B-07-08-DEC-06`)
     5. `subtaskRepository` whenever completing a final subtask auto-completes a recurring parent task (`completed: false -> true`).
   - Also check `rule.generatedCount === triggerTask.occurrenceIndex` inside `spawnNextOccurrenceTx()` so a detached or later manually restored historical task never re-spawns or triggers `23505`.
3. **Bulk Trash & Atomic Undo Scope Locking:**
   - Inside `softDeleteMany`, lock selected `tasks` (`ORDER BY id ASC FOR UPDATE`) first. When `recurrenceScope === 'occurrence'`, soft-delete only the selected tasks and invoke `spawnNextOccurrenceTx()` (sorted `ruleId ASC FOR UPDATE`) for active uncompleted recurring rows. When `recurrenceScope === 'series'`, lock & deactivate referenced owned active `recurrence_rules` (`ORDER BY id ASC FOR UPDATE`) and soft-delete all applicable active tasks (selected rows + active pending occurrences in those stopped series).
   - Inside `restoreMany`, lock tasks (`ORDER BY id ASC FOR UPDATE`), verify 30-day cutoff, and restore `tasks`:
     - When called for **Immediate Bulk Undo** with `reactivateRuleIds` (`'series'` Trash), verify ownership and association to restored tasks and set `active = true` atomically; with `revertSpawnedTaskIds` (`'occurrence'` Trash), verify ownership and delete unmodified auto-spawned next occurrences while decrementing `generatedCount` (or fall back safely to standalone restore if the user already modified/completed the spawned occurrence).
     - When called for **Later Manual Restore** (without undo tokens), restore as **standalone/paused** with recurrence remaining inactive (`PO-1B-07-08-DEC-04`, `PO-1B-07-08-DEC-06`).
4. **Concurrent Double-Complete Verification:**
   - Under `Promise.all([complete, complete])`, Postgres guarantees only ONE `UPDATE ... WHERE completed = false` wins; the loser sees `completed = true` and returns idempotently with **zero duplicate spawns**, reinforced by `UNIQUE (recurrence_rule_id, occurrence_index)`.

---

## 11. Trash and Restore Integration (`WP-1B-02` + `WP-1B-07` + `WP-1B-08`)

- **1. Occurrence Trash (`"This occurrence"` — `PO-1B-EDGE-02`, `PO-1B-07-08-DEC-06`):**
  - Sets `tasks.deleted_at = now` on **only the selected occurrence** (hidden from Today, Upcoming, and Calendar).
  - Keeps `recurrence_rules.active = true` and, if the trashed occurrence was active and uncompleted (`!completed && occurrenceStatus === 'ACTIVE'`), atomically spawns `occurrenceIndex + 1` via `spawnNextOccurrenceTx()` so **future occurrences continue immediately**.
- **2. Entire Series Trash (`"Stop series"` — `PO-1B-EDGE-02`, `PO-1B-07-08-DEC-06`):**
  - Sets `recurrence_rules.active = false` and soft-deletes the applicable active task(s) (the selected occurrence plus any active pending occurrences belonging to that stopped rule; historical completed/skipped occurrences remain in history unless explicitly selected in Bulk Trash). No future occurrence is spawned.
- **3. Immediate Bulk Undo (`UndoToast` -> `POST /api/tasks/bulk-restore`, `PO-1B-07-08-DEC-02`, `PO-1B-07-08-DEC-06`):**
  - Atomically reverses the original bulk operation inside a single transaction:
    - After `'series'` Bulk Trash: restores `trashedIds` AND reactivates `stoppedRuleIds` (`recurrence_rules.active = true`).
    - After `'occurrence'` Bulk Trash: restores `trashedIds` AND deletes still-unmodified auto-spawned next occurrences `spawnedOccurrenceIds` (rolling back `generatedCount`) so neither duplicate occurrences nor stopped rules remain.
- **4. Later Manual Restore (`TrashView` -> `POST /api/tasks/:id/restore` / non-undo `bulk-restore`, `PO-1B-07-08-DEC-04`, `PO-1B-07-08-DEC-06`):**
  - Restores soft-deleted task(s) within `30` days (`deleted_at = null`) as **standalone/paused** with **recurrence remaining inactive** (Projects, Tags, Subtasks, and task metadata intact):
    - If its `recurrence_rules` row was stopped (`active = false`), `active` **remains `false`** — never silently reactivated.
    - If Occurrence Trash already advanced the active rule to `#k+1` (`rule.generatedCount > task.occurrenceIndex`), the restored `#k` detaches its series linkage (`recurrenceRuleId = null`, `occurrenceIndex = null`, `occurrenceStatus = null`) so it restores cleanly as a standalone task without breaking active `#k+1` or triggering `tasks_recurrence_occurrence_uidx`.
- **30-Day Purge & Permanent Delete (`DELETE /api/trash/:id`):**
  - When a trashed task gets permanently deleted or lazily purged (`purgeExpiredTrashWithExecutor`), check if an active rule somehow has zero remaining active tasks (`active = true` with no active occurrence) and safely deactivate (`active = false`) that orphaned rule so no dead rule hangs active.
- **Calendar Visibility:** All Calendar queries apply `activeTaskCondition(userId)` (`deleted_at IS NULL`); trashed occurrences never appear in Month, Week, or Agenda views, and Undo/Restore immediately surfaces the restored task on its scheduled date cell.

---

## 12. Bulk Operations Integration (`WP-1B-06` + `WP-1B-07` + `WP-1B-08`, `PO-1B-07-08-DEC-02`)

- **Preserved `WP-1B-06` Guarantees:** `1..100` UUID limit (`PO-1B-EDGE-07`), atomic all-or-nothing `404` rollback on invalid/foreign IDs, lexicographical lock ordering, permanent bulk deletion prohibited (`D-048`, `FR-SAFE-001`), and zero silent series stopping.
- **Bulk Complete (`POST /api/tasks/bulk-complete`):**
  - Completing a mixed batch of non-recurring and recurring pending tasks inside `completeMany` spawns the next active occurrence (`D-050`, `PO-1B-EDGE-01`, `PO-1B-EDGE-03`, `PO-1B-EDGE-04`) for each newly transitioned recurring task within the same transaction, leaving already-completed tasks idempotent (`updatedCount = 0`, zero duplicate spawns).
- **Bulk Move-to-Trash (`POST /api/tasks/bulk-trash`):**
  - When selected tasks contain **no** recurring tasks, existing `ConfirmDialog` behavior is unchanged (`recurrenceScope` omitted / `'occurrence'`).
  - When selected tasks contain **>= 1 active recurring task**, `ConfirmDialog` **explicitly requires choosing the recurring Trash scope** (`"Current occurrence only (series stays active; next occurrence continues)"` vs `"Stop entire recurring series (stops recurrence and trashes applicable tasks)"`), sending `recurrenceScope: 'occurrence' | 'series'`. Non-recurring tasks in the same batch are soft-deleted normally.
- **Atomic Bulk Undo (`UndoToast` -> `POST /api/tasks/bulk-restore`, `PO-1B-07-08-DEC-06`):**
  - `UndoState` retains `{ kind: 'bulk', taskIds: result.trashedIds, count: result.count, recurrenceScope: result.recurrenceScope, stoppedRuleIds: result.stoppedRuleIds, spawnedOccurrenceIds: result.spawnedOccurrenceIds }` for the 10s toast window.
  - Clicking **Undo** atomically reverses the original bulk Trash operation: `'occurrence'` Undo calls `bulkRestore(taskIds, { revertSpawnedTaskIds: spawnedOccurrenceIds })` (restoring `taskIds` and removing unmodified auto-spawned next occurrences); `'series'` Undo calls `bulkRestore(taskIds, { reactivateRuleIds: stoppedRuleIds })` (restoring `taskIds` and reactivating `stoppedRuleIds`). Later manual Restore from `TrashView` always restores tasks as standalone/paused with recurrence inactive per `PO-1B-07-08-DEC-04` and `PO-1B-07-08-DEC-06`.
- **Calendar Selection Compatibility:** Adding selection support to `CalendarView` later remains optional/clean since Calendar reuses `TaskItem` in Agenda & day-detail modal; core Bulk Selection stays active on Home, Upcoming, Tasks, and Completed views.

---

## 13. Calendar UI and UX Specification (`WP-1B-08`)

1. **Navigation Integration ([PlanoraWorkspace.tsx](../src/components/tasks/PlanoraWorkspace.tsx)):**
   - Add `{ id: 'calendar', label: 'Calendar' }` to `NAV_ITEMS` with a crisp SVG calendar-grid icon.
   - Mobile (`< md`, `360px+`): Update `grid-cols-3` to **`grid-cols-4`** arranged cleanly as **`4 + 3`** across two rows with `min-h-[44px]` touch targets, `truncate` labels, and zero horizontal overflow (`PO-1B-07-08-DEC-05`).
2. **Header Card (`CalendarView.tsx`):**
   - Wrapped in `--card-bg` surface card (`-mt-6`/`-mt-8` safe Night-sky contrast).
   - Title (`Calendar`), date range label (`December 2026` / `Dec 14 – Dec 20, 2026`), `<` `Today` `>`, view switcher (`Month` / `Week` on `md+`; `Agenda` / optional `Month` on `< md`), and `+ New Task` CTA.
3. **Filter Bar:**
   - Compact responsive filter bar matching `UpcomingView.tsx` (`Project`, `Tag`, `Status`, `Priority`, `Clear filters`, `min-h-[44px]` mobile controls).
4. **Month, Week & Mobile Agenda Surfaces:**
   - **Month:** 7-column grid (`grid-cols-7`), day header, Today ring highlight (`--scene-accent`), `<= 3` compact interactive task buttons per cell + `"+N more"` overflow trigger opening a clean day-tasks `ModalDialog`. Overdue pending tasks clearly badged with `--overdue-*`.
   - **Week:** 7 equal columns (`min-w-0`), full card entries sorted by `completed ASC, due_date ASC, priority DESC`, inline complete toggle + click to open `TaskFormDialog`.
   - **Mobile Agenda (`360px`):** Single-column day cards listing scheduled dates chronologically, `TaskItem` reused directly so Subtasks, Tags, Projects, Edit, Skip, and Trash work identically without squeezed grid columns.
5. **Accessibility & Keyboard Support:**
   - `aria-current="date"` on Today cell/header, keyboard-focusable grid cells / day triggers / buttons (`:focus-visible` with `--focus-ring`), arrow or Tab navigation across day controls, `aria-live="polite"` month/week navigation announcements, `prefers-reduced-motion` zero transitions when enabled.
6. **Empty States:** Clear minimal empty states when a month/week/filter returns zero scheduled tasks, offering `Clear filters` or `+ New Task`.

---

## 14. Design-Token Compliance

- **Strict Reuse of [globals.css](../src/app/globals.css):**
  - Surfaces: `--page-bg`, `--card-bg`, `--card-alt-bg`, `--border-color`, `--shadow-card`, `--shadow-floating`.
  - Semantics: `--scene-accent`, `--overdue-bg`/`--overdue-fg`/`--overdue-border`, `--priority-{high,medium,low}-{bg,fg}`, `--org-*`, `--danger-fg`/`--danger-hover-bg`, `--focus-ring`.
- **Preserved Guardrails:** Zero `backdrop-blur`/glassmorphism, zero generic AI gradients, zero green accents, zero corner botanicals, `System` default theme preserved, Light/Dark modes and all 4 atmospheric sky hero scenes (`Morning`, `Afternoon`, `Evening`, `Night`) unchanged, zero new animation libraries.

---

## 15. Performance Requirements (`NFR-PERF-001`)

- **Formal Acceptance Thresholds (`planora_test`):**
  - Calendar range query (`GET /api/tasks` across a bounded `<= 42`-day Month window) on `1,000` seeded active/trashed/recurring tasks with projects, tags, and subtasks: **`< 300ms`**.
  - Single recurring completion + atomic next-occurrence spawn (with `50` cloned subtasks and `20` cloned tags) and `100`-task `bulk-complete` with recurring spawns: **`< 300ms`**.
- **Query Budget:** Uses `tasks_user_active_due_idx` for bounded `gte(dueDate, start)` + `lt(dueDate, endExclusive)` + batched `hydrateTasksWithExecutor()` (`O(1)` statements regardless of task count).
- **Benchmark Methodology:** Timed via `performance.now()` wrapping direct Next.js route-handler calls in `planora_test` integration suites (documenting seed state, run count, and handler vs HTTP socket distinction cleanly without fabricating numbers). To prevent the parallel 7-worker DB contention observed on `WP-1B-03` (`projects-tags-api.test.ts`), the `WP-1B-08` `1,000`-task Calendar benchmark must be verified via an isolated run (`1` warm-up + `>= 5` measured repetitions reporting Min/Median/Max `< 300ms`) and verified cleanly under `--no-file-parallelism` (`TD-TEST-003`).

---

## 16. Unit and Integration Test Matrix

> Note (`PO-1B-COV-01`, `AC-1B-024`): At least `80%` measurable automated test coverage (`NFR-MAINT-002` line coverage metric) is **mandatory** for Phase 1B completion. `TD-TEST-002` remains open until a coverage provider (e.g., `@vitest/coverage-v8`) is approved/configured and `>= 80%` is verified; never fabricate coverage percentages or equate test counts with `%` coverage.

### 16.1 Unit Tests (`tests/unit/recurrence.test.ts`, `task.schema.test.ts`, `task.service.test.ts`, `dates-period.test.ts`)

- Recurrence schedule calculations: `DAILY`, `WEEKLY` (multi-weekday wraparound, Sunday `0`..Saturday `6`), `MONTHLY` (Jan 31 -> Feb 28/29 leap & non-leap -> Mar 31; Apr 30), `CUSTOM_DAYS`.
- Timezone & DST wall-clock preservation: `America/New_York` 23h Spring-forward & 25h Fall-back keeping `09:00` local; `Asia/Kolkata` midnight `23:59` vs `00:00`.
- Missed occurrence anchor `max(dueDate, now)` preserving canonical `timeOfDay` (`PO-1B-07-08-DEC-03`); `endsAt` & `maxOccurrences` stopping cleanly.
- Calendar Month (5–6 week boundaries), Week, and Agenda window key generators across year/month/DST boundaries (materialized-only, scheduled tasks only).
- Zod validation: interval caps, invalid weekday arrays, undated recurring task rejection (`400`), bounded `<= 42`-day Calendar range validation.

### 16.2 Integration Tests (`tests/integration/recurrence-api.test.ts`, `tests/integration/calendar-api.test.ts` on `planora_test`)

- Create recurring task (`POST /api/tasks`) -> complete (`POST .../complete`) -> verifies occurrence `#2` spawned atomically, tags preserved, subtasks cloned unchecked (`PO-1B-EDGE-04`), `generatedCount` incremented.
- `Promise.all([complete, complete])` concurrent double-complete creates **at most 1** next occurrence (`UNIQUE (recurrence_rule_id, occurrence_index)`).
- Auto-completing a recurring parent by checking off its final subtask (`D-046`) spawns next occurrence cleanly.
- `POST /api/tasks/:id/skip` sets `occurrenceStatus = 'SKIPPED'` and spawns next occurrence without marking skipped completed.
- Edit scope `'occurrence'` vs `'series'` (`PO-1B-EDGE-03`); Trash scope `'occurrence'` (trashes only selected occurrence, keeps rule active, spawns next occurrence) vs `'series'` (stops series and trashes applicable tasks) (`PO-1B-EDGE-02`, `PO-1B-07-08-DEC-06`); later manual single Restore restores standalone/paused with recurrence inactive (`PO-1B-07-08-DEC-04`, `PO-1B-07-08-DEC-06`).
- Bulk operations on recurring tasks (`PO-1B-07-08-DEC-02`, `PO-1B-07-08-DEC-06`): `bulk-complete` spawns next occurrences atomically; `bulk-trash` honors `recurrenceScope` (`'occurrence'` spawns next occurrence cleanly vs `'series'` stops series and trashes applicable tasks); Immediate Bulk Undo (`bulk-restore`) atomically reverses either operation (including reactivating `stoppedRuleIds` or reverting unmodified `spawnedOccurrenceIds`); later manual `TrashView` restore keeps recurrence standalone/inactive.
- 2-user IDOR isolation across `/api/recurrences*`, `/skip`, `/bulk-*`, and Calendar `GET /api/tasks` range queries (`404`, `0` cross-user leakage).
- Calendar range queries exclude trashed, undated (`PO-1B-07-08-DEC-05`), and unmaterialized future projections (`PO-1B-07-08-DEC-01`), filter accurately by `projectId`, `tagId`, `priority`, `status`, and finish `< 300ms` across `1,000` seeded tasks.

### 16.3 Frontend & Cross-Package Chrome DevTools Audit

- Create recurring task in `TaskFormDialog` -> complete on Calendar/Today -> verify next occurrence appears on target calendar day cell immediately.
- Edit `"This occurrence"` vs `"Future series"`; Trash `"This occurrence"` (spawning next future occurrence immediately) vs `"Stop series"`; Immediate Bulk Undo vs later manual Trash Restore (`standalone/paused`).
- Month, Week, Mobile Agenda, `Prev`/`Today`/`Next`, dense `"+N more"` day modal, Project/Tag/Status/Priority filtering, confirmation that undated tasks and future projected ghosts are absent (`PO-1B-07-08-DEC-01`, `PO-1B-07-08-DEC-05`), and Bulk Complete / Bulk Trash (`occurrence` vs `series`) + atomic Bulk Undo (`PO-1B-07-08-DEC-02`).
- Viewports `360x800` (`grid-cols-4` 4+3 nav with `>= 44px` touch targets), `768x800`, `1024x800`, `1440x900`, `System`/`Light`/`Dark` themes, all 4 `?previewPeriod=` sky scenes, `prefers-reduced-motion: reduce`, keyboard Tab focus, `0` console/hydration errors, `0` failed requests, full cleanup.

---

## 17. Cross-Package Acceptance Criteria

- Completing a recurring task from `Home`, `Upcoming`, `All Tasks`, or `Calendar` spawns the next occurrence once and refreshes all views consistently.
- Completing a recurring task via final subtask (`D-046`) spawns next occurrence without duplicating.
- Series edits update `recurrence_rules` and the active occurrence while keeping completed historical occurrences intact; Calendar reflects changes immediately.
- Occurrence edits adjust one calendar cell without shifting subsequent series schedule/title.
- Moving an occurrence (`'occurrence'`) to Trash hides that occurrence and advances future occurrences cleanly; `"Stop series"` stops the rule and hides applicable tasks; Immediate Bulk Undo reverses the bulk operation atomically, while later manual Restore restores tasks standalone/paused without reactivating recurrence (`PO-1B-07-08-DEC-06`).
- Bulk Operations on recurring occurrences respect the approved `PO-1B-07-08-DEC-02` rule without breaking `WP-1B-06` atomicity.

---

## 18. Migration Strategy (`WP-1B-07` Only; Zero Migration for `WP-1B-08`)

1. **`WP-1B-07` Additive Migration (`drizzle/0004_*.sql`):**
   - Purely additive enums (`recurrence_frequency`, `occurrence_status`), new table (`recurrence_rules`), nullable columns (`tasks.recurrence_rule_id`, `tasks.occurrence_index`, `tasks.occurrence_status`), and partial unique/lookup indexes. Zero data loss on existing `tasks`.
   - **Sequence:** Generate via `npm.cmd run db:generate` -> inspect SQL -> apply first to `planora_test` (`$env:DRIZZLE_TARGET='test'; npm.cmd run db:migrate`) -> run full test suite -> apply to `planora_dev`.
2. **Rollback Plan:**
   - _Code rollback (non-destructive):_ Revert app commit; nullable columns and `recurrence_rules` sit inert without breaking existing task queries.
   - _Schema rollback (requires explicit PO approval + `pg_dump`):_ Drop new indexes/columns on `tasks` and drop `recurrence_rules` + enums.
3. **`WP-1B-08` Migration:** **None** (`0` schema changes).

---

## 19. Risks and Dependencies

| Risk ID      | Risk Description                                                                    | Mitigation                                                                                                 |
| ------------ | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `RISK-07-01` | Concurrent `complete` / `skip` / subtask auto-complete spawns duplicate occurrences | `UPDATE ... WHERE completed = false` + `FOR UPDATE` rule lock + partial `UNIQUE` DB index.                 |
| `RISK-07-02` | DST spring-forward/fall-back or month-end (`31st`) shifts occurrence time/date      | Pure `addCalendarDays` + `zonedLocalToUtcDate` + short-month clamping tested across DST dates.             |
| `RISK-07-03` | Subtask auto-completion (`D-046`) bypasses `D-050` recurring spawn                  | Extract shared `spawnNextOccurrenceTx()` helper called by both `taskRepository` and `subtaskRepository`.   |
| `RISK-08-01` | Adding `Calendar` makes 7 mobile nav items overflow/unbalance `360px` grid          | Use `grid-cols-4` arranged `4 + 3` (`PO-1B-07-08-DEC-05`) with `>= 44px` touch targets & audit at `360px`. |
| `RISK-08-02` | Dense month day with 10+ tasks clips or blows out grid cell height                  | Cap inline pills per Month cell (`3`) + `"+N more"` day drawer/modal (`ModalDialog`).                      |
| `RISK-07-04` | Multi-batch `bulkComplete` or `bulkTrash` concurrency lock inversion across rules   | Sort both `taskIds` and `ruleIds` (`ORDER BY id ASC`) before `FOR UPDATE` inside `db.transaction()`.       |

---

## 20. Decision Audit (`0` Unresolved Decisions Remaining)

All critical cross-package product behaviors have been audited against `SRS.md`, `WP_1B_02`–`WP_1B_06`, and existing code contracts:

- `PO-1B-07-08-DEC-01` (**Approved**): Materialized occurrences only on Calendar; no projected previews or dashed entries.
- `PO-1B-07-08-DEC-02` (**Approved**): `bulkComplete` spawns next occurrences transactionally; `bulkTrash` requires explicit recurring scope (`occurrence` vs `series`, never silent stop); `bulkRestore` Undo restores atomically per original scope.
- `PO-1B-07-08-DEC-03` (**Approved**): Preserve series' canonical local wall-clock `timeOfDay` (`APP_TIMEZONE` + DST) using `max(dueDate, now)` anchor.
- `PO-1B-07-08-DEC-04` (**Approved**): Restore after `"Stop series"` restores task as standalone/paused (`active = false`), never silently reactivating the rule.
- `PO-1B-07-08-DEC-05` (**Approved**): Calendar displays scheduled tasks only (no Unscheduled drawer); mobile nav uses `grid-cols-4` (`4 + 3`, `>= 44px` targets).
- `PO-1B-07-08-DEC-06` (**Approved**): Occurrence Trash trashes only the selected occurrence while keeping the recurrence series active and continuing future occurrences; Entire Series Trash stops the series and trashes applicable tasks; Immediate Bulk Undo atomically reverses the bulk operation (reactivating any series stopped by it); Later Manual Restore restores tasks as standalone/paused with recurrence remaining inactive.

**Audit Verdict:** Zero `PENDING_PRODUCT_OWNER_DECISION` items remain. Implementation stays strictly paused awaiting explicit Product Owner implementation authorization.

---

## 21. Coordinated Implementation Sequence

### Phase A — `WP-1B-07` Backend & Recurrence Engine

1. **A1 (Schema & Migration):** Add `recurrence_frequency`, `occurrence_status`, `recurrence_rules`, and `tasks` columns/indexes -> generate & test `0004_*` migration on `planora_test` first, then `planora_dev`.
2. **A2 (Pure Recurrence Engine):** Implement `src/lib/recurrence.ts` (next-date calculator, DST preservation, month-end clamping, summary formatter) + `recurrence.test.ts` unit suite.
3. **A3 (Repositories & Services):** Create `recurrence.schema.ts`, `recurrence.repository.ts`, `recurrence.service.ts`; add `spawnNextOccurrenceTx()` shared across `taskRepository.complete`, `taskRepository.completeMany` (`PO-1B-07-08-DEC-02`), `taskRepository.skipOccurrence`, `taskRepository.softDelete`/`softDeleteMany` (`'occurrence'` scope per `PO-1B-07-08-DEC-06`), and `subtaskRepository`; update `softDelete` / `softDeleteMany` / `restore` / `restoreMany` for `recurrenceScope`, `reactivateRuleIds`, `revertSpawnedTaskIds`, and standalone/paused manual restore; extend `hydrateTasksWithExecutor()`.
4. **A4 (REST API & Integration Tests):** Wire recurrence extensions on `/api/tasks*`, `/api/tasks/bulk-*`, add `/api/tasks/:id/skip` & `/api/recurrences*`, and verify `tests/integration/recurrence-api.test.ts` (`Promise.all` concurrency, 2-user isolation, subtask cloning, Bulk + Trash/Undo/Restore `PO-1B-07-08-DEC-02`/`04`/`06`).

### Phase B — `WP-1B-07` Frontend & Recurrence UX

5. **B1 (`TaskFormDialog`, `TaskItem`, `Bulk` & Scoped Dialogs):** Add simple Recurrence builder (`None`, `Daily`, `Weekly`, `Monthly`, `Custom N days`, `Ends`), `"This occurrence"` vs `"Future series"` edit prompt, `"This occurrence"` vs `"Stop series"` prompt on both single and Bulk Move-to-Trash `ConfirmDialog`, subtle repeat badge + `"Skip"` action on `TaskItem`, scope-aware Bulk `UndoToast`, and SWR `revalidateAll()`.

### Phase C — `WP-1B-08` Calendar View

6. **C1 (Calendar Date-Grid Helpers):** Add Calendar Month/Week/Agenda grid date helpers in `src/lib/dates.ts` (reusing `GET /api/tasks` + `getZonedFilterBounds`, zero extra API route).
7. **C2 (`CalendarView.tsx` & Nav Integration):** Build materialized-only scheduled Month, Week, and Mobile Agenda views (`PO-1B-07-08-DEC-01`, `PO-1B-07-08-DEC-05`), `< Today >` navigation, Project/Tag/Status/Priority filters, `"+N more"` day modal, and `NAV_ITEMS` `grid-cols-4` (`4 + 3`, `>= 44px` targets) mobile layout.
8. **C3 (Cross-Package Verification & Docs):** Run `tests/integration/calendar-api.test.ts` (including 1,000-task `< 300ms` benchmark closing `TD-TEST-003`), Prettier, ESLint, `tsc`, unit/integration suites, `next build`, full isolated Chrome DevTools audit (`360px`–`1440px`, 4 sky periods, `System`/`Light`/`Dark`, `prefers-reduced-motion`), and update `API.md`, `ARCHITECTURE.md`, `PHASES.md`, `TECHNICAL_DEBT.md`, `REPO_MEMORY.md`.

---

## 22. Independent Acceptance Criteria

### `WP-1B-07` Independent Acceptance Criteria (`AC-1B-017`–`AC-1B-020`)

- **`AC-1B-017`:** Recurring creation/completion supports Daily, Weekly, Monthly, and Custom N-day schedules, advances missed tasks from `max(dueDate, now)` preserving canonical wall-clock `timeOfDay` (`PO-1B-EDGE-01`, `PO-1B-07-08-DEC-03`), clones subtasks unchecked (`PO-1B-EDGE-04`), and works cleanly via single `complete`, `bulk-complete` (`PO-1B-07-08-DEC-02`), and final-subtask auto-completion (`D-046`).
- **`AC-1B-018`:** Sequential or concurrent (`Promise.all`) completions produce **at most 1** next occurrence via atomic transition + `UNIQUE (recurrence_rule_id, occurrence_index)`.
- **`AC-1B-019`:** Monthly `31st` clamping, leap years, DST wall-clock `HH:mm` preservation, and `endsAt`/`maxOccurrences` termination pass unit and integration suites.
- **`AC-1B-020`:** `/skip`, edit scope (`PO-1B-EDGE-03`), single & bulk Trash scopes (`PO-1B-EDGE-02`, `PO-1B-07-08-DEC-02`, `PO-1B-07-08-DEC-06`: occurrence Trash keeps series active & continues future occurrences; series Trash stops series & trashes applicable tasks), atomic Immediate Bulk Undo reversing original operation including stopped rules, later manual Restore restoring tasks standalone/paused (`PO-1B-07-08-DEC-04`, `PO-1B-07-08-DEC-06`), 2-user isolation (`404`), and `< 300ms` spawn latency pass cleanly.

### `WP-1B-08` Independent Acceptance Criteria (`AC-1B-021`–`AC-1B-024`)

- **`AC-1B-021`:** Calendar renders materialized-only, scheduled-only Month, Week, and Mobile Agenda (`360px`) views (`PO-1B-07-08-DEC-01`, `PO-1B-07-08-DEC-05`) in `APP_TIMEZONE` with zero drag-and-drop (`PO-1B-EDGE-06`), no Kanban (`D-051`), working filters, `"+N more"` day drawer, and strict `user_id` isolation.
- **`AC-1B-022`:** `< 300ms` 1,000-task Calendar query benchmark passes on `planora_test` (`NFR-PERF-001`, completing `TD-TEST-003`).
- **`AC-1B-023`:** Full Dark/Light/System contrast across all 4 sky periods (`D-040`), zero `backdrop-blur`, zero green accents, `grid-cols-4` (`4 + 3`) mobile nav with `>= 44×44px` touch targets, `0` horizontal overflow at `360px`–`1440px`, keyboard Tab/focus, and `prefers-reduced-motion` compliance.
- **`AC-1B-024`:** All static checks (`prettier`, `eslint`, `tsc --noEmit`), full regression unit/integration suites, measurable automated test coverage `>= 80%` (line coverage per `NFR-MAINT-002` & `PO-1B-COV-01`; `TD-TEST-002` closed upon verification), and `next build` pass cleanly.
