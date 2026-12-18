# Planora — WP-1B-06 Complete Implementation Plan & Readiness Audit

## Bulk Operations (`FR-EXT-004`)

**Product:** Planora — AI-Powered To-Do & Personal Assistant  
**Phase / Work Package:** Phase 1B — `WP-1B-06` (Bulk Select, Complete & Safe Move-to-Trash)  
**Document Type:** Architecture, UX, API Contracts, Security, Concurrency & QA Plan  
**Status:** `WP-1B-06 COMMITTED (520ee7f) — PRODUCT OWNER ACCEPTED (2026-12-17)`
**Date:** 2026-12-17

> [!NOTE]
> **FORMAL PRODUCT OWNER ACCEPTANCE (2026-12-17):** Product Owner decision: **ACCEPTED** — _"Accept WP-1B-06 with the documented limitations and benchmark notes retained."_ Supported by `WP_1B_06_PRODUCT_OWNER_ACCEPTANCE_AUDIT.md` (`READY FOR PRODUCT OWNER ACCEPTANCE`: `12/12` approved requirements passed, `59/59` unit tests, `5/5` bulk integration tests on `planora_test` passing `< 300ms` direct route-handler threshold across `500` seeded rows while excluding external HTTP TCP socket latency, ESLint, `tsc --noEmit`, `next build`, and fresh post-commit `7/7` Chrome DevTools smoke test with `149/149` HTTP requests OK and `0` console/hydration errors). Pre-existing `WP-1B-03` `projects-tags-api.test.ts` parallel-contention observation (`TD-TEST-003`) as well as `TD-TEST-001` and `TD-TEST-002` remain documented separately.

---

## 1. Mandatory Pre-Flight & Repository Verification

### 1.1 Git State & Prior Work-Package Status

- **Branch:** `main`, synchronized with `origin/main` (`nothing to commit, working tree clean` at pre-flight).
- **Verified Committed & Pushed Dependency Chain:**
  - `96234ac`: Phase 0 (Foundation) + Phase 1 (Classic CRUD & Four-Period Atmospheric UI)
  - `dd2a495`: Phase 1B Master Plan + `WP-1B-01` (Governance & Dark Mode Closure)
  - `bbcf21c`: `WP-1B-02` (`FR-EXT-005` Soft-Delete Foundation, Trash & 30-Day Retention)
  - `378e455`: `WP-1B-03` (`FR-EXT-001` Projects & Tags Organization)
  - `ff0e6cf`: `WP-1B-04` (`FR-EXT-002` Subtasks & Flat Checklists)
  - `d12fb0e`: `WP-1B-05` (`FR-EXT-003` Today & Upcoming Views — formally accepted, committed, and pushed)
- **Eligibility Verdict:** All prerequisites (`WP-1B-02` through `WP-1B-05`) are committed and pushed; `WP-1B-06` is **eligible for planning** and awaiting Product Owner plan approval before implementation.

### 1.2 Actual Repository Findings

1. **Task Table & Indexes ([src/db/schema.ts](../src/db/schema.ts)):**
   - `tasks` already includes `deletedAt` (`timestamptz`), `completed` (`boolean`), `projectId` (`uuid`), `userId` (`text`), and composite indexes `tasks_user_active_completed_idx (user_id, deleted_at, completed)`, `tasks_user_active_due_idx (user_id, deleted_at, due_date)`, `tasks_user_deleted_at_idx (user_id, deleted_at)`, and `tasks_user_project_idx (user_id, deleted_at, project_id)`.
   - `task_tags` and `task_subtasks` reference `tasks.id` with `ON DELETE CASCADE`, meaning soft-deleting `tasks` via `deleted_at` leaves associations and checklists intact while permanent purge cascades safely.
2. **Task Repository & Service ([task.repository.ts](../src/repositories/task.repository.ts), [task.service.ts](../src/services/task.service.ts)):**
   - Single-item lifecycle methods exist (`complete`, `softDelete`, `restore`, `hardDelete`, `purgeExpiredTrash`, `hydrateTasksWithExecutor`).
   - No batch endpoints or repository methods (`completeMany`, `softDeleteMany`, `restoreMany`) exist yet.
3. **Frontend Selection & Feedback ([PlanoraWorkspace.tsx](../src/components/tasks/PlanoraWorkspace.tsx), [TaskList.tsx](../src/components/tasks/TaskList.tsx), [TaskItem.tsx](../src/components/tasks/TaskItem.tsx), [UpcomingView.tsx](../src/components/tasks/UpcomingView.tsx)):**
   - `TaskItem` currently exposes completion, edit, delete, tag/project filtering, and expandable `SubtaskChecklist` controls with `min-h-[44px]` touch targets on mobile. No multi-select checkbox or bulk toolbar exists.
   - `PlanoraWorkspace` already manages `ConfirmDialog` (reversible `"Move to Trash"` vs permanent `"Delete forever"`), `UndoToast` (`10s` auto-dismiss), and `revalidateAll()` (revalidating `/api/tasks*` including `/today` and `/upcoming`, `/api/trash*`, `/api/projects*`, `/api/tags*` while excluding `/subtasks` keys).
4. **Safety & Confirmation Infrastructure ([SRS.md](SRS.md), [ARCHITECTURE.md](ARCHITECTURE.md)):**
   - `pending_actions` table and `ConfirmationService` (`FR-SAFE-001` / `D-008`) belong to **Phase 6** and do not exist in Phase 1B. No `.env*` files were inspected or modified.

