# Planora Phase 1B — Complete Implementation Plan (FR-EXT-001 to FR-EXT-007)

**Product:** Planora — AI-Powered To-Do & Personal Assistant  
**Phase:** Phase 1B — Optional Extensions (`SRS.md` §4.9)  
**Document Type:** Architecture, Gap Analysis, Work-Package Breakdown, QA & Security Plan (Planning Only)  
**Status:** Ready — Core Decisions Approved (`D-040`, `D-045`–`D-051`) & Provisional V1 Defaults Recorded (`PO-1B-EDGE-01`–`08`) — Awaiting Explicit Implementation Authorization  
**Date:** 2026-12-16  
**Branch / Git State Inspected:** `main` (`origin/main`, clean working tree at commit `0cd6f74`)

> [!IMPORTANT]
> **STRICT AUTHORIZATION GATE:** This document is a **planning-only deliverable**. No application source code, database schemas, Drizzle migrations, package dependencies, tests, environment files, or Git state have been modified. All core product decisions (`D-040`, `D-045`–`D-051`) are `Confirmed` in `SRS.md` §15, and all remaining V1 operational semantics (`PO-1B-EDGE-01`–`08`) are recorded as provisional V1 implementation defaults. Implementation of `WP-1B-01` begins **only** after the Product Owner issues explicit implementation authorization.

---

## 1. Authoritative Inputs & Repository Baseline

### 1.1 Files Inspected

- **Governance & Process:** [AGENTS.md](../AGENTS.md), [docs/SRS.md](SRS.md) (v1.2), [docs/PHASES.md](PHASES.md), [docs/ARCHITECTURE.md](ARCHITECTURE.md), [docs/SECURITY.md](SECURITY.md), [docs/PROCESS.md](PROCESS.md), [docs/DOCUMENTATION_BASELINE.md](DOCUMENTATION_BASELINE.md), [docs/TECHNICAL_DEBT.md](TECHNICAL_DEBT.md), [docs/REPO_MEMORY.md](REPO_MEMORY.md), [README.md](../README.md).
  - _Note on `docs/DECISIONS.md`:_ No `docs/DECISIONS.md` file exists in the repository; the authoritative decision register is [SRS.md §15](SRS.md#L958-L1008) (`D-001`–`D-044`), supplemented by [ARCHITECTURE.md §12](ARCHITECTURE.md#L290-L300) and [REPO_MEMORY.md §2](REPO_MEMORY.md#L52-L58).
- **Phase 1 Plans, Prompts & Design Reference:** [docs/PHASE1_FINAL_IMPLEMENTATION_PLAN.md](PHASE1_FINAL_IMPLEMENTATION_PLAN.md), [docs/API.md](API.md), [prompt/phase1-uiux-design-integration-prompt.md](../prompt/phase1-uiux-design-integration-prompt.md), [docs/Planora_UIUX_Design_Reference_Package/ANTIGRAVITY_IMPLEMENTATION_BRIEF.md](Planora_UIUX_Design_Reference_Package/ANTIGRAVITY_IMPLEMENTATION_BRIEF.md).
- **Tooling & Config:** [package.json](../package.json), [eslint.config.mjs](../eslint.config.mjs), [vitest.config.mts](../vitest.config.mts), [drizzle.config.ts](../drizzle.config.ts), [.env.example](../.env.example). _(Per `PROCESS.md` §2 and strict read-only rules, `.env` / `.env.local` were not read or inspected.)_
- **Database & Migrations:** [src/db/schema.ts](../src/db/schema.ts), [src/db/client.ts](../src/db/client.ts), [drizzle/0000_icy_slipstream.sql](../drizzle/0000_icy_slipstream.sql).
- **Backend Layers:** [src/validation/task.schema.ts](../src/validation/task.schema.ts), [src/repositories/task.repository.ts](../src/repositories/task.repository.ts), [src/services/task.service.ts](../src/services/task.service.ts), [src/app/api/tasks/route.ts](../src/app/api/tasks/route.ts), [src/app/api/tasks/[id]/route.ts](../src/app/api/tasks/%5Bid%5D/route.ts), [src/app/api/tasks/[id]/complete/route.ts](../src/app/api/tasks/%5Bid%5D/complete/route.ts), [src/lib/dates.ts](../src/lib/dates.ts), [src/lib/errors.ts](../src/lib/errors.ts), [src/lib/http.ts](../src/lib/http.ts), [src/lib/env.ts](../src/lib/env.ts), [src/lib/current-user.ts](../src/lib/current-user.ts).
- **Frontend Layers:** [src/app/layout.tsx](../src/app/layout.tsx), [src/app/page.tsx](../src/app/page.tsx), [src/app/globals.css](../src/app/globals.css), [src/components/ui/ThemeProvider.tsx](../src/components/ui/ThemeProvider.tsx), [src/components/ui/ConfirmDialog.tsx](../src/components/ui/ConfirmDialog.tsx), [src/components/tasks/PlanoraWorkspace.tsx](../src/components/tasks/PlanoraWorkspace.tsx), [src/components/tasks/QuickAddCard.tsx](../src/components/tasks/QuickAddCard.tsx), [src/components/tasks/TaskFilters.tsx](../src/components/tasks/TaskFilters.tsx), [src/components/tasks/TaskFormDialog.tsx](../src/components/tasks/TaskFormDialog.tsx), [src/components/tasks/TaskList.tsx](../src/components/tasks/TaskList.tsx), [src/components/tasks/TaskItem.tsx](../src/components/tasks/TaskItem.tsx), [src/components/tasks/SettingsView.tsx](../src/components/tasks/SettingsView.tsx), [src/components/tasks/task-client.ts](../src/components/tasks/task-client.ts).
- **Tests:** [tests/unit/task.schema.test.ts](../tests/unit/task.schema.test.ts), [tests/unit/task.service.test.ts](../tests/unit/task.service.test.ts), [tests/unit/dates-period.test.ts](../tests/unit/dates-period.test.ts), [tests/integration/task.repository.test.ts](../tests/integration/task.repository.test.ts), [tests/integration/tasks-api.test.ts](../tests/integration/tasks-api.test.ts).

### 1.2 Verified Existing Capabilities & Constraints

1. **Strict Layer Boundaries ([eslint.config.mjs](../eslint.config.mjs)):** `app/api -> services -> repositories -> db`, `components -> /api/*` (via `task-client.ts`), `validation` & `lib` shared safely. Enforced automatically by `no-restricted-imports`.
2. **Current Data Model ([src/db/schema.ts](../src/db/schema.ts)):** Single enum `task_priority` (`LOW | MEDIUM | HIGH`) and single table `tasks` (`id uuid PK`, `user_id text`, `title varchar(200)`, `description text`, `completed boolean`, `due_date timestamptz`, `priority task_priority`, `created_at timestamptz`, `updated_at timestamptz`) with indexes `tasks_user_completed_idx` and `tasks_user_due_date_idx`.
3. **Current REST API ([docs/API.md](API.md)):** `GET /api/health`, `GET/POST /api/tasks`, `GET/PATCH/DELETE /api/tasks/:id`, `POST /api/tasks/:id/complete`. All routes resolve `userId` via `getCurrentUserId()` and use `handleRoute()` with `x-request-id` and uniform error mapping (`VALIDATION_ERROR`, `NOT_FOUND`, `CONFLICT`, `RATE_LIMITED`, `MODEL_UNAVAILABLE`, `INTERNAL`).
4. **Current UI Shell ([PlanoraWorkspace.tsx](../src/components/tasks/PlanoraWorkspace.tsx)):** Persistent sidebar/mobile 4-tab nav (`Home`, `Tasks`, `Completed`, `Settings`), 4-period SVG + GSAP `AtmosphericScene`, Lenis smooth scroll, SWR data fetching, `ConfirmDialog`, `TaskFormDialog`, `QuickAddCard`, `TaskStatsCard`, and `System`/`Light`/`Dark` theme switcher (`ThemeProvider.tsx`, `SettingsView.tsx`, `globals.css`).
5. **Known UI/Spec Gaps Already Logged in [TECHNICAL_DEBT.md](TECHNICAL_DEBT.md):**
   - `TD-DOC-004`: `SRS.md` `D-040` ("Manual theme override") is still `Pending`, while `System`/`Light`/`Dark` override is already live in `SettingsView.tsx`.
   - `TD-UI-001`: `PlanoraWorkspace.tsx` Home view renders `pendingTasks.length > 0 ? pendingTasks : allTasks` under the `"Today's Tasks"` heading rather than filtering by today's date in `APP_TIMEZONE`.
   - `TD-TEST-001`: `@testing-library/react`, `@testing-library/jest-dom`, and `jsdom` are deferred to Phase 4 (`vitest.config.mts` runs `node` environment only).
   - `TD-TEST-002`: `@vitest/coverage-v8` is not yet installed/configured for `NFR-MAINT-002` (`>= 80%` service line coverage).
6. **Strict Visual Guardrails ([REPO_MEMORY.md §2](REPO_MEMORY.md#L57), [PHASE1_FINAL_IMPLEMENTATION_PLAN.md §4](PHASE1_FINAL_IMPLEMENTATION_PLAN.md#L166-L170)):** Zero `backdrop-blur`/glassmorphism, zero green accents (`emerald-*`, `green-*`, `teal-*`), zero corner botanicals, zero unrequested widgets/avatars/notification bells, preserve original emoji colors, `>= 44×44px` touch targets, `360px+` zero horizontal overflow.

---

## 2. Complete Phase 1B Scope (`SRS.md` §4.9)

All seven extensions from `SRS.md` §4.9 are preserved distinctly—none are silently merged, dropped, or downgraded:

| ID           | Extension                             | Current Repo Status                                                                                                                                                                               |
| ------------ | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `FR-EXT-001` | Projects, categories and tags         | **Not implemented** — Approved model: **Projects (1:N) + Tags (M:N); no separate Categories** (`D-045`)                                                                                           |
| `FR-EXT-002` | Subtasks and checklists               | **Not implemented** — Approved model: **Flat checklist (1 level); auto-complete parent when all subtasks complete** (`D-046`)                                                                     |
| `FR-EXT-003` | Today and Upcoming views              | **Partially present / misnamed UI only** — Approved Home view: **Today's due tasks + separate Undated Tasks section**, plus **Upcoming view** (`D-047`)                                           |
| `FR-EXT-004` | Bulk select, complete and delete      | **Not implemented** — Approved model: **Bulk Complete + Bulk Move-to-Trash only; permanent bulk deletion deferred to Phase 6** (`D-048`, `FR-SAFE-001`)                                           |
| `FR-EXT-005` | Trash and undo (soft delete)          | **Not implemented** — Approved retention: **30 days** (`D-049`)                                                                                                                                   |
| `FR-EXT-006` | Recurring tasks                       | **Not implemented** — Approved strategy: **Next-on-completion** (`D-050`)                                                                                                                         |
| `FR-EXT-007` | Kanban or calendar view and dark mode | **Split status:** **Dark mode** (`System`/`Light`/`Dark`) is **verified & confirmed** (`D-040`, reuse existing Phase 1 implementation); **Calendar view** selected, **Kanban excluded** (`D-051`) |

---

## 3. Extension-by-Extension Gap Analysis

### 3.1 `FR-EXT-001` — Projects, Categories, and Tags

1. **Existing Functionality:** `tasks` has `priority` (`LOW`, `MEDIUM`, `HIGH`), `title`, and `description`, plus text `search` in `task.repository.ts`. No organizational grouping or tagging exists.
2. **Reusable Structures & Components:**
   - `tasks.userId` ownership pattern and `user_id`-scoped Drizzle helpers in `task.repository.ts`.
   - `handleRoute()`, `AppError` (`ConflictError`, `NotFoundError`, `ValidationError`), `ConfirmDialog.tsx`, `TaskFilters.tsx`, `TaskFormDialog.tsx`, `QuickAddCard.tsx`, `TaskItem.tsx`, and `PlanoraWorkspace.tsx` sidebar navigation.
3. **Missing Functionality:** Project CRUD, tag creation/reuse/detachment, task assignment/filtering by project and tags, unique name enforcement per user, and safe deletion/reassignment behavior. _(No separate Categories implementation per `D-045`.)_
4. **Required Schema Changes (Approved Option C1 — `D-045`):**
   - `projects` table: `id uuid PK defaultRandom()`, `user_id text not null default 'local-user'`, `name varchar(80) not null`, `color_key varchar(24) not null default 'slate'` _(enum/allowlist aligned with Planora palette — no green)_, `archived boolean not null default false`, `created_at timestamptz`, `updated_at timestamptz`. Unique index on `(user_id, lower(name))`; index on `(user_id, archived)`.
   - `tasks.project_id uuid null` FK -> `projects.id` (`ON DELETE SET NULL`), index `tasks_user_project_idx (user_id, project_id)`.
   - `tags` table: `id uuid PK defaultRandom()`, `user_id text not null`, `name varchar(40) not null`, `color_key varchar(24) not null default 'sky'`, `created_at timestamptz`. Unique index on `(user_id, lower(name))`.
   - `task_tags` join table: `task_id uuid not null FK -> tasks.id (ON DELETE CASCADE)`, `tag_id uuid not null FK -> tags.id (ON DELETE CASCADE)`, composite PK `(task_id, tag_id)`, index on `(tag_id, task_id)`.
5. **Required Migrations:** Additive migration creating `projects`, `tags`, `task_tags`, adding nullable `tasks.project_id`, and creating indexes. Zero destructive changes to existing `tasks` rows (all existing tasks default to `project_id = null`, i.e., Inbox/Unassigned).
6. **Repository & Service Changes:**
   - New `project.repository.ts` & `tag.repository.ts` (all queries strictly `eq(..., userId)`).
   - New `project.service.ts` & `tag.service.ts` (duplicate name -> `ConflictError` `409`; missing/foreign ID -> `NotFoundError` `404`).
   - Update `task.repository.ts` & `task.service.ts` to validate owned `projectId` and owned `tagIds` inside a DB transaction (`NFR-REL-002`) when creating/updating tasks, enrich `TaskDto` with `project` summary + `tags[]` (avoiding N+1 via batched `inArray` tag lookup), and filter `list` by `projectId` (`'unassigned'` or UUID) and `tagId` / `tagIds`.
7. **API Endpoints & Validation:**
   - New `src/validation/project.schema.ts` & `src/validation/tag.schema.ts`; extend `createTaskSchema`, `updateTaskSchema`, `listTasksQuerySchema`, `TaskDto` in `task.schema.ts`.
   - `GET/POST /api/projects`, `PATCH/DELETE /api/projects/:id` (with `?mode=unassign|reassign&targetProjectId=` or `ON DELETE SET NULL`).
   - `GET/POST /api/tags`, `PATCH/DELETE /api/tags/:id`.
8. **Frontend Components & Interaction Requirements:**
   - Sidebar section in `PlanoraWorkspace.tsx` listing Projects (with Inbox / All Tasks) and a lightweight `"Manage Projects & Tags"` panel/dialog.
   - Project selector & multi-tag picker in `TaskFormDialog.tsx` and `QuickAddCard.tsx` ("More options").
   - Project/Tag filter controls in `TaskFilters.tsx`; non-green accessible pill badges in `TaskItem.tsx`.
9. **Test Requirements:**
   - Unit: `project.schema.test.ts`, `tag.schema.test.ts`, `project.service.test.ts`, `tag.service.test.ts`, extended `task.service.test.ts` (transaction rollback on foreign `projectId`/`tagId`).
   - Integration (`planora_test`): 2-user isolation (`FR-TASK-010`) ensuring User A cannot attach User B's `projectId` or `tagId` to User A's task; cascade/unassign checks; batched tag listing `< 300ms` p95 (`NFR-PERF-001`).
   - UI: Browser DevTools verification across `360px`–`1440px` and Light/Dark themes (or Vitest DOM tests if DOM test tooling is approved).
10. **Dependencies:** Soft dependency on `WP-1B-02` (`deleted_at` filtering so project/tag task counts exclude trashed tasks). Referenced by `FR-EXT-003`, `FR-EXT-005`, `FR-EXT-007` (Calendar filtering by project/tag).
11. **Security, Integrity & Performance:** Cross-tenant IDOR prevention when linking `projectId` or `tagIds` (must verify ownership of _every_ referenced ID inside the transaction before insert/update). Enforce `MAX_TAGS_PER_TASK = 20` (`PO-1B-EDGE-07`) to prevent unbounded payload/DOM growth.

---

### 3.2 `FR-EXT-002` — Subtasks and Checklist

1. **Existing Functionality:** None. `tasks` is a flat single-level entity.
2. **Reusable Structures & Components:** `TaskItem.tsx`, `TaskFormDialog.tsx`, `task.repository.ts`, `task.service.ts`, `ConfirmDialog.tsx`.
3. **Missing Functionality:** Flat checklist storage (`depth = 1`), ordering, create/toggle/rename/delete/reorder operations, parent progress counts (`completedCount / totalCount`), and automatic parent completion when all subtasks are complete (`D-046`).
4. **Required Schema Changes (Approved Option D1 — `task_subtasks` flat checklist, `D-046`):**
   - `task_subtasks` table: `id uuid PK defaultRandom()`, `task_id uuid not null FK -> tasks.id (ON DELETE CASCADE)`, `user_id text not null`, `title varchar(200) not null`, `completed boolean not null default false`, `position integer not null default 0`, `created_at timestamptz`, `updated_at timestamptz`.
   - Index `task_subtasks_task_pos_idx (user_id, task_id, position)`.
   - _(No nested subtasks / no self-referential `tasks.parent_task_id` — circular parent-child relationships are structurally impossible.)_
5. **Required Migrations:** Additive migration creating `task_subtasks` + index. Zero impact on existing `tasks` rows.
6. **Repository & Service Changes:**
   - `subtask.repository.ts` (scoped by both `user_id` and `task_id`, plus parent task existence/non-deleted check).
   - `subtask.service.ts` (create, toggle/update, reorder transaction, delete; enforces **auto-complete parent transactionally when the last pending subtask is completed** per `D-046`; if `FR-EXT-006` recurrence is active, auto-completing a recurring parent also triggers next-occurrence generation inside the same transaction!).
   - `task.service.ts#list` / `getById` returns `subtaskSummary: { total, completed }` (aggregated in one SQL query via `LEFT JOIN` / `GROUP BY`, not N+1) and `subtasks[]` on task detail.
7. **API Endpoints & Validation:**
   - New `src/validation/subtask.schema.ts`.
   - `GET/POST /api/tasks/:id/subtasks`, `PATCH/DELETE /api/tasks/:id/subtasks/:subtaskId`, `POST /api/tasks/:id/subtasks/reorder`.
8. **Frontend Components & Interaction Requirements:**
   - Compact progress indicator (`2/4`) on `TaskItem.tsx` + expandable inline checklist drawer or detail section inside `TaskFormDialog.tsx` / task detail panel.
   - Keyboard-accessible add input, checkbox toggle (`>= 44px` mobile touch target), inline edit, move-up/move-down buttons (keyboard-accessible alternative to drag).
9. **Test Requirements:**
   - Unit: `subtask.schema.test.ts`, `subtask.service.test.ts` (parent ownership check, trashed parent rejection, completion propagation rules).
   - Integration (`planora_test`): 2-user isolation (`user-b` cannot add/toggle/delete subtasks on `user-a`'s task), reorder atomicity (`NFR-REL-002`), cascade delete on permanent task delete.
10. **Dependencies:** Depends on `WP-1B-02` (subtasks of trashed tasks are hidden and cannot be mutated while parent is in Trash, and restore automatically with parent). Interacts with `WP-1B-07` (cloning template subtasks on recurring task generation).
11. **Security, Integrity & Performance:** Double-scoping by `user_id` AND `task_id` prevents cross-task IDOR. Aggregate counts in SQL (`COUNT(*)`, `COUNT(*) FILTER (WHERE completed)`) preserve `< 300ms` p95 (`NFR-PERF-001`).

---

### 3.3 `FR-EXT-003` — Today and Upcoming Views

1. **Existing Functionality:**
   - [src/lib/dates.ts](../src/lib/dates.ts) already has `APP_TIMEZONE` helpers (`getZonedParts`, `fromDateTimeLocalInput`, `toDateTimeLocalInput`, `isTaskOverdue`, `formatTaskDueDateTime`).
   - [src/app/api/tasks/route.ts](../src/app/api/tasks/route.ts) supports `dueAfter` and `dueBefore` ISO datetime query params.
   - [PlanoraWorkspace.tsx](../src/components/tasks/PlanoraWorkspace.tsx#L185) renders `"Today's Tasks"` on `Home`, but currently shows `pendingTasks` (including undated tasks!) — logged as `TD-UI-001`.
2. **Reusable Structures & Components:** `dates.ts`, `listTasksQuerySchema`, `task.repository.ts#list`, `TaskList.tsx`, `TaskItem.tsx`, `TaskStatsCard.tsx`, `PlanoraWorkspace.tsx`.
3. **Missing Functionality:** Pure `APP_TIMEZONE` day-boundary functions (including DST-safe next-day calculation), dedicated `Today` and `Upcoming` view semantics/sections (Overdue + Due Today; Upcoming grouped by date), clear handling of undated tasks (`dueDate === null`), and pagination/limit strategy.
4. **Required Schema Changes:** None strictly required beyond `tasks_user_due_date_idx` (already present), though adding a composite index `(user_id, deleted_at, completed, due_date)` in `WP-1B-02` improves Today/Upcoming query selectivity.
5. **Required Migrations:** Covered by `WP-1B-02` composite index update; no new tables required.
6. **Repository & Service Changes:**
   - Extend `src/lib/dates.ts` with `getZonedDayBounds(date, timeZone)` and `getUpcomingWindowBounds(date, days, timeZone)`.
   - Add `taskService.getToday(userId, timeZone, options)` and `taskService.getUpcoming(userId, timeZone, options)` (or dedicated `view: 'today' | 'upcoming'` handling in `listTasksQuerySchema` / dedicated endpoints) so boundary logic lives in `services`/`lib`, never duplicated in React components.
7. **API Endpoints & Validation:**
   - Dedicated `GET /api/tasks/today` (returning `{ meta, overdue, today, undated }`) and `GET /api/tasks/upcoming` (fixed `14`-day inclusive horizon per `PO-1B-EDGE-07`, optional `includeCompleted`, `projectId`, `tagId` filters — no `days > 14` override).
   - Fix `TaskFilters.tsx` / `PlanoraWorkspace.tsx` lines 159–160 where date filter inputs currently append `.000Z` UTC instead of `APP_TIMEZONE` day bounds!
8. **Frontend Components & Interaction Requirements:**
   - Reconcile `Home` (`D-047`, resolving `TD-UI-001`): Home renders **Today's Tasks** (due today in `APP_TIMEZONE` + separate **Overdue** section per `PO-1B-EDGE-06`) **and a separate `Undated Tasks` section** (`dueDate === null`), plus a dedicated **Upcoming** view (`14`-day default horizon per `PO-1B-EDGE-07`) in sidebar/mobile nav (respecting `360px` nav constraints!).
   - Clear visual grouping: **Overdue** (using existing `--overdue-*` tokens), **Today**, **Undated Tasks**, and **Upcoming** day headers (`Tomorrow`, `Thu, Dec 18`, etc.) with inline `"Reschedule to Today"` quick action.
9. **Test Requirements:**
   - Unit: `dates-period.test.ts` extended for `23:59:59` vs `00:00:00` boundary in `Asia/Kolkata` (`UTC+05:30`), `UTC`, and DST-observing zone (`America/New_York` spring-forward 23h day & fall-back 25h day).
   - Integration (`planora_test`): Today/Upcoming queries accurately exclude completed/trashed/undated tasks and isolate by `user_id`.
10. **Dependencies:** Depends on `WP-1B-02` (`deleted_at IS NULL` exclusion). Integrates with `WP-1B-03` (project/tag badges), `WP-1B-04` (subtask counts), and `WP-1B-07` (recurring due dates).
11. **Security, Integrity & Performance:** Server-computed `APP_TIMEZONE` bounds avoid trusting client clocks for query boundaries; index `(user_id, deleted_at, due_date)` keeps query latency well under `300ms` p95 (`NFR-PERF-001`).

---

### 3.4 `FR-EXT-004` — Bulk Select, Complete, and Delete

1. **Existing Functionality:** Single-task `POST /api/tasks/:id/complete` and `DELETE /api/tasks/:id` only. No multi-select state or batch endpoints exist.
2. **Reusable Structures & Components:** `TaskList.tsx`, `TaskItem.tsx`, `ConfirmDialog.tsx`, `task.service.ts`, `task.repository.ts`, `handleRoute()`.
3. **Missing Functionality:** Selection state, "Select all visible" / "Clear selection" bar, batch validation (`taskIds: uuid[]`, bounded max batch size), atomic batch repository updates, and **compliance with `FR-SAFE-001` for destructive bulk deletion** (analyzed in §4.B).
4. **Required Schema Changes (Approved Option B1 — `D-048`):**
   - Zero extra schema beyond `WP-1B-02` (`tasks.deleted_at`). **Permanent bulk deletion is explicitly excluded from Phase 1B and deferred to Phase 6 (`pending_actions`, `FR-SAFE-001`).**
5. **Required Migrations:** None (reuses `WP-1B-02` `deleted_at`).
6. **Repository & Service Changes:**
   - `task.repository.ts`: `completeMany(userId, ids)` and `softDeleteMany(userId, ids)` using `inArray(tasks.id, ids)` AND `eq(tasks.userId, userId)` AND `isNull(tasks.deletedAt)` inside a single transaction (`NFR-REL-002`).
   - **Critical Atomicity / Ownership Rule:** Verify `foundRows.length === uniqueIds.length` inside the transaction before mutating; if any ID is missing, trashed, or owned by another user, abort transaction and throw `NotFoundError` (`404`) so partial cross-user leakage or partial failure cannot occur!
   - _(If `FR-EXT-006` Recurring Tasks is active: bulk completing recurring tasks must also generate next occurrences atomically in the transaction without duplicates.)_
7. **API Endpoints & Validation:**
   - `src/validation/task.schema.ts`: `bulkTaskIdsSchema` (`z.array(taskIdSchema).min(1).max(100)` per `PO-1B-EDGE-07`).
   - `POST /api/tasks/bulk-complete` -> returns `{ updatedCount, tasks }`.
   - `POST /api/tasks/bulk-trash` -> moves selected tasks to Trash atomically, returns `{ trashedCount, trashedIds }`.
   - **Permanent `POST /api/tasks/bulk-delete` is NOT implemented in Phase 1B** (deferred to Phase 6 `ConfirmationService` / `pending_actions` per `D-048`).
8. **Frontend Components & Interaction Requirements:**
   - `"Select"` toggle mode or accessible multi-select checkboxes on `TaskItem.tsx` (without breaking mobile `44px` touch targets or crowding the `360px` layout).
   - Floating/sticky action bar showing `"N selected"`, `"Select all"`, `"Complete selected"`, `"Move to Trash"` (with `ConfirmDialog` showing count + task titles), and `"Cancel"`.
   - Live region announcement (`aria-live="polite"`) for selection count and batch outcome.
9. **Test Requirements:**
   - Unit: `bulkTaskIdsSchema` (empty array `400`, duplicate UUID deduplication, >max batch `400`), `task.service.test.ts` (atomic rollback if 1 of N IDs is foreign/missing).
   - Integration (`planora_test`): 2-user isolation (`user-a` sends `[userATaskId, userBTaskId]` -> returns `404` and **zero** rows modified), repeat `bulk-complete` idempotency, `< 300ms` batch performance.
10. **Dependencies:** **Hard dependency on `WP-1B-02` (`FR-EXT-005` Trash)** under approved `D-048`, and **Phase 6 (`FR-SAFE-001`)** for permanent bulk hard-delete. Interacts with `WP-1B-07` (bulk-completing recurring tasks).
11. **Security, Integrity & Performance:** Prevents partial-success IDOR oracle (never report which IDs succeeded vs belonged to another user—fail atomically with `404`), bounds batch size to prevent DoS, enforces `FR-SAFE-001`.

---

### 3.5 `FR-EXT-005` — Trash and Undo (Soft Delete)

1. **Existing Functionality:** `DELETE /api/tasks/:id` executes `db.delete(tasks)` permanently (`204 No Content`). `ConfirmDialog.tsx` warns `"This action cannot be undone."`
2. **Reusable Structures & Components:** `tasks` table, `task.repository.ts`, `task.service.ts`, `ConfirmDialog.tsx`, `PlanoraWorkspace.tsx`, `SettingsView.tsx` / nav rail.
3. **Missing Functionality:** Soft-delete column & indexes, filtering `deleted_at IS NULL` across all normal queries, Trash listing, Restore API + Undo toast UX, Permanent Delete / Empty Trash API, and retention/purge handling without background cron.
4. **Required Schema Changes:**
   - Add `deleted_at timestamp with time zone null` to `tasks` table.
   - Replace/update indexes: `tasks_user_active_completed_idx (user_id, deleted_at, completed)`, `tasks_user_active_due_idx (user_id, deleted_at, due_date)`, `tasks_user_deleted_at_idx (user_id, deleted_at)`.
5. **Required Migrations:** Additive `ALTER TABLE tasks ADD COLUMN deleted_at timestamptz` + new composite indexes. All existing tasks get `deleted_at = NULL` (active).
6. **Repository & Service Changes:**
   - **Every** active-task query (`list`, `findById`, `update`, `complete`, `getPending`, Today/Upcoming, Project/Tag counts) MUST include `isNull(tasks.deletedAt)` by default.
   - `task.repository.ts`: `softDelete(userId, id)` sets `deletedAt = now, updatedAt = now` (`WHERE deleted_at IS NULL`); `listTrash(userId)`, `restore(userId, id)` (`WHERE deleted_at IS NOT NULL`), `hardDelete(userId, id)` (only when `deleted_at IS NOT NULL`, or explicit permanent delete), `purgeExpiredTrash(userId, cutoffDate)`.
   - `task.service.ts`:
     - `delete(userId, id)` -> performs soft-delete (`FR-TASK-005` route contract remains `204` or updated per PO choice; subsequent `GET /api/tasks/:id` returns `404` because `deleted_at IS NOT NULL`, preserving `FR-TASK-003` & existing tests!).
     - `restore(userId, id)` -> clears `deleted_at` (if `projectId` points to a deleted project, `ON DELETE SET NULL` already cleared it).
     - `permanentDelete(userId, id)` -> hard deletes trashed task (cascading `task_subtasks` and `task_tags`).
7. **API Endpoints & Validation:**
   - `DELETE /api/tasks/:id` -> soft delete (`204` or `200 { task }` — see §4.F).
   - `POST /api/tasks/:id/restore` -> `200 { task }`, `404` if missing/foreign, `409 CONFLICT` if not in Trash (or idempotent `200` — PO choice `PO-1B-11`).
   - `GET /api/trash` (or `GET /api/tasks/trash`) -> list soft-deleted tasks with `deletedAt` and `expiresAt`.
   - `DELETE /api/trash/:id` -> permanent single-task delete (`204`, requires UI `ConfirmDialog`).
   - `DELETE /api/trash` (Empty Trash all-at-once) -> **deferred to Phase 6 per `D-048` / `FR-SAFE-001`** (permanent multi-task deletion is outside Phase 1B).
8. **Frontend Components & Interaction Requirements:**
   - `"Trash"` navigation item in `PlanoraWorkspace.tsx` (desktop sidebar + responsive mobile nav: note 4-column mobile grid will need 5+ items or `"More"` menu/horizontal scrollable pill nav without overflow at `360px`!).
   - Non-blocking Undo toast banner after moving a task to Trash (`"Moved '...' to Trash"` + `"Undo"` button calling `POST /api/tasks/:id/restore`, keyboard-accessible).
   - `TrashView.tsx` showing trashed tasks, deletion timestamp, days remaining, `"Restore"`, and `"Delete forever"` (with `ConfirmDialog`).
   - Update `ConfirmDialog` copy for single move-to-trash vs permanent delete.
9. **Test Requirements:**
   - Unit: `task.service.test.ts` (`softDelete`, `restore`, `permanentDelete`, rejecting `update`/`complete` on trashed tasks with `404`).
   - Integration (`planora_test`): existing `tasks-api.test.ts` CRUD lifecycle still passes (`DELETE` -> `GET` returns `404`), plus restore brings back task + its tags + its subtasks, 2-user isolation on `/api/trash*` and `/restore`, concurrent restore/delete returns deterministic `404` or `409`.
10. **Dependencies:** **Foundational prerequisite** for `WP-1B-03`, `WP-1B-04`, `WP-1B-05`, `WP-1B-06`, `WP-1B-07`, `WP-1B-08`.
11. **Security, Integrity & Performance:** Trashed tasks must never leak into `/api/tasks`, Today, Upcoming, or stats; foreign users must get `404` (never `409`) on restore/purge attempts (`SECURITY.md` T3).

---

### 3.6 `FR-EXT-006` — Recurring Tasks

1. **Existing Functionality:** None. `tasks.dueDate` is a single optional `timestamptz`.
2. **Reusable Structures & Components:** `dates.ts` (`APP_TIMEZONE` zoned date math), `task.repository.ts`, `task.service.ts`, `TaskFormDialog.tsx`, `TaskItem.tsx`.
3. **Missing Functionality:** Recurrence rule definitions, validation, timezone-safe next-occurrence calculation (including month-end clamping & DST preservation), atomic occurrence generation on completion, duplicate prevention, skip/stop series actions, and UI controls.
4. **Required Schema Changes (Approved Option G1 — Next-on-complete + `recurrence_rules`, `D-050`):**
   - `recurrence_frequency` enum: `'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM_DAYS'`.
   - `recurrence_rules` table: `id uuid PK`, `user_id text not null`, `title varchar(200) not null`, `description text null`, `priority task_priority not null default 'MEDIUM'`, `project_id uuid null FK -> projects.id (ON DELETE SET NULL)`, `frequency recurrence_frequency not null`, `interval integer not null default 1`, `days_of_week smallint[] null` _(0–6 for WEEKLY)_, `day_of_month smallint null` _(1–31 for MONTHLY)_, `time_of_day varchar(5) null` _(`HH:mm` in `timezone`)_, `timezone text not null default 'Asia/Kolkata'`, `starts_at timestamptz not null`, `ends_at timestamptz null`, `max_occurrences integer null`, `generated_count integer not null default 1`, `active boolean not null default true`, `created_at timestamptz`, `updated_at timestamptz`.
   - On `tasks`: `recurrence_rule_id uuid null FK -> recurrence_rules.id (ON DELETE SET NULL)`, `occurrence_index integer null`, `occurrence_status enum('ACTIVE','SKIPPED')` (or boolean `skipped`).
   - **Duplicate-prevention unique index:** `UNIQUE (recurrence_rule_id, occurrence_index)` where `recurrence_rule_id IS NOT NULL`.
5. **Required Migrations:** Additive migration creating `recurrence_frequency`, `recurrence_rules`, adding nullable `recurrence_rule_id` + `occurrence_index` to `tasks`, and adding the partial unique index.
6. **Repository & Service Changes:**
   - Pure domain calculator in `src/lib/recurrence.ts`: `computeNextOccurrence(rule, currentDueDate, now)` handling daily, weekly weekday bitmask/list, monthly day clamping (e.g., Jan 31 -> Feb 28/29 -> Mar 31), DST-preserving wall-clock time, `ends_at`, and `max_occurrences`.
   - `recurrence.repository.ts` & `recurrence.service.ts`.
   - `task.service.ts#complete`: Inside a DB transaction (`NFR-REL-002`), lock/read task (`SELECT ... FOR UPDATE` or atomic `UPDATE ... WHERE completed = false RETURNING *`): **only** if this call transitions `completed` from `false -> true` (preserving idempotent `FR-TASK-006`!) and `rule.active` and limits not reached, insert `occurrence_index + 1` guarded by `UNIQUE (recurrence_rule_id, occurrence_index)`.
   - `task.service.ts#skipOccurrence`: marks current occurrence skipped/archived and creates next occurrence transactionally.
7. **API Endpoints & Validation:**
   - `src/validation/recurrence.schema.ts`.
   - Extend `POST /api/tasks` & `PATCH /api/tasks/:id` (or dedicated `POST /api/recurrences`, `PATCH /api/recurrences/:id`, `DELETE /api/recurrences/:id` to stop series) + `POST /api/tasks/:id/skip`.
8. **Frontend Components & Interaction Requirements:**
   - Recurrence selector in `TaskFormDialog.tsx` (`None`, `Daily`, `Weekly` with weekday chips, `Monthly`, `Custom every N days`, plus `Ends: Never / On date / After N times`).
   - Edit prompt when editing/deleting a recurring task: `"This occurrence only"` vs `"This and future occurrences (series)"`.
   - Subtle repeat badge + `"Skip"` action on `TaskItem.tsx`.
9. **Test Requirements:**
   - Unit: `recurrence.test.ts` (leap year Feb 29, Jan 31 -> Feb 28, DST spring-forward/fall-back preserving `09:00`, weekday wraparound, `maxOccurrences` stop, `endsAt` stop); `task.service.test.ts` (idempotent double-complete does NOT spawn duplicate occurrence).
   - Integration (`planora_test`): concurrent `Promise.all([complete, complete])` creates **exactly one** next occurrence; 2-user isolation on recurrence rules & skip; cascade/stop behavior on Trash.
10. **Dependencies:** Depends on `WP-1B-02` (Trash interaction), `WP-1B-03` (inheriting `projectId` / `tags`), `WP-1B-04` (subtask cloning decision), `WP-1B-05` (timezone/date helpers).
11. **Security, Integrity & Performance:** `UNIQUE (recurrence_rule_id, occurrence_index)` + atomic `completed = false -> true` guard prevents race-condition duplicate task floods; validate `interval >= 1` and `maxOccurrences` upper bound to avoid infinite/abusive generation.

---

### 3.7 `FR-EXT-007` — Calendar View and Dark Mode (`D-040`, `D-051`)

1. **Existing Functionality:**
   - **Dark Mode:** **Verified and Confirmed (`D-040`)** in [layout.tsx](../src/app/layout.tsx), [ThemeProvider.tsx](../src/components/ui/ThemeProvider.tsx), [SettingsView.tsx](../src/components/tasks/SettingsView.tsx), and [globals.css](../src/app/globals.css) (`System` default, `Light`, `Dark`, keeping Night sky midnight blue; `lint`/`typecheck`/`21 unit tests` pass). Reused without rebuilding.
   - **Calendar View:** **Not implemented.** (`Kanban` is explicitly excluded per `D-051`.)
2. **Reusable Structures & Components:** `PlanoraWorkspace.tsx`, `TaskFilters.tsx`, `TaskItem.tsx`, `TaskFormDialog.tsx`, `dates.ts`, `task-client.ts`.
3. **Missing Functionality:**
   - Token/contrast verification of Dark & Light modes across all new Phase 1B views.
   - **Calendar view** (Month/Week/Mobile Agenda grid in `APP_TIMEZONE` with click-to-create/reschedule and project/tag filter integration) per `D-051`.
4. **Required Schema Changes:** Zero new schema columns (`tasks.dueDate` + `APP_TIMEZONE` date bounds suffice).
5. **Required Migrations:** None.
6. **Repository & Service Changes:** `taskService.list` with `dueAfter`/`dueBefore` covering the visible grid window in `APP_TIMEZONE` (plus optional `unscheduled` list/count).
7. **API Endpoints & Validation:** Reuses `GET /api/tasks?dueAfter=...&dueBefore=...` (plus existing `projectId`/`tagId`/`priority`/`status` filters).
8. **Frontend Components & Interaction Requirements:**
   - `CalendarView.tsx` (Month and Week views, plus a simple mobile Agenda view at `360px`; `APP_TIMEZONE` today highlight, task pills per day, simple click-to-open/reschedule via `TaskFormDialog`, undated tray/drawer — **no unrequested drag-and-drop or complex calendar interactions** per `PO-1B-EDGE-06` and lean V1 scope).
9. **Test Requirements:**
   - Unit: date-grid helper tests in `APP_TIMEZONE` (month boundaries, DST transitions).
   - Integration (`planora_test`): range queries + project/tag filtering + user isolation.
   - Visual/A11y: Chrome check across `360px`–`1440px`, 4 periods, `System`/`Light`/`Dark`, keyboard navigation.
10. **Dependencies:** Depends on `WP-1B-02` (`deleted_at IS NULL`), `WP-1B-03` (project/tag filtering), `WP-1B-05` (`APP_TIMEZONE` day helpers).
11. **Security, Integrity & Performance:** Bounded date windows for Calendar (`max 6 weeks` per grid query) preserve `< 300ms` p95 (`NFR-PERF-001`).

---

## 4. Architectural & Product Decisions — Approved Baseline & Remaining Semantics

### A. Dark Mode — `D-040` (`FR-EXT-007`) — **APPROVED (`D-040` Confirmed)**

- **Verified Implementation:** Inspected [layout.tsx](../src/app/layout.tsx), [ThemeProvider.tsx](../src/components/ui/ThemeProvider.tsx), [SettingsView.tsx](../src/components/tasks/SettingsView.tsx), and [globals.css](../src/app/globals.css). `System` (OS default), `Light`, and `Dark` modes + `localStorage` persistence (`planora-theme`) + Night midnight-blue sky preservation are live and verified (`npm.cmd run lint`, `typecheck`, and `21/21` unit tests pass).
- **Approved Scope (`D-040`):** Formally `Confirmed` in [SRS.md §15](SRS.md#L1003). Existing Phase 1 Dark Mode is **reused, not rebuilt**; Phase 1B only verifies token/contrast compliance across newly added UI views.

### B. Bulk Operations and Destructive-Action Safety (`FR-EXT-004` vs. `FR-SAFE-001`) — **APPROVED (`D-048`)**

- **Approved Scope (`D-048`):** Deliver **Bulk Complete** (`POST /api/tasks/bulk-complete`) and **Bulk Move-to-Trash** (`POST /api/tasks/bulk-trash`, reversible soft-delete dependent on `FR-EXT-005`) protected by UI `ConfirmDialog` (`FR-UI-005`).
- **Deferred to Phase 6:** **Permanent bulk deletion** (`POST /api/tasks/bulk-delete` and `DELETE /api/trash` Empty-All) is **explicitly excluded from Phase 1B** and deferred until Phase 6 delivers `pending_actions` + `ConfirmationService` (`FR-SAFE-001`, `FR-SAFE-002`). Phase 6 safety infrastructure is never bypassed.

### C. Projects and Tags (`FR-EXT-001`) — **APPROVED (`D-045`)**

- **Approved Model (`D-045`):** **Projects (1:N via `tasks.project_id`, `ON DELETE SET NULL`) + reusable per-user Tags (M:N via `task_tags`)**. **No separate `categories` table or category CRUD is included.**
- **Ownership & Isolation:** Both `projects` and `tags` carry `user_id`; every write verifies ownership of `projectId` and all `tagIds[]` inside a single DB transaction.

### D. Subtasks and Checklist (`FR-EXT-002`) — **APPROVED (`D-046`)**

- **Approved Model (`D-046`):** Dedicated flat `task_subtasks` checklist table (`depth = 1`, no nested sub-subtasks, zero circular parent-child possibility).
- **Approved Parent Auto-Completion (`D-046`):** Completing the last remaining pending subtask **automatically completes the parent task** inside the same DB transaction (`NFR-REL-002`). _(See §4.I for edge-case semantics when manually completing a parent or reopening a subtask.)_

### E. Today and Upcoming (`FR-EXT-003`) — **APPROVED (`D-047`)**

- **Approved Home View (`D-047`):** Reconciles `TD-UI-001` so **Home** displays:
  1. **Today's Tasks** (`due_date` in `[startOfToday, startOfTomorrow)` in `APP_TIMEZONE`, plus Overdue handling), AND
  2. **Undated Tasks** (`due_date IS NULL`) in a **separate section** on Home.
- **Upcoming View:** Groups future active tasks (`due_date >= startOfTomorrow`) by local calendar day in `APP_TIMEZONE`.
- **DST Safety:** Uses calendar-part `(year, month, day)` increments resolved to `00:00` in `APP_TIMEZONE` via `getZonedParts` iteration (never `ts + 86_400_000`).

### F. Trash and Undo (`FR-EXT-005`) — **APPROVED (`D-049`)**

- **Approved Retention (`D-049`):** `30`-day soft-delete retention (`tasks.deleted_at timestamptz null`).
- **Contract & Associations:** `DELETE /api/tasks/:id` soft-deletes (`204`), hiding the task from `/api/tasks*` (`GET :id` -> `404`). `POST /api/tasks/:id/restore` clears `deleted_at`. Soft-deleted tasks preserve `task_subtasks`, `task_tags`, and `project_id`. `DELETE /api/trash/:id` performs single-task permanent delete with `ConfirmDialog`.

### G. Recurring Tasks (`FR-EXT-006`) — **APPROVED (`D-050`)**

- **Approved Strategy (`D-050`):** **Next-on-completion** (`recurrence_rules` + `tasks.recurrence_rule_id` + `tasks.occurrence_index`). Completing an active recurring task atomically spawns `occurrence_index + 1` inside the completion transaction, guarded by `UNIQUE (recurrence_rule_id, occurrence_index)` and `WHERE completed = false` to prevent duplicates under concurrent requests.

### H. Calendar View Selected; Kanban Excluded (`FR-EXT-007`) — **APPROVED (`D-051`)**

- **Approved View (`D-051`):** **Calendar view** is selected (`FR-EXT-007`); **Kanban is explicitly excluded** from Phase 1B. Zero `board_status` or `board_order` schema columns are needed.

### I. Operational Semantics & Provisional V1 Defaults (`PO-1B-EDGE-01` to `PO-1B-EDGE-08`)

All operational edge cases are resolved via pure technical invariants plus the Product Owner's provisional V1 defaults (`SRS.md` §15), keeping V1 lean and deferring advanced refinements to future iterations:

| Area                                        | Topic                                       | Technical Invariant & Provisional V1 Rule                                                                                                                                                                                                                                                                                                                                                           | Status                                   |
| ------------------------------------------- | ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| **Recurrence (`FR-EXT-006`)**               | **Concurrent completion**                   | `UPDATE tasks SET completed = true WHERE id = $1 AND user_id = $2 AND completed = false RETURNING *` inside transaction + `UNIQUE (recurrence_rule_id, occurrence_index)` guarantees at most 1 next occurrence.                                                                                                                                                                                     | Technical invariant                      |
| **Recurrence**                              | **Timezone & DST boundaries**               | Store rule `time_of_day` (`HH:mm`) and `timezone` (`APP_TIMEZONE`); compute next local wall-clock instant via `getZonedParts` iteration and clamp short months (e.g., Jan 31 → Feb 28/29).                                                                                                                                                                                                          | Technical invariant                      |
| **Recurrence**                              | **Missed occurrence anchor**                | Advance next due date from `max(dueDate, now)` to avoid catching up stale overdue dates.                                                                                                                                                                                                                                                                                                            | `PO-1B-EDGE-01` (Provisional V1 Default) |
| **Recurrence**                              | **Moving recurring task to Trash**          | Prompt `"This occurrence"` (default: soft-delete only the selected occurrence; series stays active and future occurrences continue) vs. `"Stop series"` (stop series and trash applicable tasks).                                                                                                                                                                                                   | `PO-1B-EDGE-02` / `PO-1B-07-08-DEC-06`   |
| **Recurrence**                              | **Current vs. future edits**                | Simple `"This occurrence"` vs. `"Future series"` choice in `TaskFormDialog`; single edits touch `tasks`, series edits update `recurrence_rules`.                                                                                                                                                                                                                                                    | `PO-1B-EDGE-03` (Provisional V1 Default) |
| **Recurrence**                              | **Subtask cloning**                         | Clone recurring task's subtasks into the next spawned occurrence inside the completion transaction, initially unchecked.                                                                                                                                                                                                                                                                            | `PO-1B-EDGE-04` (PO V1 Default)          |
| **Subtasks (`FR-EXT-002`)**                 | **Deleting / restoring parent**             | Soft-deleting parent hides `task_subtasks` (`WHERE tasks.deleted_at IS NULL`); restoring parent restores access; permanent delete cascades (`ON DELETE CASCADE`).                                                                                                                                                                                                                                   | Technical invariant                      |
| **Subtasks**                                | **Manual parent complete & subtask reopen** | Completing final pending subtask auto-completes parent (`D-046`). Manual parent completion is allowed independently of incomplete subtasks; reopening a completed subtask does **not** automatically reopen the parent.                                                                                                                                                                             | `PO-1B-EDGE-05` (PO V1 Default)          |
| **Trash (`FR-EXT-005`)**                    | **30-day retention without cron**           | `SRS.md` §14 excludes scheduled background workers in v1. Enforce 30-day retention via **lazy purge** (`DELETE FROM tasks WHERE user_id = $1 AND deleted_at < now - interval '30 days'`) executed on Trash read/write; `restore` checks `deleted_at >= now - interval '30 days'` atomically (`404` if expired) and preserves `task_subtasks`, `task_tags`, and `project_id` (`ON DELETE SET NULL`). | Technical invariant                      |
| **Calendar & Today (`FR-EXT-007`, `003`)**  | **Views, overdue & filtering**              | Calendar supports Month and Week views plus a simple mobile Agenda view (no drag-and-drop); reuses `GET /api/tasks` project/tag/priority/status filters; Today shows overdue pending tasks in a separate Overdue section above Today.                                                                                                                                                               | `PO-1B-EDGE-06` (PO V1 Default)          |
| **Operational Caps**                        | **V1 bounded limits**                       | `100` tasks per bulk operation, `20` tags per task, `50` subtasks per task, `14`-day default Upcoming horizon.                                                                                                                                                                                                                                                                                      | `PO-1B-EDGE-07` (PO V1 Default)          |
| **Coverage Verification (`NFR-MAINT-002`)** | **Zero-dependency 80% check**               | Inspected repo: `@vitest/coverage-v8` is not installed (`vitest@5.1.2` only has `@vitest/mocker` and `@vitest/spy`), while **Node `v24.19.0` includes built-in V8 coverage (`NODE_V8_COVERAGE`)**. Run Vitest with `NODE_V8_COVERAGE` + service branch/method inspection to verify `>= 80%` service line coverage **without adding `@vitest/coverage-v8`** unless later needed.                     | `PO-1B-EDGE-08` (PO V1 Default)          |

---

## 5. Sequenced Work-Package Breakdown

Work packages are ordered by **technical dependency**, not `FR-EXT` numbering:

```text
WP-1B-01 (Docs/Dark Mode Audit) ──┐
                                  ▼
WP-1B-02 (FR-EXT-005: Trash & Soft Delete Foundation)  <── MUST precede all task-query extensions
   ├──► WP-1B-03 (FR-EXT-001: Projects & Tags)        ──┐ [Parallelizable backend once WP-1B-02 merges]
   ├──► WP-1B-04 (FR-EXT-002: Subtasks & Checklists)  ──┤
   ├──► WP-1B-06 (FR-EXT-004: Bulk Complete & Safe Trash)
   │
   ▼ (After WP-1B-02, integrating badges from 03 & 04)
WP-1B-05 (FR-EXT-003: Today & Upcoming Views)
   │
   ├──► WP-1B-07 (FR-EXT-006: Recurring Tasks Engine)  <-- Uses WP-1B-02, 03, 04, 05
   └──► WP-1B-08 (FR-EXT-007: Calendar View)          <-- Uses WP-1B-01, 02, 03, 05 (Kanban excluded)
```

---

### `WP-1B-01`: Governance Alignment & Dark Mode Closure

- **Objective:** Verify existing Dark Mode (`D-040`), audit Dark/Light contrast tokens for upcoming Phase 1B components, and finalize `Home` (`Today's Tasks` + `Undated Tasks`) design alignment (`D-047`, `TD-UI-001`).
- **Included `FR-EXT`:** `FR-EXT-007` (Dark Mode portion).
- **Prerequisites:** `D-040`, `D-047`.
- **DB / Migration:** None.
- **Repository / Service / API:** None.
- **Frontend:** Reuse existing `ThemeProvider.tsx`, `SettingsView.tsx`, `layout.tsx`, and `globals.css`; add only non-green semantic badge tokens if needed for Phase 1B project/tag pills.
- **Tests:** Theme/period contrast check; zero-dependency `NODE_V8_COVERAGE` baseline check (`PO-1B-EDGE-08`).
- **Security:** None (client preference `localStorage` only, no PII).
- **Deliverables:** Verified token base, updated `PHASES.md` / `TECHNICAL_DEBT.md` (`TD-DOC-004` closed).
- **Definition of Done:** `lint`, `typecheck`, `test` pass; zero duplicated dark-mode logic.
- **Estimated Complexity:** **Low**

---

### `WP-1B-02`: Soft-Delete Foundation, Trash & Undo

- **Objective:** Replace hard-delete with soft-delete (`deleted_at`), add Trash view (`30`-day retention per `D-049`), Restore API, Undo toast, and safe permanent single-task delete.
- **Included `FR-EXT`:** `FR-EXT-005`.
- **Prerequisites:** `D-049`.
- **DB & Migration:** Add `tasks.deleted_at timestamptz null` + composite indexes `(user_id, deleted_at, completed)`, `(user_id, deleted_at, due_date)`, `(user_id, deleted_at)` in `src/db/schema.ts` -> `npm.cmd run db:generate` -> migrate both `planora_dev` and `planora_test`.
- **Repository & Service:** Enforce `isNull(tasks.deletedAt)` in all active `taskRepository` queries; add `softDelete`, `listTrash`, `restore` (enforcing `30`-day window), `hardDelete`, `purgeExpiredTrash`; expose in `taskService`.
- **API:** Update `DELETE /api/tasks/:id` to soft-delete (`204`); add `GET /api/trash`, `POST /api/tasks/:id/restore`, `DELETE /api/trash/:id`. (Permanent `DELETE /api/trash` Empty-All deferred to Phase 6 per `D-048`.)
- **Frontend:** Add `Trash` nav view (responsive `360px` nav update), `TrashView.tsx`, transient Undo toast banner, updated `ConfirmDialog` copy for Trash vs Permanent Delete.
- **Tests:** Unit (`task.service.test.ts`), Integration (`task.repository.test.ts`, `tasks-api.test.ts` including restore, 2-user isolation, concurrent restore/delete, lazy expiry).
- **Security:** Trashed items invisible via `GET /api/tasks/:id` (`404`); foreign restore/purge returns `404`.
- **Deliverables:** Migration `0001_*`, updated repo/service/API/UI, passing tests, updated `docs/API.md`.
- **Definition of Done:** All existing Phase 1 CRUD tests pass; soft-delete -> 404 -> restore -> visible works end-to-end; zero horizontal overflow at `360px`.
- **Estimated Complexity:** **Medium**

---

### `WP-1B-03`: Projects & Tags Organization

- **Objective:** Add user-owned Projects (1:N) and reusable Tags (M:N) with filtering, management UI, and cross-user ownership guards (`D-045`; no separate Categories).
- **Included `FR-EXT`:** `FR-EXT-001`.
- **Prerequisites:** `WP-1B-02` (active task filtering), `D-045`, `PO-1B-EDGE-07` (`MAX_TAGS_PER_TASK`).
- **DB & Migration:** Create `projects`, `tags`, `task_tags` tables + `tasks.project_id` FK (`ON DELETE SET NULL`) + unique `(user_id, lower(name))` indexes -> generate & apply migration to dev + test.
- **Repository & Service:** `project.repository.ts`, `tag.repository.ts`, `project.service.ts`, `tag.service.ts`; extend `task.repository.ts` & `task.service.ts` with transactional project/tag validation, batched DTO hydration, and `projectId`/`tagId` filters.
- **API:** `GET/POST /api/projects`, `PATCH/DELETE /api/projects/:id`, `GET/POST /api/tags`, `PATCH/DELETE /api/tags/:id`; extend `/api/tasks*` query & body schemas.
- **Frontend:** Sidebar Project list + Project/Tag manager dialog, `QuickAddCard` & `TaskFormDialog` pickers, `TaskFilters` project/tag filters, `TaskItem` badges (palette-compliant, no green).
- **Tests:** Schema unit tests, service unit tests (`ConflictError` on duplicate names, `NotFoundError` on foreign IDs), integration tests on `planora_test` (2-user cross-linking IDOR rejection, project delete unassigns tasks, batched list `< 300ms` p95).
- **Security:** Transactional ownership verification on `projectId` and every `tagIds[]` element before DB write.
- **Deliverables:** Schema/migration, repos, services, API routes, UI, tests, `docs/API.md`.
- **Definition of Done:** CRUD + filtering + 2-user isolation pass; deleting project preserves tasks; deleting tag preserves tasks.
- **Estimated Complexity:** **Medium**

---

### `WP-1B-04`: Subtasks & Checklists

- **Status:** Implemented, verified, committed, and pushed (`ff0e6cf`, `2026-12-17`).
- **Objective:** Add flat 1-level checklists (`task_subtasks`) per task with ordering, progress summary, automatic parent completion when all subtasks complete (`D-046`), and Trash/restore preservation. _(Parallelizable with `WP-1B-03` after `WP-1B-02`.)_
- **Included `FR-EXT`:** `FR-EXT-002`.
- **Prerequisites:** `WP-1B-02`, `D-046`, `PO-1B-EDGE-05` (manual parent-complete & reopen edge semantics).
- **DB & Migration:** Create `task_subtasks` (`depth = 1`, no `parent_task_id`) + index -> generate & apply migration.
- **Repository & Service:** `subtask.repository.ts`, `subtask.service.ts`; extend `taskService` DTOs with `subtaskSummary: { total, completed }` via single SQL aggregate query; automatically complete parent transactionally (`NFR-REL-002`) when all subtasks become completed (`D-046`), while allowing manual parent completion independently and keeping parent completed if a subtask is later reopened (`PO-1B-EDGE-05`). Enforce `50` subtasks/task (`PO-1B-EDGE-07`).
- **API:** `GET/POST /api/tasks/:id/subtasks`, `PATCH/DELETE /api/tasks/:id/subtasks/:subtaskId` _(manual `POST .../reorder` deferred for Lean V1 per [WP_1B_04_IMPLEMENTATION_PLAN.md](WP_1B_04_IMPLEMENTATION_PLAN.md) §2.3)_.
- **Frontend:** Subtask progress pill on `TaskItem.tsx`, inline checklist editor in `TaskFormDialog.tsx` / expandable task row with deterministic ordering (no drag-and-drop).
- **Tests:** Unit (`subtask.schema.test.ts`, `subtask.service.test.ts`), integration (2-user isolation, trashed parent rejection, concurrent `Promise.all` completion consistency, 30-day purge & cascade on permanent delete).
- **Security:** Reject mutations on trashed or foreign parent tasks (`404`); lock parent row with `SELECT ... FOR UPDATE` inside transactions.
- **Deliverables:** Schema/migration, subtask repo/service/API/UI, tests, `docs/API.md`.
- **Definition of Done:** Subtask CRUD + deterministic ordering + parent summary + isolation pass; trashing & restoring parent preserves subtasks.
- **Estimated Complexity:** **Medium**

---

### `WP-1B-05`: Today & Upcoming Time-Aware Views

- **Status:** Implemented, verified, committed, and pushed (`d12fb0e`, `2026-12-17`). Plans approved with `PO-1B-05-01` & `PO-1B-05-02` in [WP_1B_05_IMPLEMENTATION_PLAN.md](WP_1B_05_IMPLEMENTATION_PLAN.md).
- **Objective:** Implement `APP_TIMEZONE`-accurate Today (on Home + Overdue handling) with a separate `Undated Tasks` section (`D-047`), Upcoming grouped view, and fix date-filter timezone alignment.
- **Included `FR-EXT`:** `FR-EXT-003`.
- **Prerequisites:** `WP-1B-02`, `D-047`. (Integrates cleanly with `WP-1B-03` & `WP-1B-04` badges if already present.)
- **DB & Migration:** None (uses `(user_id, deleted_at, due_date)` index from `WP-1B-02`).
- **Repository & Service:** Extend `src/lib/dates.ts` (`getZonedDayBounds`, DST-safe calendar day stepping); add `taskService.getToday` & `taskService.getUpcoming`; fix `PlanoraWorkspace.tsx` `dueAfter`/`dueBefore` local-timezone conversion.
- **API:** `GET /api/tasks/today` (returns `{ overdue, today, undated }` or supports `view=today`) & `GET /api/tasks/upcoming`.
- **Frontend:** Home renders **Today's Tasks** + separate **Undated Tasks** section (`D-047`); dedicated **Upcoming** view (day-grouped headers, quick reschedule to Today/Tomorrow).
- **Tests:** Unit (`dates-period.test.ts` DST spring-forward/fall-back & `23:59`/`00:00` boundaries in `Asia/Kolkata` and `America/New_York`); integration (correct bucketing, excludes trashed/undated tasks, `< 300ms` p95).
- **Security:** Server computes `APP_TIMEZONE` boundaries from server clock (`nowUtc()`), ignoring client clock spoofing.
- **Deliverables:** Date helpers, service/API endpoints, Today & Upcoming UI, tests, `docs/API.md`.
- **Definition of Done:** All timezone & DST boundary tests pass; Today & Upcoming exclude trashed/undated tasks; responsive `360px`–`1440px`.
- **Estimated Complexity:** **Low / Medium**

---

### `WP-1B-06`: Bulk Select, Complete & Safe Bulk Move-to-Trash

- **Status:** Committed & pushed (`520ee7f`, `PO-1B-06-01` & `PO-1B-06-02`) per [WP_1B_06_IMPLEMENTATION_PLAN.md](WP_1B_06_IMPLEMENTATION_PLAN.md) — **Product Owner ACCEPTED (`2026-12-17`)** (_"Accept `WP-1B-06` with the documented limitations and benchmark notes retained"_; `5/5` bulk integration tests with `< 300ms` direct route-handler timings excluding external HTTP TCP latency, `7/7` fresh post-commit Chrome smoke test steps, `149/149` HTTP requests, `0` console/hydration errors; pre-existing `WP-1B-03` `projects-tags-api.test.ts` contention note and `TD-TEST-001`/`002` retained).
- **Objective:** Enable multi-select task operations (Bulk Complete and Bulk Move-to-Trash only per `D-048`; permanent bulk deletion remains deferred to Phase 6).
- **Included `FR-EXT`:** `FR-EXT-004`.
- **Prerequisites:** `WP-1B-02` (`FR-EXT-005` Trash), `D-048`, `PO-1B-EDGE-07` (`MAX_BULK_BATCH`), `PO-1B-06-01`, `PO-1B-06-02`.
- **DB & Migration:** None (uses `WP-1B-02` `deleted_at`).
- **Repository & Service:** `taskRepository.completeMany`, `softDeleteMany`, and `restoreMany` inside `db.transaction` verifying sorted-lock ownership before updating (`NFR-REL-002`).
- **API:** `POST /api/tasks/bulk-complete`, `POST /api/tasks/bulk-trash`, `POST /api/tasks/bulk-restore` (`1..100` UUID limit validated by Zod). Permanent `bulk-delete` is NOT implemented in Phase 1B (`D-048`, `FR-SAFE-001`).
- **Frontend:** Multi-select mode toggle & checkboxes on `TaskItem.tsx`, sticky bulk toolbar, `ConfirmDialog` listing item count and sample titles before Bulk Move-to-Trash, SWR revalidation.
- **Tests:** Unit (batch bounds, deduplication, atomic rollback on partial foreign IDs), integration (2-user atomic rejection `404` with zero side effects, idempotent bulk complete).
- **Security:** All-or-nothing ownership check prevents partial cross-user oracle; batch size cap prevents DoS; no unconfirmed permanent bulk deletion (`FR-SAFE-001`).
- **Deliverables:** Bulk Zod schemas, transactional repo/service methods, bulk API routes, selection UI, tests, `docs/API.md`.
- **Definition of Done:** Bulk complete & bulk trash work atomically with Undo/Trash recovery; mixed-ownership payload mutates 0 rows; permanent bulk delete remains deferred to Phase 6.
- **Estimated Complexity:** **Medium**

---

### `WP-1B-07`: Recurring Tasks Engine

- **Status:** **IMPLEMENTED & PRODUCT OWNER ACCEPTED (`2026-12-18`)** (Reconciled with `PO-1B-07-08-DEC-01`–`06` in [WP_1B_07_08_COMBINED_IMPLEMENTATION_PLAN.md](WP_1B_07_08_COMBINED_IMPLEMENTATION_PLAN.md); migration `drizzle/0004_flashy_karnak.sql` applied to `planora_test` & `planora_dev`; `87.58%` line coverage across `26` files / `125` tests, `< 300ms` direct-handler complete+spawn benchmark on `50 subtasks` + `20 tags`, live Chrome verification complete with documented `evaluate_script` permission-rule and modal vertical-scroll notes; `WP-1B-08` & Phase 6 remain untouched).
- **Objective:** Implement recurrence rules, timezone-safe next-occurrence calculation preserving canonical local wall-clock time (`PO-1B-07-08-DEC-03`), transactional duplicate-free next-on-completion spawning (`D-050`, single, subtask auto-complete & `bulk-complete` per `PO-1B-07-08-DEC-02`), skip, series edit/stop, Occurrence Trash advancing future occurrences vs Entire Series Trash (`PO-1B-07-08-DEC-06`), atomic Immediate Bulk Undo (`PO-1B-07-08-DEC-06`), and standalone/paused later manual Restore (`PO-1B-07-08-DEC-04`, `PO-1B-07-08-DEC-06`).
- **Included `FR-EXT`:** `FR-EXT-006`.
- **Prerequisites:** `WP-1B-02`, `WP-1B-03`, `WP-1B-04`, `WP-1B-05`, `WP-1B-06`, `D-050`, `PO-1B-EDGE-01`..`04`, `PO-1B-07-08-DEC-02`..`04`, `PO-1B-07-08-DEC-06`.
- **DB & Migration:** `recurrence_frequency` enum, `recurrence_rules` table, `tasks.recurrence_rule_id` + `tasks.occurrence_index` + `tasks.occurrence_status` + `UNIQUE (recurrence_rule_id, occurrence_index)` partial index.
- **Repository & Service:** `src/lib/recurrence.ts` pure calculator; `recurrence.repository.ts`, `recurrence.service.ts`; transactional `spawnNextOccurrenceTx()` across single `complete`, `bulk-complete`, `skipOccurrence`, `softDelete`/`softDeleteMany` (`'occurrence'` scope), and final-subtask parent auto-complete (`D-046`).
- **API:** `POST/PATCH/DELETE /api/recurrences` (or `/api/recurrences/:id`), `POST /api/tasks/:id/skip`, recurrence & scope fields on `POST/PATCH/DELETE /api/tasks` and `/api/tasks/bulk-*`.
- **Frontend:** Simple recurrence selector in `TaskFormDialog.tsx` (`None`, `Daily`, `Weekly` weekdays, `Monthly`, `Custom every N days`, plus simple `Ends: Never / On date / After N times` — no advanced rule builder), `"This occurrence vs. Future series"` edit prompt (`PO-1B-EDGE-03`), `"This occurrence vs. Stop series"` trash prompt (`PO-1B-EDGE-02`, `PO-1B-07-08-DEC-06`), scope-aware Bulk `UndoToast`, repeat badge & `"Skip"` action on `TaskItem.tsx`. Clone subtasks unchecked on next occurrence (`PO-1B-EDGE-04`).
- **Tests:** Unit (month-end 31st clamping, leap year, DST wall-clock preservation, `maxOccurrences`/`endsAt`), integration (concurrent double-complete creates **exactly 1** next occurrence, 2-user isolation, skip advances cleanly, occurrence Trash advances future occurrences while series Trash stops rule + Immediate Bulk Undo reverses atomically + later manual Restore keeps recurrence inactive).
- **Security:** DB unique constraint + transaction prevents duplicate-task amplification; `interval` / `maxOccurrences` bounds enforced via Zod.
- **Deliverables:** Migration, pure recurrence engine, repo/service/API/UI, concurrency tests, `docs/API.md`.
- **Definition of Done:** Daily/Weekly/Monthly/Custom rules generate accurately; concurrent `complete` never duplicates; skip & series-stop work cleanly.
- **Estimated Complexity:** **High**

---

### `WP-1B-08`: Calendar View (`FR-EXT-007` — Kanban Excluded)

- **Status:** **IMPLEMENTED & PRODUCT OWNER ACCEPTED (`2026-12-18`)** (Approved plan & `PO-1B-07-08-DEC-01` / `DEC-05` implemented across [dates.ts](../src/lib/dates.ts), [task.schema.ts](../src/validation/task.schema.ts), [task-client.ts](../src/components/tasks/task-client.ts), [CalendarView.tsx](../src/components/tasks/CalendarView.tsx), [TaskFormDialog.tsx](../src/components/tasks/TaskFormDialog.tsx), [PlanoraWorkspace.tsx](../src/components/tasks/PlanoraWorkspace.tsx); `0` schema migrations; `86.96%` line coverage across `28` files / `132` tests; `1,000`-task 42-day Calendar benchmark `21.0ms` min / `22.9ms` median / `35.0ms` max standalone & `31.6ms`–`45.3ms` under sequential `test:coverage`; final `14/14` Chrome Product Owner acceptance audit PASS; `TD-TEST-003` and `TD-UI-003` documented in [TECHNICAL_DEBT.md](TECHNICAL_DEBT.md)).
- **Objective:** Deliver the approved Calendar task view (`D-051`; Kanban explicitly excluded) displaying materialized-only, scheduled-only tasks (`PO-1B-07-08-DEC-01`, `PO-1B-07-08-DEC-05`) integrated with existing filters, projects/tags, `grid-cols-4` (`4 + 3`) mobile navigation, and verified Light/Dark themes (`D-040`).
- **Included `FR-EXT`:** `FR-EXT-007` (Calendar View).
- **Prerequisites:** `WP-1B-01`, `WP-1B-02`, `WP-1B-03`, `WP-1B-05`, `WP-1B-07`, `D-051`, `PO-1B-EDGE-06`, `PO-1B-07-08-DEC-01`, `PO-1B-07-08-DEC-05`.
- **DB & Migration:** None (reuses `tasks.due_date`).
- **Repository & Service:** Uses `APP_TIMEZONE` date-range queries via `taskService.list`.
- **API:** Reuses `GET /api/tasks?dueAfter=...&dueBefore=...` with project/tag/priority/status filters.
- **Frontend:** `CalendarView.tsx` (Month and Week views + simple mobile Agenda view at `360px`, materialized & scheduled tasks only — no projected previews, no Unscheduled drawer, `APP_TIMEZONE` today highlight, click-to-open/reschedule via `TaskFormDialog` — **no drag-and-drop** per lean V1 scope and `PO-1B-EDGE-06`). Zero `backdrop-blur`, zero green accents, full Light/Dark contrast across all 4 periods (`D-040`).
- **Tests:** Unit (date-grid & DST helpers), integration (range queries + project/tag filter + 2-user isolation), Chrome responsive (`360px`–`1440px`) + keyboard A11y audit.
- **Security:** `user_id` scoped queries, bounded 6-week grid window, no `dangerouslySetInnerHTML`.
- **Deliverables:** `CalendarView.tsx`, tests, `docs/API.md` & `docs/PHASES.md` updates.
- **Definition of Done:** Calendar view renders accurately across all themes/periods/viewports (`360px`–`1440px`), keyboard navigable, all checks pass.
- **Estimated Complexity:** **Medium**

---

## 6. Measurable Acceptance Criteria (`AC-1B-001` to `AC-1B-024`)

_(Note: SRS defines `NFR-PERF-001` `< 300ms` p95 up to 1,000 tasks and `NFR-MAINT-002` `>= 80%` service line coverage. Extension-specific V1 bounds are recorded in `PO-1B-EDGE-07`: `100` bulk batch max, `20` tags/task, `50` subtasks/task, `14`-day Upcoming default.)_

| AC ID       | Criterion (Measurable / Testable)                                                                                                                                                                                                                                                                                                          | `FR-EXT`                   | WP                     | Layer(s)                                    | Verification Test                                               |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------- | ---------------------- | ------------------------------------------- | --------------------------------------------------------------- |
| `AC-1B-001` | Creating a Project or Tag with a valid name returns `201`; duplicate case-insensitive name for the same user returns `409 CONFLICT`; another user may create the same name.                                                                                                                                                                | `FR-EXT-001`               | `WP-1B-03`             | Validation, Repo, Service, API              | `project.service.test.ts`, `projects-api.test.ts`               |
| `AC-1B-002` | Creating/updating a task with a `projectId` or `tagIds` owned by another user fails atomically with `404 NOT_FOUND` and writes 0 rows (`tasks` & `task_tags`).                                                                                                                                                                             | `FR-EXT-001`               | `WP-1B-03`             | Service, Repo, API                          | Integration 2-user isolation test (`planora_test`)              |
| `AC-1B-003` | Deleting a Project sets `tasks.project_id = NULL` on its tasks without deleting them; deleting a Tag removes `task_tags` rows without deleting tasks.                                                                                                                                                                                      | `FR-EXT-001`               | `WP-1B-03`             | Repo, Service, API                          | Integration cascade/unassign test                               |
| `AC-1B-004` | Filtering `GET /api/tasks` by `projectId` or `tagId` returns only matching, active (`deleted_at IS NULL`), user-owned tasks within `< 300ms` p95 on 1,000 tasks (`NFR-PERF-001`).                                                                                                                                                          | `FR-EXT-001`               | `WP-1B-03`             | Repo, API                                   | Integration query + seeded 1,000-task latency test              |
| `AC-1B-005` | Adding, toggling, renaming, and deleting a flat subtask (`depth = 1`, max `50`/task) succeeds for the task owner; completing the final pending subtask auto-completes the parent inside the same transaction (`D-046`); manual parent completion works independently and reopening a subtask does NOT reopen the parent (`PO-1B-EDGE-05`). | `FR-EXT-002`               | `WP-1B-04`             | Validation, Service, Repo, API              | `subtask.service.test.ts`, `subtasks-api.test.ts`               |
| `AC-1B-006` | _(Deferred for Lean V1 per [WP_1B_04_IMPLEMENTATION_PLAN.md](WP_1B_04_IMPLEMENTATION_PLAN.md) §2.3)_ Deterministic `position ASC, created_at ASC, id ASC` ordering applies on subtask creation/listing; manual reorder endpoint/UI deferred.                                                                                               | `FR-EXT-002`               | `WP-1B-04`             | Service, Repo                               | Integration ordering test (`planora_test`)                      |
| `AC-1B-007` | Subtasks on a soft-deleted task reject mutations (`404`), remain preserved while in Trash, and reappear intact upon task restore; permanent delete cascades them.                                                                                                                                                                          | `FR-EXT-002`, `FR-EXT-005` | `WP-1B-04`             | Repo, Service                               | Integration Trash + Subtask lifecycle test                      |
| `AC-1B-008` | Home view renders `Overdue` (`< startOfToday`), `Today's Tasks` (`[startOfToday, startOfTomorrow)` in `APP_TIMEZONE`, pending before completed at bottom per `PO-1B-05-01`), and a separate `Undated Tasks` section (`dueDate = null`, `D-047`).                                                                                           | `FR-EXT-003`               | `WP-1B-05`             | `lib/dates`, Service, Repo, UI              | `dates-period.test.ts`, integration Today/Home query test       |
| `AC-1B-009` | Date boundary helpers accurately resolve `23:59:59` vs `00:00:00` in `APP_TIMEZONE` and across 23h/25h DST transitions without ±1h drift.                                                                                                                                                                                                  | `FR-EXT-003`               | `WP-1B-05`             | `lib/dates`                                 | Unit DST boundary test (`Asia/Kolkata`, `America/New_York`)     |
| `AC-1B-010` | `Upcoming` view groups future tasks across a fixed `14`-day inclusive horizon (`Day +1`–`Day +14`, `PO-1B-EDGE-07`) by local date in `APP_TIMEZONE`; completed tasks are hidden by default with a `"Show completed"` toggle bounded to the same 14-day window (`PO-1B-05-02`).                                                             | `FR-EXT-003`               | `WP-1B-05`             | Service, Repo, UI                           | Unit + Integration Upcoming grouping & boundary test            |
| `AC-1B-011` | `POST /api/tasks/bulk-complete` marks all owned active tasks completed atomically (`200`), remains idempotent on repeat calls, and rejects empty or `> 100` task payloads (`PO-1B-EDGE-07`) with `400`.                                                                                                                                    | `FR-EXT-004`               | `WP-1B-06`             | Validation, Service, Repo, API              | Unit schema/service + Integration bulk-complete test            |
| `AC-1B-012` | Bulk Complete or Bulk Move-to-Trash containing even 1 foreign or non-existent task ID rolls back the entire transaction (`404 NOT_FOUND`) with 0 tasks modified.                                                                                                                                                                           | `FR-EXT-004`               | `WP-1B-06`             | Service, Repo, API                          | Integration mixed-ownership rollback test                       |
| `AC-1B-013` | Permanent multi-task hard-delete (`bulk-delete` / Empty Trash) is absent from Phase 1B and deferred to Phase 6 `pending_actions` confirmation (`D-048`, `FR-SAFE-001`).                                                                                                                                                                    | `FR-EXT-004`               | `WP-1B-06`             | API, Service, Safety                        | Route audit + negative security test                            |
| `AC-1B-014` | `DELETE /api/tasks/:id` soft-deletes (`deleted_at` set), returns `204`, hides the task from `/api/tasks*` (`GET :id` -> `404`), and surfaces it in `GET /api/trash` with 30-day retention (`D-049`).                                                                                                                                       | `FR-EXT-005`               | `WP-1B-02`             | Repo, Service, API                          | `tasks-api.test.ts` regression + Trash integration test         |
| `AC-1B-015` | `POST /api/tasks/:id/restore` restores a trashed task (within 30 days) with its tags and subtasks; tasks past 30 days fail with `404`; concurrent restore + permanent delete resolves deterministically without 500 errors.                                                                                                                | `FR-EXT-005`               | `WP-1B-02`             | Repo, Service, API                          | Integration restore + boundary + `Promise.all` concurrency test |
| `AC-1B-016` | `DELETE /api/trash/:id` permanently deletes only a trashed, user-owned task (`204`); attempting to permanently delete an active or foreign task returns `404` or `409`.                                                                                                                                                                    | `FR-EXT-005`               | `WP-1B-02`             | Service, API                                | Integration Trash delete & isolation test                       |
| `AC-1B-017` | Creating a recurring task validates pattern/interval/end bounds and generates occurrence #1; completing it spawns occurrence #2 (using `max(dueDate, now)` if missed, `PO-1B-EDGE-01`, and cloning subtasks unchecked, `PO-1B-EDGE-04`) inside the same DB transaction (`D-050`, `NFR-REL-002`).                                           | `FR-EXT-006`               | `WP-1B-07`             | Validation, `lib/recurrence`, Service, Repo | `recurrence.test.ts` + integration recurrence lifecycle         |
| `AC-1B-018` | Calling `POST /api/tasks/:id/complete` twice sequentially or concurrently (`Promise.all`) on a recurring task produces **at most one** next occurrence (`UNIQUE (recurrence_rule_id, occurrence_index)`).                                                                                                                                  | `FR-EXT-006`               | `WP-1B-07`             | DB, Service, Repo, API                      | Integration concurrent double-complete test                     |
| `AC-1B-019` | Monthly day-of-month clamping (e.g., 31st across Feb/Apr) and DST local `HH:mm` preservation calculate exact expected UTC timestamps; `endsAt` / `maxOccurrences` stop spawning cleanly.                                                                                                                                                   | `FR-EXT-006`               | `WP-1B-07`             | `lib/recurrence`                            | Unit recurrence calendar & DST test suite                       |
| `AC-1B-020` | Skipping an occurrence (`POST /api/tasks/:id/skip`) advances to the next occurrence without marking the skipped row completed; stopping a series prevents future spawns.                                                                                                                                                                   | `FR-EXT-006`               | `WP-1B-07`             | Service, Repo, API                          | Integration skip & stop-series test                             |
| `AC-1B-021` | Approved Calendar view (`D-051`, Month/Week + mobile Agenda, no Kanban, no drag-and-drop) accurately displays active tasks in `APP_TIMEZONE`, supports project/tag filters, persists date reschedules via `TaskFormDialog` -> `/api/tasks*`, and enforces `user_id` isolation.                                                             | `FR-EXT-007`               | `WP-1B-08`             | API, Service, UI                            | Integration API + live Chrome interaction audit                 |
| `AC-1B-022` | Existing Dark, Light, and System themes (`D-028`, `D-029`, `D-040`) are reused and render readable WCAG AA contrast with zero `backdrop-blur` and zero green accents across all Phase 1B views and all 4 sky periods.                                                                                                                      | `FR-EXT-007`               | `WP-1B-01`, `WP-1B-08` | CSS tokens, UI components                   | Chrome DevTools theme × 4-period visual & contrast audit        |
| `AC-1B-023` | All new Phase 1B views, dialogs, multi-select bars, and Trash/Calendar controls have `>= 44×44px` touch targets, keyboard navigation, visible `:focus-visible`, and 0 horizontal overflow at `360px`–`1440px` (`FR-UI-007`, `NFR-A11Y-001`).                                                                                               | All `FR-EXT`               | `WP-1B-02`..`08`       | UI Components                               | Chrome responsive (`360/768/1024/1440px`) & keyboard audit      |
| `AC-1B-024` | All Phase 1 regression tests pass, measurable automated test coverage meets `>= 80%` (line coverage per `NFR-MAINT-002` & `PO-1B-COV-01`; `TD-TEST-002` must be closed), and `lint`, `typecheck`, `test`, `test:integration`, `build` pass with zero network/model calls (`NFR-TEST-001`, `NFR-MAINT-001`).                                | All `FR-EXT`               | All WPs                | Repo-wide                                   | CI/local verification suite + `@vitest/coverage-v8` gate        |

---

## 7. Non-Functional Requirements & Security Traceability

| Requirement                                      | Phase 1B Enforcement Strategy                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `NFR-PERF-001` (`< 300ms` p95 up to 1,000 tasks) | Composite indexes `(user_id, deleted_at, completed)`, `(user_id, deleted_at, due_date)`, `(user_id, project_id)`; batched tag & subtask SQL aggregation (no N+1 queries); bounded Calendar/Bulk payloads; add 1,000-task benchmark test (`TD-TEST-003`).                                                                                                                       |
| `NFR-REL-002` (Atomic multi-write operations)    | Wrap task+tags writes, subtask reordering, bulk operations, and recurring completion+next-occurrence spawn in `db.transaction(async (tx) => ...)`.                                                                                                                                                                                                                             |
| `NFR-SEC-001` & `SECURITY.md`                    | Every query/mutation filters by server-derived `getCurrentUserId()` (`T2`, `T3`); `404` on missing or foreign IDs (never leak existence); Zod validation on all inputs (`T10`); Drizzle parameterized queries only (`T8`); plain-text rendering / no `dangerouslySetInnerHTML` on user content (`T9`); generic `INTERNAL` error responses (`T7`); zero secrets in logs (`T6`). |
| `NFR-MAINT-001`                                  | Pass `prettier --check`, `eslint .` (including `no-restricted-imports`), `tsc --noEmit`, `vitest` unit & integration, and `next build` at each WP closure.                                                                                                                                                                                                                     |
| `NFR-MAINT-002` (`>= 80%` measurable coverage)   | Unit tests for every service/domain module (`taskService`, `projectService`, `tagService`, `subtaskService`, `recurrenceService`); enforce `>= 80%` measurable automated test coverage (line coverage per `PO-1B-COV-01`, `AC-1B-024`) via `@vitest/coverage-v8` upon separate PO dependency authorization (`TD-TEST-002` stays open until verified).                          |
| `NFR-TEST-001`                                   | Zero network or LLM calls in `unit` / `integration` tests; deterministic clock injection (`now` parameter) for Today/Upcoming/Recurrence/Trash expiry tests.                                                                                                                                                                                                                   |
| `NFR-PORT-001`                                   | Pure Node/Intl timezone math (`APP_TIMEZONE`) + PostgreSQL `timestamptz`; works identically on Windows, macOS, Linux without Docker.                                                                                                                                                                                                                                           |
| `NFR-I18N-001`                                   | UI strings in English; all DB timestamps UTC `timestamptz`; all user-facing dates/ranges formatted and bucketed in `APP_TIMEZONE`.                                                                                                                                                                                                                                             |
| `NFR-A11Y-001`                                   | Keyboard-operable checklist, multi-select, Undo toast, Calendar/Kanban move controls; `aria-live` status updates; `>= 44px` mobile targets; `prefers-reduced-motion` compliance.                                                                                                                                                                                               |

---

## 8. Explicit Phase 1B Exclusions

In strict compliance with `SRS.md` §§12 & 14, `PHASES.md`, and `AGENTS.md`, the following are **excluded** from Phase 1B:

- **Phase 2:** Vercel AI SDK, Google Gemini provider/model factory, streaming `/api/chat`, multi-model fallback, ₹25 AI budget / `usage_records`.
- **Phase 3:** `src/agent/*`, agent loop, `scripts/agent-cli.ts`, and any agent tools (`createTask`, `updateTask`, etc.). **No new agent tools for projects, tags, subtasks, trash, bulk ops, or recurrence may be added in Phase 1B.** _(Note: Adding Phase 1B data fields creates a documented future-phase update requirement in `SRS.md` §4.9 for Phase 3 tool schemas/descriptions when Phase 3 begins.)_
- **Phase 4:** Split `TasksPanel + ChatPanel`, `useChat`, `ToolCallCard`. _(Note: `@testing-library/react`, `@testing-library/jest-dom`, and `jsdom` remain deferred to Phase 4 unless PO explicitly approves adding them earlier.)_
- **Phase 5:** `conversations` & `messages` tables, `ConversationService`, sidebar conversation history.
- **Phase 6:** `pending_actions` (permanent bulk deletion / Empty Trash deferred per `D-048`), `tool_call_logs`, `TracePanel`, `EVALS.md`.
- **Phase 7:** Browser Speech Recognition / Synthesis (`VoiceButton`).
- **Phase 8:** Authentication / real sessions (`getCurrentUserId()` stays `'local-user'`), deployment, external cron/background job workers (no scheduled Trash purge or scheduled recurrence daemon in v1).

---

## 9. Risk Register & Migration Rollback Strategy

### 9.1 Risk Register

| Risk ID      | Description                                                                                                                                    | Likelihood | Impact | Mitigation                                                                                                                                                       | Dependencies                       | Owner / Decision-Maker        |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ----------------------------- |
| `RISK-1B-01` | **Destructive Bulk Delete Bypasses `FR-SAFE-001`:** Implementing permanent bulk delete before Phase 6 `pending_actions` violates safety rules. | Low        | High   | Mitigated via `D-048`: Phase 1B implements Bulk Complete + Bulk Move-to-Trash only; permanent bulk deletion stays deferred to Phase 6.                           | `WP-1B-02`, `WP-1B-06`, Phase 6    | Product Owner (`D-048`)       |
| `RISK-1B-02` | **Soft-Delete Query Leakage:** A query forgets `isNull(tasks.deletedAt)`, exposing trashed tasks in Home/Today/Stats/Calendar.                 | High       | Medium | Centralize active-task predicate in `task.repository.ts` helper (`activeTaskFilter(userId)`) + test every endpoint against trashed tasks.                        | `WP-1B-02`                         | Developer / QA                |
| `RISK-1B-03` | **Recurrence Duplicate Spawning:** Concurrent/retried `complete` calls spawn duplicate next occurrences.                                       | Medium     | High   | Atomic `UPDATE ... WHERE completed = false RETURNING *` inside transaction + `UNIQUE (recurrence_rule_id, occurrence_index)` DB constraint + `Promise.all` test. | `WP-1B-07`                         | Developer / Architect         |
| `RISK-1B-04` | **Timezone & DST Day-Boundary Drift:** Using `86_400_000ms` or `.000Z` strings shifts Today/Upcoming/Recurrence by 1 day or 1 hour.            | High       | Medium | Use `APP_TIMEZONE` calendar-part resolution in `src/lib/dates.ts` + fix existing `PlanoraWorkspace.tsx` `.000Z` filter strings + unit DST tests.                 | `WP-1B-05`, `WP-1B-07`             | Developer / QA                |
| `RISK-1B-05` | **Cross-User IDOR on Linked Entities:** User A attaches User B's `projectId`, `tagIds`, or `subtaskId`.                                        | Medium     | High   | Verify `user_id` ownership of every linked entity inside DB transaction; fail atomically with `404`; verify via 2-user integration tests.                        | `WP-1B-03`, `WP-1B-04`, `WP-1B-06` | Security Reviewer / Developer |
| `RISK-1B-06` | **N+1 Query Latency Degradation:** Fetching tags/subtasks per task breaks `NFR-PERF-001` (`< 300ms` p95 at 1,000 tasks).                       | Medium     | Medium | Batch-load tags (`inArray`) and aggregate subtask counts via SQL `GROUP BY`; benchmark on 1,000 seeded rows.                                                     | `WP-1B-03`, `WP-1B-04`             | Developer                     |
| `RISK-1B-07` | **Mobile `360px` Nav & Layout Overflow:** Adding `Upcoming`, `Trash`, `Calendar` overflows the 4-col mobile nav.                               | High       | Medium | Redesign mobile nav (e.g., scrollable pill strip or `"More"` sheet) while preserving `>= 44×44px` touch targets and testing at `360px`.                          | `WP-1B-02`, `05`, `08`             | Developer / UI Reviewer       |
| `RISK-1B-08` | **Scope Creep into Agent Tools / Phase 2+:** Building Phase 1B features delays AI agent phases or adds unapproved packages/tools.              | Medium     | Medium | Strictly gate WPs; zero AI/agent imports (`eslint.config.mjs`); PO selects only desired WPs or full Phase 1B explicitly.                                         | All WPs                            | Product Owner                 |
| `RISK-1B-09` | **Regression in Phase 1 CRUD Contract:** Soft delete breaks existing `DELETE -> 404` expectations or Home view behavior.                       | Low        | High   | Keep `DELETE /api/tasks/:id` returning `204` and `GET :id` returning `404` for trashed rows; run full Phase 1 test suite after every WP.                         | `WP-1B-02`, `WP-1B-05`             | QA Architect                  |

### 9.2 Database Migration & Rollback Strategy

> [!WARNING]
> **Non-Destructive Rollback Rule:** Drizzle Kit (`drizzle-kit migrate`) applies forward-only SQL migrations (`drizzle/*.sql`). Simply dropping a newly added column or table (`ALTER TABLE ... DROP COLUMN`, `DROP TABLE`) **permanently destroys user data** created after the migration (projects, tags, subtasks, recurrence rules, and trashed tasks). Never execute destructive SQL rollback on `planora_dev` without exporting data and obtaining explicit Product Owner approval.

1. **Before Every Phase 1B Migration:**
   - Verify generated SQL in `drizzle/000N_*.sql` is purely additive (`ADD COLUMN ... NULL`, `CREATE TABLE`, `CREATE INDEX`).
   - Back up `planora_dev` via `pg_dump` before applying schema changes.
   - Apply first to `planora_test` (`$env:DRIZZLE_TARGET='test'; npm.cmd run db:migrate`), run full integration tests, then apply to `planora_dev`.
2. **Per-Migration Rollback Plan:**
   - **`WP-1B-02` (`tasks.deleted_at` + indexes):**
     - _Code-level rollback (Safe, zero data loss):_ Revert application commit; existing `SELECT` queries ignore `deleted_at` (though trashed rows would become visible unless filtered—better to patch `WHERE deleted_at IS NULL` or export trashed rows first!).
     - _Schema rollback (Destructive if trashed tasks exist):_ Export rows where `deleted_at IS NOT NULL`, decide whether to restore or archive, then drop new indexes and `ALTER TABLE tasks DROP COLUMN deleted_at`.
   - **`WP-1B-03` (`projects`, `tags`, `task_tags`, `tasks.project_id`):**
     - _Code-level rollback:_ Revert app code; nullable `tasks.project_id` and extra tables remain harmlessly unused in DB.
     - _Schema rollback:_ Dump `projects`, `tags`, `task_tags`, drop `tasks.project_id` FK/column, then drop `task_tags`, `tags`, `projects`.
   - **`WP-1B-04` (`task_subtasks`):**
     - _Code-level rollback:_ Revert app code; `task_subtasks` sits unused with zero impact on `tasks`.
     - _Schema rollback:_ Dump `task_subtasks`, then `DROP TABLE task_subtasks`.
   - **`WP-1B-07` (`recurrence_rules`, `tasks.recurrence_rule_id` / `occurrence_index`):**
     - _Code-level rollback:_ Revert app code; existing generated task rows remain normal standalone tasks.
     - _Schema rollback:_ Dump `recurrence_rules`, drop unique index & FK columns on `tasks`, drop `recurrence_rules` and `recurrence_frequency` enum.
   - **`WP-1B-08` (Calendar View):**
     - _Rollback:_ Zero DB schema changes in `WP-1B-08`; pure code revert restores prior views with zero data impact.

---

## 10. Traceability Matrices

### 10.1 `FR-EXT` to Work-Package Traceability

| `FR-EXT` ID  | Extension Name                        | Work Package(s)                               | Key Deliverables                                                                                          |
| ------------ | ------------------------------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `FR-EXT-001` | Projects, categories and tags         | `WP-1B-03`                                    | `projects`, `tags`, `task_tags`, project/tag services, APIs, pickers, filters (no Categories per `D-045`) |
| `FR-EXT-002` | Subtasks and checklists               | `WP-1B-04`                                    | `task_subtasks` (flat 1-level), auto-complete parent (`D-046`), subtask service/APIs, checklist UI        |
| `FR-EXT-003` | Today and Upcoming views              | `WP-1B-05`                                    | Home `Today's Tasks` + separate `Undated Tasks` (`D-047`), Upcoming view, `APP_TIMEZONE` + DST helpers    |
| `FR-EXT-004` | Bulk select, complete and delete      | `WP-1B-06`                                    | Multi-select UI, `bulk-complete`, `bulk-trash` (permanent bulk delete deferred to Phase 6 per `D-048`)    |
| `FR-EXT-005` | Trash and undo (soft delete)          | `WP-1B-02`                                    | `deleted_at`, 30-day retention (`D-049`), Trash view, Undo toast, Restore & single delete APIs            |
| `FR-EXT-006` | Recurring tasks                       | `WP-1B-07`                                    | `recurrence_rules`, next-on-complete (`D-050`), atomic completion + unique index, skip/stop               |
| `FR-EXT-007` | Kanban or calendar view and dark mode | `WP-1B-01` (Dark mode), `WP-1B-08` (Calendar) | `D-040` verified Dark Mode reuse; Calendar view (`D-051`; Kanban excluded)                                |

### 10.2 Work-Package Dependency Matrix

| Work Package | Hard Prerequisites                                           | Optional / Soft Synergy              | Can Run in Parallel With                    |
| ------------ | ------------------------------------------------------------ | ------------------------------------ | ------------------------------------------- |
| `WP-1B-01`   | `D-040`, `D-047` (Approved)                                  | —                                    | `WP-1B-02`                                  |
| `WP-1B-02`   | `D-049` (Approved)                                           | `WP-1B-01`                           | `WP-1B-01`                                  |
| `WP-1B-03`   | `WP-1B-02`, `D-045`, `PO-1B-EDGE-07`                         | —                                    | `WP-1B-04` (coordinate migration numbering) |
| `WP-1B-04`   | `WP-1B-02`, `D-046`, `PO-1B-EDGE-05`                         | —                                    | `WP-1B-03` (coordinate migration numbering) |
| `WP-1B-05`   | `WP-1B-02`, `D-047`                                          | `WP-1B-03`, `WP-1B-04`               | `WP-1B-06`                                  |
| `WP-1B-06`   | `WP-1B-02`, `D-048`, `PO-1B-EDGE-07`                         | `WP-1B-07` (bulk recurring complete) | `WP-1B-05`                                  |
| `WP-1B-07`   | `WP-1B-02`, `WP-1B-05`, `D-050`, `PO-1B-EDGE-01`..`04`       | `WP-1B-03`, `WP-1B-04`               | —                                           |
| `WP-1B-08`   | `WP-1B-01`, `WP-1B-02`, `WP-1B-05`, `D-051`, `PO-1B-EDGE-06` | `WP-1B-03`, `WP-1B-07`               | `WP-1B-07`                                  |

### 10.3 NFR Coverage Matrix

| NFR ID          | Target / Rule                                                | Covered By WPs                           | Verification Method                                      |
| --------------- | ------------------------------------------------------------ | ---------------------------------------- | -------------------------------------------------------- |
| `NFR-PERF-001`  | `< 300ms` p95 (up to 1,000 tasks)                            | `WP-1B-02`, `03`, `04`, `05`, `06`, `08` | Seeded 1,000-task latency integration test               |
| `NFR-REL-002`   | Atomic multi-write operations                                | `WP-1B-03`, `04`, `06`, `07`             | Integration transaction rollback & concurrency tests     |
| `NFR-SEC-001`   | `SECURITY.md` T2, T3, T6–T10                                 | `WP-1B-02`–`08`                          | 2-user isolation tests, Zod negative tests, error checks |
| `NFR-MAINT-001` | Lint, typecheck, tests pass                                  | All WPs                                  | `eslint .`, `tsc --noEmit`, `vitest`, `next build`       |
| `NFR-MAINT-002` | `>= 80%` measurable automated line coverage (`PO-1B-COV-01`) | All backend WPs                          | Vitest `@vitest/coverage-v8` gate (`TD-TEST-002`)        |
| `NFR-TEST-001`  | No network / real model in default tests                     | All WPs                                  | Offline `npm.cmd run test` & `test:integration`          |
| `NFR-PORT-001`  | Windows, macOS, Linux                                        | All WPs                                  | Pure Node/Intl + PostgreSQL                              |
| `NFR-I18N-001`  | English UI, UTC storage, `APP_TIMEZONE`                      | `WP-1B-02`, `05`, `07`, `08`             | Unit timezone tests + UI inspection                      |
| `NFR-A11Y-001`  | Keyboard, focus, contrast, `44px` targets                    | All UI WPs                               | Chrome DevTools keyboard & contrast audit                |

---

## 11. Product Owner Decision Traceability, Edge Cases & Readiness Audit

### 11.1 Approved Core Product Decisions (`SRS.md` §15)

| SRS Decision ID | `FR-EXT`     | Approved Choice                                                                      | Plan Synchronization                                   |
| --------------- | ------------ | ------------------------------------------------------------------------------------ | ------------------------------------------------------ |
| `D-040`         | `FR-EXT-007` | `System`/`Light`/`Dark` manual theme override confirmed after verifying Phase 1 code | Reused in `WP-1B-01`, `WP-1B-08`; no rebuild           |
| `D-045`         | `FR-EXT-001` | Projects (1:N) + Tags (M:N); no separate Categories                                  | Reflected in §3.1, §4.C, `WP-1B-03`                    |
| `D-046`         | `FR-EXT-002` | Flat checklist (`depth = 1`); auto-complete parent when all subtasks complete        | Reflected in §3.2, §4.D, `WP-1B-04`, `AC-1B-005`       |
| `D-047`         | `FR-EXT-003` | Home shows today's due tasks + separate `Undated Tasks` section; Upcoming view       | Reflected in §3.3, §4.E, `WP-1B-05`, `AC-1B-008`       |
| `D-048`         | `FR-EXT-004` | Bulk Move-to-Trash only; permanent bulk deletion deferred to Phase 6                 | Reflected in §3.4, §4.B, `WP-1B-06`, `AC-1B-013`       |
| `D-049`         | `FR-EXT-005` | 30-day Trash retention                                                               | Reflected in §3.5, §4.F, `WP-1B-02`, `AC-1B-014`–`015` |
| `D-050`         | `FR-EXT-006` | Next-on-completion recurrence generation                                             | Reflected in §3.6, §4.G, `WP-1B-07`, `AC-1B-017`–`018` |
| `D-051`         | `FR-EXT-007` | Calendar view selected; Kanban excluded                                              | Reflected in §3.7, §4.H, `WP-1B-08`, `AC-1B-021`       |

### 11.2 Provisional V1 Implementation Defaults (`SRS.md` §15 — Recorded, No Longer Blocking)

| Default ID      | Topic                                                           | Provisional V1 Implementation Rule                                                                                                                                                            | Status                                                    |
| --------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `PO-1B-EDGE-01` | Missed recurring occurrence anchor (`FR-EXT-006`)               | Advance next due date from `max(dueDate, now)`.                                                                                                                                               | Provisional V1 Default (Preserved)                        |
| `PO-1B-EDGE-02` | Trashing a recurring task (`FR-EXT-006`)                        | Prompt `"This occurrence"` (default: soft-delete only selected occurrence, series stays active and future occurrences continue) vs. `"Stop series"` (stop series and trash applicable tasks). | Superseded / Refined by `PO-1B-07-08-DEC-06` (2026-12-17) |
| `PO-1B-EDGE-03` | Recurring edit scope (`FR-EXT-006`)                             | Simple `"This occurrence"` vs. `"Future series"` prompt in `TaskFormDialog`.                                                                                                                  | Provisional V1 Default (Preserved)                        |
| `PO-1B-EDGE-04` | Recurring subtask cloning (`FR-EXT-006`, `FR-EXT-002`)          | Clone recurring task subtasks into next occurrence, initially unchecked.                                                                                                                      | Provisional V1 Default (PO Approved 2026-12-16)           |
| `PO-1B-EDGE-05` | Manual parent complete & subtask reopen (`FR-EXT-002`, `D-046`) | Allow parent completion independently of incomplete subtasks; reopening a completed subtask does NOT automatically reopen the parent.                                                         | Provisional V1 Default (PO Approved 2026-12-16)           |
| `PO-1B-EDGE-06` | Calendar modes & Overdue on Today (`FR-EXT-007`, `FR-EXT-003`)  | Calendar supports Month and Week views + simple mobile Agenda view (no drag-and-drop); show overdue tasks in a separate Overdue section on Today.                                             | Provisional V1 Default (PO Approved 2026-12-16)           |
| `PO-1B-EDGE-07` | Operational numeric bounds (`FR-EXT-001`–`004`)                 | `100` tasks per bulk op, `20` tags per task, `50` subtasks per task, `14`-day Upcoming horizon.                                                                                               | Provisional V1 Default (PO Approved 2026-12-16)           |
| `PO-1B-EDGE-08` | Zero-dependency coverage verification (`NFR-MAINT-002`)         | Do not add `@vitest/coverage-v8`; verify `>= 80%` service coverage using Node `v24.19.0` `NODE_V8_COVERAGE` with Vitest and service branch/method inspection.                                 | Superseded by `PO-1B-COV-01` (2026-12-17)                 |

### 11.3 Phase 1B Completion Checklist (`2026-12-18` — All Work Packages Accepted)

- [x] Core PO decisions (`D-040`, `D-045`–`D-051`) and provisional V1 defaults (`PO-1B-EDGE-01`–`08`, `PO-1B-05-01`–`02`, `PO-1B-06-01`–`02`, `PO-1B-07-08-DEC-01`–`06`, `PO-1B-COV-01`) recorded in `SRS.md` §15 and `WP_1B_IMPLEMENTATION_PLAN.md`.
- [x] Approved Work Packages (`WP-1B-01` .. `WP-1B-08`) implemented in dependency order without violating `eslint.config.mjs` layer boundaries.
- [x] All Drizzle migrations (`0000`–`0004`) generated via `npm.cmd run db:generate` and applied to both `planora_dev` and `planora_test`.
- [x] `docs/ARCHITECTURE.md` and `docs/API.md` updated to reflect all approved schemas and endpoints.
- [x] All measurable Acceptance Criteria (`AC-1B-001` .. `AC-1B-024`, including `86.96% >= 80%` measurable automated test coverage per `PO-1B-COV-01` / `TD-TEST-002`) verified with passing unit, integration, and browser tests.
- [x] `npx.cmd prettier --check`, `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run test:coverage` (`unit` + `ui` + `agent` + sequential `integration`), and `npm.cmd run build` all pass.
- [x] Chrome visual/responsive/accessibility audit completed across `360px`, `768px`, `1024px`, `1440px`, `System`/`Light`/`Dark`, and `prefers-reduced-motion` (`14/14` final `WP-1B-08` acceptance checks PASS, 0 unexpected console/network errors).
- [x] `docs/PHASES.md`, `docs/TECHNICAL_DEBT.md`, `docs/REPO_MEMORY.md`, and `README.md` (including Versions table) updated, and clean Git checkpoint committed & pushed.

### 11.4 Final Implementation Readiness Audit

| Audit Criterion                               | Status   | Repository Evidence                                                                                                                                                                                                                                                                           |
| --------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Approved PO product decisions recorded        | **PASS** | `D-040`, `D-045`–`D-051` (`Confirmed`) and `PO-1B-EDGE-01`–`08` (`Provisional V1 Default`) recorded in [SRS.md §15](SRS.md#L1003-L1044). Phase 1 Dark Mode verified in `layout.tsx`, `ThemeProvider.tsx`, `SettingsView.tsx`, `globals.css`, plus `lint`/`typecheck`/`21 unit tests` passing. |
| All 7 `FR-EXT` extensions have complete scope | **PASS** | All 7 (`FR-EXT-001`–`007`) covered with lean V1 schema, repo, service, API, UI, and test plans in §3 & §5.                                                                                                                                                                                    |
| Work-package dependencies valid               | **PASS** | Dependency graph (`WP-1B-01` → `02` → `03`/`04` → `05`/`06` → `07`/`08`) verified in §5 & §10.2.                                                                                                                                                                                              |
| Migration strategy defined                    | **PASS** | Forward-only additive Drizzle migrations (`planora_test` then `planora_dev`) defined per WP in §3, §5, §9.2.                                                                                                                                                                                  |
| Acceptance criteria measurable                | **PASS** | `AC-1B-001`–`024` defined in §6 with verified V1 bounds (`PO-1B-EDGE-07`).                                                                                                                                                                                                                    |
| Required tests mapped to acceptance criteria  | **PASS** | Every `AC-1B-*` mapped to `FR-EXT`, WP, layer, and test file/suite in §6.                                                                                                                                                                                                                     |
| Security & NFR coverage documented            | **PASS** | `NFR-PERF-001`, `NFR-REL-002`, `NFR-MAINT-001/002` (verified zero-dep `NODE_V8_COVERAGE` plan), `NFR-TEST-001`, `NFR-PORT-001`, `NFR-I18N-001`, `NFR-A11Y-001`, `NFR-SEC-001`, and `SECURITY.md` mapped in §§7 & 10.3.                                                                        |
| Rollback strategy documented                  | **PASS** | Non-destructive backup + per-migration rollback defined in §9.2.                                                                                                                                                                                                                              |
| No blocking Product Owner decisions remain    | **PASS** | All 8 core decisions (`D-040`, `D-045`–`D-051`) and all 8 provisional V1 defaults (`PO-1B-EDGE-01`–`08`) are recorded; zero unnecessary dependencies or blockers remain.                                                                                                                      |

### 11.5 Phase 1B Final Closure Status

**Status: `PHASE 1B COMPLETE — PRODUCT OWNER ACCEPTED (WP-1B-01 THROUGH WP-1B-08, 2026-12-18)`**  
All eight Phase 1B work packages (`WP-1B-01`–`08`) have been implemented, verified (`86.96%` automated line coverage across `28` test files / `132` tests), browser-audited, and formally accepted by the Product Owner (with documented limitations `TD-TEST-003` and `TD-UI-003` retained in [TECHNICAL_DEBT.md](TECHNICAL_DEBT.md)). Phase 2+ remains unstarted pending explicit Product Owner authorization.