---

## 2. Scope & Approved Product Requirements

### 2.1 Governing Decisions & Requirements

| Reference                    | Rule / Requirement                                                                                                 | Source                                                             |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| `FR-EXT-004`                 | Bulk select, complete, and safe Move-to-Trash across active task views.                                            | [SRS.md](SRS.md) §4.9                                              |
| `D-048`                      | **Bulk Move-to-Trash only** in Phase 1B; permanent bulk deletion (`bulk-delete`, Empty Trash) deferred to Phase 6. | [SRS.md](SRS.md) §15 (`Confirmed`)                                 |
| `FR-SAFE-001`                | Destructive permanent deletion requires Phase 6 `pending_actions`; never bypassed or weakened in Phase 1B.         | [SRS.md](SRS.md) §4.7, [ARCHITECTURE.md](ARCHITECTURE.md) §6.3     |
| `PO-1B-EDGE-07`              | Hard cap of **`MAX_BULK_BATCH = 100`** tasks per bulk operation, enforced server-side via Zod & repository.        | [SRS.md](SRS.md) §15                                               |
| `D-046` / `PO-1B-EDGE-05`    | Parent completion is allowed independently of incomplete subtasks; reopening a subtask does not reopen parent.     | [SRS.md](SRS.md) §15                                               |
| `D-047` / `PO-1B-05-01`–`02` | Today completed tasks remain at bottom of `Today's Tasks`; Upcoming completed tasks respect `"Show completed"`.    | [WP_1B_05_IMPLEMENTATION_PLAN.md](WP_1B_05_IMPLEMENTATION_PLAN.md) |
| `D-049`                      | Soft-delete via `deleted_at`; 30-day lazy retention; Projects, Tags, and Subtasks preserved across Trash/Restore.  | [SRS.md](SRS.md) §15                                               |

### 2.1.1 Approved `WP-1B-06` Product Owner Decisions

| ID            | Decision               | Approved Behavior                                                                                                                                                                                                  | Status       |
| ------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ |
| `PO-1B-06-01` | Selection Scope        | Selection is scoped strictly to the active visible task list; switching views clears selection; changing filters or refreshing data prunes unavailable task IDs; Select All selects at most `100` visible tasks.   | **Approved** |
| `PO-1B-06-02` | Atomic Bulk Trash Undo | Bulk Move-to-Trash supports 1-click Undo via `POST /api/tasks/bulk-restore` with atomic all-or-nothing restoration; existing single Trash/Restore behavior remains unchanged; permanent bulk delete is prohibited. | **Approved** |

### 2.2 Explicit Exclusions

- **No permanent bulk deletion:** No `POST /api/tasks/bulk-delete`, no `DELETE /api/trash` ("Empty Trash"), and no bulk delete button inside `TrashView.tsx`.
- **No `WP-1B-07`, `WP-1B-08`, or Phase 2+ code:** No recurrence spawning, no calendar view, and no `src/agent/*` changes.
- **No cross-database or unbounded queries:** No `"Select all across entire database"` action.

---

## 3. Existing Architecture Assessment

Planora enforces strict import boundaries via [eslint.config.mjs](../eslint.config.mjs):

```text
Components (client/* -> /api/* via task-client.ts)
  -> API Route Handlers (app/api/** -> getCurrentUserId() + Zod + handleRoute())
    -> TaskService (services/task.service.ts -> AppError subclasses, business rules)
      -> TaskRepository (repositories/task.repository.ts -> db.transaction() + SQL)
        -> Drizzle Schema (db/schema.ts)
```

Bulk operations fit cleanly into `task.schema.ts`, `task.repository.ts`, `task.service.ts`, and `/api/tasks/bulk-*` routes without introducing new layers, folders, or dependencies.

---

## 4. Proposed Bulk Selection & UX Behavior (`FR-EXT-004`)

### 4.1 Explicit Multi-Select Mode (Minimalist UI Preservation)

To keep Planora's calm, Apple-like visual hierarchy uncluttered during normal task management:

1. **Entering / Exiting Selection Mode:**
   - Add a compact `"Select"` toggle button (`Button variant="ghost" size="sm"`) in the header of **`Home` (Today)**, **`Upcoming`**, **`All Tasks`**, and **`Completed`** views when at least `1` task is visible in that view.
   - Clicking `"Select"` toggles `selectionMode` (`Done` exits and clears `selectedTaskIds`).
   - Keyboard accessibility: `Escape` exits selection mode when no modal dialog is open; each task selection checkbox uses native/ARIA semantics (`role="checkbox"`, `aria-checked`, `aria-label="Select <task title>"`) with `>= 44×44px` mobile touch target.
2. **Scoped to Currently Visible Tasks Only (Clean V1 Rule):**
   - `selectedTaskIds` operates strictly on tasks currently loaded/visible in the active view.
   - **Automatic Clear / Prune Rules:**
     - Navigating between views (`home`, `upcoming`, `tasks`, `completed`, `trash`, `settings`) immediately clears `selectedTaskIds` and exits `selectionMode`.
     - Whenever visible tasks change (filter change, search debounce, `"Show completed"` toggle, or SWR revalidation), any ID in `selectedTaskIds` no longer present in the active view's visible task list is automatically pruned so off-screen/stale tasks cannot be acted upon unexpectedly.
3. **Select All Visible & 100-Task UI Guard (`PO-1B-EDGE-07`):**
   - `"Select all"` selects all currently visible tasks up to `MAX_BULK_BATCH = 100` (if `visibleTasks.length > 100`, only the first `100` visible IDs are selected and a non-blocking inline notice reads: `"Maximum 100 tasks can be selected at once (100 of N selected)."`).
   - `"Deselect all"` / `"Clear"` resets `selectedTaskIds` while remaining in selection mode so the user can make a new selection.
   - Attempting to check a `101st` task while `100` are selected is blocked with the same accessible notice.

### 4.2 Sticky Top Bulk Action Bar (Collision-Safe with `UndoToast`)

- When `selectionMode === true`, render a compact, non-glassmorphic bar (`sticky top-3 z-20`, styled with `--card-bg`, `--border-color`, `--shadow-floating` — zero `backdrop-blur`) above the task list.
- Positioning at `sticky top-3` prevents any visual or touch overlap with `UndoToast` (`fixed bottom-4 z-40`), especially at `360px` mobile width.
- **Toolbar Controls:**
  - Counter pill: **`{selectedCount} selected`** (with `min-h-[44px]` responsive wrap on `360px`).
  - `"Select all"` / `"Clear"` buttons.
  - **`"Complete"`** (`Button variant="secondary" size="sm"`): Enabled when `selectedCount > 0` and at least one selected task is pending (`completed === false`); displays count (`Complete (N)`). Disabled while bulk request is running.
  - **`"Move to Trash"`** (`Button variant="danger" size="sm"` — uses `--danger-fg` / `--danger-hover-bg`): Enabled when `selectedCount > 0`. Always opens `ConfirmDialog` first (`FR-SAFE-001` UI guardrail).
  - **`"Cancel"` / `"Done"`**: Exits selection mode and clears selection.

### 4.3 Bulk Completion Behavior

- Triggers `POST /api/tasks/bulk-complete` with the selected `taskIds`.
- Shows loading state on the bar (`Completing...`) and disables selection/toolbar controls during flight.
- **Idempotency & Mixed Selection:** Selecting 3 pending tasks + 2 already-completed tasks succeeds cleanly (`200 OK`): the 3 pending tasks transition to `completed = true`, and all 5 remain valid.
- **Subtask Interaction (`PO-1B-EDGE-05`):** Parent tasks are marked `completed = true` **without** mutating child `task_subtasks` rows. If a child subtask is later reopened, the parent remains completed (`PO-1B-EDGE-05`).
- **View Refresh After Bulk Complete:**
  - `Home`: Completed due-today tasks move to the bottom of `Today's Tasks` (`PO-1B-05-01`); completed Overdue and Undated tasks leave those sections and appear in `Completed Tasks`.
  - `Upcoming`: Completed Upcoming tasks hide when `"Show completed"` is OFF, or stay below pending tasks inside their day group when `"Show completed"` is ON (`PO-1B-05-02`).
  - Selection clears and exits selection mode on success.

### 4.4 Bulk Move-to-Trash & Undo Behavior (`D-048`, `D-049`)

- Clicking `"Move to Trash"` opens `ConfirmDialog`:
  - **Title:** `Move {N} {N === 1 ? 'task' : 'tasks'} to Trash?`
  - **Description:** Lists the exact count, up to 3 sample titles (e.g., `"Title 1", "Title 2", and 3 more`), and clearly explains the consequence: soft-deleted tasks move to Trash for **30 days** before automatic permanent removal, can be restored anytime via Undo or Trash, and keep their Projects, Tags, and Subtasks intact.
  - **Confirm Button:** `Move to Trash` (`variant="danger"`, `busyLabel="Moving..."`).
- On confirmation -> calls `POST /api/tasks/bulk-trash`:
  - Server sets `deleted_at = now` and `updated_at = now` on all selected owned active tasks inside one atomic transaction.
  - Associations (`project_id`, `task_tags`, `task_subtasks`) remain preserved in PostgreSQL.
  - Selection clears, `selectionMode` exits, `revalidateAll()` refreshes active views, stats, project/tag counts, and Trash.
- **Undo Compatibility (`UndoToast`):**
  - Extend [UndoToast.tsx](../src/components/ui/UndoToast.tsx) backward-compatibly so bulk trash shows `"Moved N tasks to Trash."` (while single delete continues showing `"Moved \"Title\" to Trash."`).
  - Clicking **`Undo`** invokes `POST /api/tasks/bulk-restore` with the trashed IDs, atomically restoring all `N` tasks (within the 30-day window) with Projects, Tags, and Subtasks intact and clearing the toast.
  - Tasks remain individually restorable or single-item permanently deletable from [TrashView.tsx](../src/components/tasks/TrashView.tsx) (no bulk Empty Trash in Phase 1B).

---

## 5. Backend Implementation Design

### 5.1 Zod Validation & DTOs ([src/validation/task.schema.ts](../src/validation/task.schema.ts))

- Constant: `export const MAX_BULK_BATCH = 100;` (`PO-1B-EDGE-07`).
- Request Schema (shared for `bulkComplete`, `bulkTrash`, and `bulkRestore`):
  ```ts
  export const bulkTaskIdsSchema = z
    .object({
      taskIds: z
        .array(taskIdSchema)
        .min(1, 'Select at least one task')
        .max(
          MAX_BULK_BATCH,
          `Cannot process more than ${MAX_BULK_BATCH} tasks in a single request`,
        ),
    })
    .strict();
  ```
  - Enforces `.max(100)` **before** deduplication so `101+` items (even duplicates) always fail immediately with `400 VALIDATION_ERROR`.
  - Rejects unknown body properties (`.strict()`), empty arrays (`0` items), non-arrays, and malformed UUIDs (`400 VALIDATION_ERROR`).
- Response DTOs:
  - `BulkCompleteTasksResponseDto`: `{ tasks: TaskDto[]; updatedCount: number }`
  - `BulkTrashTasksResponseDto`: `{ trashedIds: string[]; count: number; expiresAt: string }`
  - `BulkRestoreTasksResponseDto`: `{ tasks: TaskDto[]; count: number }`

### 5.2 Repository Methods ([src/repositories/task.repository.ts](../src/repositories/task.repository.ts))

Inspection of `hydrateTasksWithExecutor(executor, userId, taskRows)` in [task.repository.ts](../src/repositories/task.repository.ts) confirms it is `O(1)` in statement count relative to batch size (zero N+1 loops), executing **2 or 3 sequential batched `SELECT` queries** when `taskRows.length > 0`:

1. Conditional `SELECT` from `projects` (`only if` at least one task has non-null `projectId`).
2. `SELECT` from `task_tags INNER JOIN tags` (`WHERE task_id IN (...) AND tags.user_id = $userId`).
3. `SELECT ... GROUP BY task_id` from `task_subtasks` (`WHERE task_id IN (...) AND user_id = $userId`).

All three bulk repository methods execute inside `db.transaction(async (tx) => { ... })` with **sorted `uniqueIds`** (`Array.from(new Set(taskIds)).sort()`) to guarantee deterministic PostgreSQL row-lock acquisition order and avoid deadlocks:

1. **`completeMany(userId, taskIds, now)`:**
   - **Query 1 (Lock & Verify):** `SELECT * FROM tasks WHERE user_id = $userId AND deleted_at IS NULL AND id IN (...sortedUniqueIds) ORDER BY id ASC FOR UPDATE`.
     - If `lockedRows.length !== sortedUniqueIds.length`, throw/abort inside transaction (`ROLLBACK`; `0` rows mutated; uniform `not_found` for missing, trashed, or foreign-user IDs).
   - **Query 2 (Set-Based Conditional `UPDATE`):** Identify `pendingIds = lockedRows.filter((r) => !r.completed).map((r) => r.id)`. If `pendingIds.length > 0`, execute `UPDATE tasks SET completed = true, updated_at = $now WHERE user_id = $userId AND deleted_at IS NULL AND id IN (...pendingIds) RETURNING *` and merge updated rows with already-completed `lockedRows` in memory (avoiding an extra task re-fetch `SELECT`).
   - **Queries 3–5 (Batched Hydration):** Call `hydrateTasksWithExecutor(tx, userId, mergedRows)` (`2` or `3` `SELECT`s depending on whether any task has a `projectId`).
   - **Return:** `{ status: 'ok', rows: hydrated, updatedCount: pendingIds.length }`.

2. **`softDeleteMany(userId, taskIds, now)`:**
   - **Query 1 (Lock & Verify):** `SELECT id FROM tasks WHERE user_id = $userId AND deleted_at IS NULL AND id IN (...sortedUniqueIds) ORDER BY id ASC FOR UPDATE`.
     - If `lockedRows.length !== sortedUniqueIds.length`, abort cleanly (`ROLLBACK`; `0` rows mutated; return `not_found`).
   - **Query 2 (Set-Based `UPDATE`):** `UPDATE tasks SET deleted_at = $now, updated_at = $now WHERE user_id = $userId AND deleted_at IS NULL AND id IN (...sortedUniqueIds) RETURNING id`.
   - **No Hydration Needed:** Preserves `tasks`, `task_tags`, and `task_subtasks` rows untouched and returns `{ status: 'ok', trashedIds }` (`2` application SQL statements; `4` DB round trips including `BEGIN`/`COMMIT`).

3. **`restoreMany(userId, taskIds, cutoff, now)` (`PO-1B-06-02`):**
   - **Query 1 (Lock & Verify):** `SELECT * FROM tasks WHERE user_id = $userId AND id IN (...sortedUniqueIds) ORDER BY id ASC FOR UPDATE`.
     - Verify `lockedRows.length === sortedUniqueIds.length` AND every row is either active (`deletedAt === null` -> idempotent) or within the 30-day retention window (`deletedAt !== null && deletedAt > cutoff`). If any ID is missing, foreign, or expired (`deletedAt <= cutoff`), abort atomically (`ROLLBACK`; `0` rows restored; return `{ status: 'not_found' }`).
   - **Query 2 (Set-Based `UPDATE` on Trashed Subset):** Identify `trashedIds = lockedRows.filter((r) => r.deletedAt !== null).map((r) => r.id)`. If `trashedIds.length > 0`, execute `UPDATE tasks SET deleted_at = null, updated_at = $now WHERE user_id = $userId AND id IN (...trashedIds) AND deleted_at IS NOT NULL AND deleted_at > $cutoff RETURNING *` and merge with already-active `lockedRows` in memory.
   - **Query 3 (Lazy Purge Consistency):** Run `purgeExpiredTrashWithExecutor(tx, userId, cutoff)` (`1` `DELETE` for the user's expired >30-day Trash rows, matching single `restore()`).
   - **Queries 4–6 (Batched Hydration):** Call `hydrateTasksWithExecutor(tx, userId, mergedRows)` (`2` or `3` `SELECT`s) and return `{ status: 'ok', rows: hydrated }`.

### 5.3 Service Methods ([src/services/task.service.ts](../src/services/task.service.ts))

- `bulkComplete(userId: string, taskIds: string[], now: Date = nowUtc()): Promise<BulkCompleteTasksResponseDto>`:
  - Deduplicates `uniqueIds`; validates `1 <= uniqueIds.length <= MAX_BULK_BATCH`; calls `taskRepository.completeMany`; throws `NotFoundError('One or more tasks were not found')` if `not_found`.
- `bulkTrash(userId: string, taskIds: string[], now: Date = nowUtc()): Promise<BulkTrashTasksResponseDto>`:
  - Deduplicates `uniqueIds`; validates `1 <= uniqueIds.length <= MAX_BULK_BATCH`; calls `taskRepository.softDeleteMany`; throws `NotFoundError('One or more tasks were not found')` if `not_found`; computes `expiresAt = getTrashExpiresAt(now).toISOString()`.
- `bulkRestore(userId: string, taskIds: string[], now: Date = nowUtc()): Promise<BulkRestoreTasksResponseDto>`:
  - Deduplicates `uniqueIds`; validates `1 <= uniqueIds.length <= MAX_BULK_BATCH`; computes `cutoff = getTrashCutoffDate(now)`; calls `taskRepository.restoreMany`; throws `NotFoundError('One or more tasks were not found')` if `not_found`.

---

## 6. REST API Contracts

All routes use `handleRoute()`, `parseJsonBody()`, Zod validation, and `getCurrentUserId()` (never reading `userId` from client input).

### 6.1 `POST /api/tasks/bulk-complete`

Idempotently marks 1–100 active owned tasks as completed atomically.

- **Request Body:** `{ "taskIds": ["<uuid>", ...] }` (`1..100` valid UUIDs)
- **Responses:**
  - `200 OK`: `{ "tasks": TaskDto[], "updatedCount": number }`
  - `400 Bad Request`: `VALIDATION_ERROR` (`0` items, `> 100` items, invalid UUID, extra body fields)
  - `404 Not Found`: `NOT_FOUND` (any ID missing, trashed, or owned by another user — `0` rows mutated)

### 6.2 `POST /api/tasks/bulk-trash`

Atomically soft-deletes (`deleted_at = now`) 1–100 active owned tasks (`D-048`, `D-049`).

- **Request Body:** `{ "taskIds": ["<uuid>", ...] }` (`1..100` valid UUIDs)
- **Responses:**
  - `200 OK`: `{ "trashedIds": string[], "count": number, "expiresAt": string }`
  - `400 Bad Request`: `VALIDATION_ERROR`
  - `404 Not Found`: `NOT_FOUND` (any ID missing, already trashed, or owned by another user — `0` rows mutated)

### 6.3 `POST /api/tasks/bulk-restore`

Atomically restores 1–100 owned tasks from Trash within the 30-day retention window (powers `UndoToast` batch Undo; idempotent if an owned task is already active).

- **Request Body:** `{ "taskIds": ["<uuid>", ...] }` (`1..100` valid UUIDs)
- **Responses:**
  - `200 OK`: `{ "tasks": TaskDto[], "count": number }`
  - `400 Bad Request`: `VALIDATION_ERROR`
  - `404 Not Found`: `NOT_FOUND` (any ID missing, expired `> 30` days, or owned by another user — `0` rows mutated)

---

## 7. Database & Migration Impact

- **Schema Changes:** **None.**
- **Drizzle Migrations:** **None.**
- **Index Utilization:** Existing `tasks` primary key (`id`), `tasks_user_active_completed_idx`, and `tasks_user_deleted_at_idx` index every bulk `WHERE user_id = ... AND deleted_at ... AND id IN (...)` scan.

---

## 8. Frontend Implementation Design

1. **[src/components/tasks/task-client.ts](../src/components/tasks/task-client.ts):**
   - Add `bulkCompleteTasksRequest(taskIds: string[])`, `bulkTrashTasksRequest(taskIds: string[])`, and `bulkRestoreTasksRequest(taskIds: string[])` calling `/api/tasks/bulk-complete`, `/api/tasks/bulk-trash`, `/api/tasks/bulk-restore` with JSON parsing and `TaskClientError` mapping.
2. **[src/components/tasks/BulkActionBar.tsx](../src/components/tasks/BulkActionBar.tsx) _(New Component)_:**
   - Dedicated accessible toolbar rendered when `selectionMode === true` (`sticky top-3 z-20`, `--card-bg`, `--border-color`, `--shadow-floating`, zero blur/green).
   - Displays `{selectedCount} selected`, `Select all` / `Clear`, `Complete`, `Move to Trash` (`--danger-fg` / `--danger-hover-bg`), `Done`, plus inline 100-task limit message when capped (`PO-1B-EDGE-07`).
   - All buttons enforce `min-h-[44px]` touch targets on mobile `< 640px` and wrap cleanly at `360px` without horizontal overflow.
3. **[src/components/tasks/TaskItem.tsx](../src/components/tasks/TaskItem.tsx) & [TaskList.tsx](../src/components/tasks/TaskList.tsx) & [UpcomingView.tsx](../src/components/tasks/UpcomingView.tsx):**
   - Optional selection props on `TaskList` / `TaskItem`: `selectionMode?: boolean`, `selectedTaskIds?: ReadonlySet<string>`, `onToggleSelectTask?: (taskId: string) => void`.
   - When `selectionMode` is true, `TaskItem` renders a dedicated selection checkbox (`aria-label="Select \"Title\""`, `aria-pressed` / `aria-checked`) cleanly separated from the completion checkbox and highlighted border when selected (`border-[var(--scene-accent)] bg-[var(--card-alt-bg)]/50`).
   - `UpcomingView` exposes the `"Select"` header toggle and forwards selection props down to each day group's `TaskList`.
4. **[src/components/ui/UndoToast.tsx](../src/components/ui/UndoToast.tsx):**
   - Accept either `taskTitle?: string` or `message?: string` (preserving existing `taskTitle` usage cleanly) so bulk Trash renders `"Moved N tasks to Trash."`.
5. **[src/components/tasks/PlanoraWorkspace.tsx](../src/components/tasks/PlanoraWorkspace.tsx):**
   - Holds `selectionMode`, `selectedTaskIds`, `bulkSelectionNotice`, `bulkTrashDialogOpen`, `bulkActionBusy` (`'complete' | 'trash' | null`), `bulkError`, and `undoState` (`{ kind: 'single', task } | { kind: 'bulk', taskIds, count }`).
   - Auto-clears selection on view change; auto-prunes `selectedTaskIds` via `useEffect` / derived visible IDs when filtered lists change.
   - Handles stale `404` during bulk action cleanly: refreshes caches via `revalidateAll()`, clears invalid IDs, and surfaces clear retry/status feedback.

---

## 9. Security & Data Integrity

| Threat / Edge Case                         | Defense Planned                                                                                                                                     |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cross-user IDOR (`USER_B` task ID)         | All queries filter by server-derived `userId`; partial foreign batch fails transaction with `404` (`0` rows mutated, zero existence oracle).        |
| Trashed or missing IDs in batch            | `activeTaskCondition(userId)` (`deleted_at IS NULL`) requires all `uniqueIds` to match actively owned rows; otherwise rolls back cleanly (`404`).   |
| Unbounded payload / DoS                    | `MAX_BULK_BATCH = 100` enforced on raw `taskIds` array in Zod (`400`) before deduplication or DB access.                                            |
| Duplicate task IDs                         | Schema caps raw length `<= 100`; service/repository deduplicate (`Set`) before `lockedRows.length` verification.                                    |
| Empty / malformed IDs                      | `.min(1)` + `.uuid()` + `.strict()` rejects with `400 VALIDATION_ERROR`.                                                                            |
| Accidental permanent deletion              | No permanent bulk-delete API or UI exists in Phase 1B (`D-048`, `FR-SAFE-001`); bulk Trash writes `deleted_at` only after explicit `ConfirmDialog`. |
| Deadlock on overlapping concurrent batches | `uniqueIds` are sorted lexicographically before `SELECT ... FOR UPDATE`, eliminating AB-BA lock inversion deadlocks.                                |

---

## 10. Transaction & Concurrency Strategy

- **All-or-Nothing Atomicity:** Every bulk mutation (`completeMany`, `softDeleteMany`, `restoreMany`) runs inside a single `db.transaction()`. Any validation failure, ownership mismatch, expired trash item, or DB error rolls back 100% of rows (`NFR-REL-002`).
- **Deadlock Prevention:** Sorting `uniqueIds` before `SELECT ... FOR UPDATE ORDER BY id ASC` ensures overlapping concurrent requests (e.g., `Promise.all([bulkComplete([b, a]), bulkComplete([a, b])])` or `bulkComplete` + `bulkTrash`) serialize cleanly on row locks.
- **Race Outcomes:**
  - Two concurrent `bulkComplete` calls on identical overlapping tasks -> both succeed idempotently (`200 OK`); total tasks completed accurately.
  - Concurrent `bulkComplete` vs `bulkTrash` on overlapping tasks -> whichever commits first succeeds (`200 OK`); the second sees `deleted_at IS NOT NULL` after lock release and returns `404 NOT_FOUND` with zero partial corruption.

---

## 11. Performance Strategy & Verified SQL Budget

### 11.1 Formal Acceptance Thresholds vs. Optimization Objective (`NFR-PERF-001`)

| Operation (`100` owned tasks)   | Formal Acceptance Threshold (`planora_test`) | Optimization Goal (Non-Mandatory) |
| ------------------------------- | -------------------------------------------- | --------------------------------- |
| `POST /api/tasks/bulk-complete` | **`< 300ms`**                                | Aim for `< 100ms` where practical |
| `POST /api/tasks/bulk-trash`    | **`< 300ms`**                                | Aim for `< 100ms` where practical |
| `POST /api/tasks/bulk-restore`  | **`< 300ms`**                                | Aim for `< 100ms` where practical |

- **Benchmark Protocol (To Be Executed During Implementation):**
  - **Database State & Seed Conditions:** `planora_test` cleaned for `USER_A` / `USER_B`, seeded with `100` owned tasks carrying project, tag, and subtask associations (plus unrelated background tasks to mirror realistic table occupancy).
  - **Measurement Method:** `performance.now()` wrapping each direct Next.js API route handler invocation (`POST /api/tasks/bulk-complete`, `bulk-trash`, `bulk-restore`) in [bulk-tasks-api.test.ts](../tests/integration/bulk-tasks-api.test.ts) — measuring full Zod parsing, service logic, transaction, SQL queries, and DTO serialization, while explicitly noting that direct handler calls exclude external TCP/HTTP socket overhead.
  - **Reporting Rule:** Record exact database conditions, whether measurements represent a single benchmark pass or repeated sample statistics, and exact observed milliseconds without fabricating values.

### 11.2 Verified SQL Statement & Database Round-Trip Accounting

Distinguishing **application SQL statements**, **`BEGIN`/`COMMIT` transaction control**, and **database round trips** (each sequential `await` in Node -> `pg` is one DB round trip on the transaction's pooled client; all remain `O(1)` regardless of batch size `1..100` with zero N+1 loops):

| Method           | Lock & Verify | Set-Based `UPDATE` | Lazy Purge   | `hydrateTasksWithExecutor`        | Application SQL Statements | Total DB Round Trips (`+ BEGIN / COMMIT`) |
| ---------------- | ------------- | ------------------ | ------------ | --------------------------------- | -------------------------- | ----------------------------------------- |
| `completeMany`   | `1` `SELECT`  | `0` or `1`         | `0`          | `2` (no project) or `3` (w/ proj) | `3–5` statements           | `5–7` DB round trips                      |
| `softDeleteMany` | `1` `SELECT`  | `1`                | `0`          | `0` (returns IDs only)            | `2` statements             | `4` DB round trips                        |
| `restoreMany`    | `1` `SELECT`  | `0` or `1`         | `1` `DELETE` | `2` or `3`                        | `4–6` statements           | `6–8` DB round trips                      |

_(Rollback on `not_found` executes only Query 1 + `ROLLBACK` = `3` DB round trips with `0` rows modified.)_

---

## 12. Detailed Test Matrix

> Note: Automated coverage percentage thresholds remain unmeasured due to `TD-TEST-002`; do not claim `>= 80%` until coverage instrumentation is added.

### 12.1 Unit Tests (`tests/unit/task.schema.test.ts`, `tests/unit/task.service.test.ts`)

- `bulkTaskIdsSchema`: accepts `1` UUID and `100` UUIDs; rejects `0` items (`min(1)`), `101` items (`PO-1B-EDGE-07`), `101` duplicate UUIDs, malformed UUID, extra unknown keys (`.strict()`).
- `taskService.bulkComplete`: deduplicates valid IDs before repo call; preserves `updatedCount`; throws `NotFoundError` when repo returns `not_found`.
- `taskService.bulkTrash`: passes server `now`; computes `expiresAt = now + 30 days`; throws `NotFoundError` on `not_found`.
- `taskService.bulkRestore`: passes 30-day `cutoff`; throws `NotFoundError` on `not_found` / expired items.

### 12.2 Integration Tests (`tests/integration/bulk-tasks-api.test.ts` on `planora_test`)

- **Two-User Isolation & Atomicity:** Submitting `9` User A IDs + `1` User B ID to `POST /api/tasks/bulk-complete` or `bulk-trash` returns `404` and mutates **0** User A rows.
- **Mixed / Trashed / Missing States:**
  - `bulk-complete` on mixed pending + already-completed tasks succeeds (`200`), sets all to `completed = true`, preserves incomplete subtasks (`PO-1B-EDGE-05`), and reports exact `updatedCount`.
  - `bulk-complete` / `bulk-trash` containing 1 trashed ID or 1 nonexistent UUID returns `404` and mutates `0` rows.
  - `bulk-trash` preserves `projectId`, `task_tags`, and `task_subtasks`; `bulk-restore` and `POST /api/tasks/:id/restore` restore all tasks and associations intact; `bulk-restore` rejects expired (`> 30` days) tasks with `404`.
- **Batch Cap & Performance Boundaries:** `100` owned tasks (with project, tag, and subtask associations) complete, trash, and restore cleanly in **`< 300ms`** (`< 100ms` optimization objective) with documented seed state, handler-level `performance.now()` scope, and sample reporting; `101` IDs fail with `400 VALIDATION_ERROR`.
- **Concurrency:** `Promise.all` with reversed overlapping batches (`[b, a]` vs `[a, b]`) causes zero deadlocks; `bulkComplete` + `bulkTrash` yields clean `200` + `404` without partial writes.

### 12.3 Browser / Frontend & Regression Verification (Isolated Chrome DevTools)

- Selection mode toggle across **Home (Today)**, **Upcoming**, **All Tasks**, and **Completed** views.
- Individual checkbox select/deselect, `Select all`, `Clear`, count badge updates, `> 100` UI cap notice, view-switch auto-clear, and filter-change pruning.
- `Bulk Complete` live refresh across Today (`PO-1B-05-01`), Upcoming (`PO-1B-05-02`), Completed, and Stats.
- `Bulk Move to Trash` confirmation dialog copy (count + sample titles), soft-delete removal, `UndoToast` `"Undo"` batch restore (`bulk-restore`), and `TrashView` verification.
- Single-task CRUD, Projects/Tags, Subtasks (`D-046`/`PO-1B-EDGE-05`), Today/Upcoming, Trash/Restore regressions.
- Viewports `360x800`, `768x800`, `1024x800`, `1440x900` (`0` overflow, `>= 44px` touch targets), `System`/`Light`/`Dark` themes, 4 sky periods, `0` console/hydration errors, `0` failed requests, and permanent test-data cleanup.

---

## 13. Risks & Mitigations

| Risk                                       | Impact | Mitigation                                                                                                              |
| ------------------------------------------ | ------ | ----------------------------------------------------------------------------------------------------------------------- |
| `360px` row crowding in selection mode     | Medium | Dedicate leading `44px` selection target; wrap row metadata cleanly with `min-w-0 flex-1`; audit visually at `360x800`. |
| Bottom bar collides with `UndoToast`       | Medium | Render `BulkActionBar` as `sticky top-3 z-20`, keeping `fixed bottom-4 z-40` exclusive to `UndoToast`.                  |
| Concurrent bulk lock deadlock              | High   | Sort `uniqueIds` deterministically before `SELECT ... FOR UPDATE ORDER BY id ASC`.                                      |
| Stale selected task deleted in another tab | Low    | Revalidate lists on `404`, prune vanished IDs, and display clear refresh alert to user.                                 |

---

## 14. Exact Files Planned for Modification / Creation

### Create

- [src/app/api/tasks/bulk-complete/route.ts](../src/app/api/tasks/bulk-complete/route.ts)
- [src/app/api/tasks/bulk-trash/route.ts](../src/app/api/tasks/bulk-trash/route.ts)
- [src/app/api/tasks/bulk-restore/route.ts](../src/app/api/tasks/bulk-restore/route.ts)
- [src/components/tasks/BulkActionBar.tsx](../src/components/tasks/BulkActionBar.tsx)
- [tests/integration/bulk-tasks-api.test.ts](../tests/integration/bulk-tasks-api.test.ts)

### Modify

- [src/validation/task.schema.ts](../src/validation/task.schema.ts)
- [src/repositories/task.repository.ts](../src/repositories/task.repository.ts)
- [src/services/task.service.ts](../src/services/task.service.ts)
- [src/components/tasks/task-client.ts](../src/components/tasks/task-client.ts)
- [src/components/tasks/TaskItem.tsx](../src/components/tasks/TaskItem.tsx)
- [src/components/tasks/TaskList.tsx](../src/components/tasks/TaskList.tsx)
- [src/components/tasks/UpcomingView.tsx](../src/components/tasks/UpcomingView.tsx)
- [src/components/tasks/PlanoraWorkspace.tsx](../src/components/tasks/PlanoraWorkspace.tsx)
- [src/components/ui/UndoToast.tsx](../src/components/ui/UndoToast.tsx)
- [tests/unit/task.schema.test.ts](../tests/unit/task.schema.test.ts)
- [tests/unit/task.service.test.ts](../tests/unit/task.service.test.ts)
- [docs/API.md](API.md), [docs/PHASES.md](PHASES.md), [docs/TECHNICAL_DEBT.md](TECHNICAL_DEBT.md), [docs/REPO_MEMORY.md](REPO_MEMORY.md)

---

## 15. Acceptance Criteria (`AC-1B-011`–`AC-1B-013`)

1. **`AC-1B-011` (Bounded Validation & Zero Oracle):** `bulk-complete`, `bulk-trash`, and `bulk-restore` enforce `1..100` UUID limits via Zod (`400`), deduplicate repeats, and abort atomically (`404`, `0` rows modified) on any missing, trashed, expired, or cross-user ID.
2. **`AC-1B-012` (Safe Bulk Complete & Atomic Bulk Trash Undo — `D-048`, `PO-1B-06-02`):** Mixed pending/completed selections complete idempotently without modifying `task_subtasks` (`PO-1B-EDGE-05`); Bulk Move-to-Trash requires explicit `ConfirmDialog`, preserves Projects/Tags/Subtasks in Trash, supports 1-click atomic Undo via `POST /api/tasks/bulk-restore`, keeps individual Trash/Restore behavior unchanged, and exposes **no permanent bulk delete** (`FR-SAFE-001`).
3. **`AC-1B-013` (Selection Scope, Responsive UX & Performance — `PO-1B-06-01`, `NFR-PERF-001`):** Selection is scoped strictly to the active visible list, auto-clears on view switch, prunes vanished IDs on filter/refresh, and caps Select All at `100` visible tasks; `360px`–`1440px` (`System`/`Light`/`Dark`) render cleanly; `100`-task bulk calls complete within the **`< 300ms`** formal acceptance threshold against `planora_test` (`< 100ms` optimization objective), and all unit/integration/static checks pass.

---

## 16. Dependencies & Implementation Sequence

1. **Stage A — Validation & DTOs:** Add `MAX_BULK_BATCH`, `bulkTaskIdsSchema`, and bulk response DTOs in `task.schema.ts` + schema unit tests.
2. **Stage B — Repository & Service:** Add transactional sorted-lock `completeMany`, `softDeleteMany`, `restoreMany` in `task.repository.ts`, service wrappers in `task.service.ts`, and service unit tests.
3. **Stage C — REST API & Integration Tests:** Create `/api/tasks/bulk-complete`, `/bulk-trash`, `/bulk-restore` routes + `bulk-tasks-api.test.ts` on `planora_test`.
4. **Stage D — Selection UI & Toolbar:** Add `task-client.ts` helpers, `BulkActionBar.tsx`, `TaskItem.tsx` / `TaskList.tsx` / `UpcomingView.tsx` selection checkboxes, and `UndoToast.tsx` bulk message support.
5. **Stage E — Workspace Integration:** Wire state, auto-clear/prune rules, `ConfirmDialog`, batch Undo, and stale `404` recovery in `PlanoraWorkspace.tsx`.
6. **Stage F — Static Checks, Browser Audit & Docs:** Run Prettier, ESLint, `tsc`, unit/integration suites, `next build`, isolated Chrome audit (`360px`–`1440px`, themes, cleanup), and update docs.

---

**WP-1B-06 — COMMITTED (`520ee7f`) & PRODUCT OWNER ACCEPTED (`2026-12-17`)** _(with documented limitations `TD-TEST-001`–`003` and direct-handler benchmark scope retained)_
