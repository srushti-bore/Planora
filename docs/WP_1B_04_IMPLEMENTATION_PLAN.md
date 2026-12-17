# Planora — WP-1B-04 Complete Implementation Plan & Readiness Audit

## Subtasks & Checklists (`FR-EXT-002`)

**Product:** Planora — AI-Powered To-Do & Personal Assistant  
**Phase / Work Package:** Phase 1B — `WP-1B-04` (Subtasks & Checklists)  
**Document Type:** Architecture, Schema & Migration Design, API & UX Specification, Security, Test Plan & Readiness Audit (**Planning Only — Final Design Review Applied**)  
**Status:** `WP-1B-04 — PLANNING COMPLETE — AWAITING PRODUCT OWNER APPROVAL`  
**Date:** 2026-12-17

> [!IMPORTANT]
> **STRICT AUTHORIZATION GATE:** This is a **planning-only deliverable**. No application source code, database schemas, Drizzle migrations, package dependencies, tests, environment files, databases, or Git commits have been created or modified for `WP-1B-04`. Implementation begins **only** after explicit Product Owner approval.

---

## 1. Mandatory Repository Inspection & Baseline State

### 1.1 Git Branch & Working Tree Status

- **Active Branch:** `main` (tracking `origin/main`).
- **Verified Committed Milestones:**
  - `96234ac`: Phase 0 (Foundation) + Phase 1 (Classic CRUD & Four-Period UI)
  - `dd2a495`: Phase 1B Master Plan + `WP-1B-01` (Governance & Dark Mode Closure)
  - `bbcf21c`: `WP-1B-02` (Soft-Delete Foundation, Trash & 30-Day Retention)
  - `378e455`: `WP-1B-03` (Projects & Tags Organization)
- **Existing Uncommitted Working Tree Files (Preserved):**
  - `docs/PROCESS.md`, `docs/REPO_MEMORY.md`, `docs/TECHNICAL_DEBT.md` (existing doc synchronization updates from `WP-1B-03` closure).
- **Drizzle Migration History Verified (`drizzle/meta/_journal.json`):**
  - `0000_icy_slipstream.sql`: `task_priority` enum + `tasks` table
  - `0001_spicy_fixer.sql`: `tasks.deleted_at` + active/trashed composite indexes
  - `0002_purple_skin.sql`: `projects`, `tags`, `task_tags`, `tasks.project_id` (`ON DELETE SET NULL`)

### 1.2 Files Inspected

- **Governance & Specs:** [AGENTS.md](../AGENTS.md), [docs/SRS.md](SRS.md), [docs/PHASES.md](PHASES.md), [docs/ARCHITECTURE.md](ARCHITECTURE.md), [docs/API.md](API.md), [docs/SECURITY.md](SECURITY.md), [docs/WP_1B_IMPLEMENTATION_PLAN.md](WP_1B_IMPLEMENTATION_PLAN.md), [docs/PROCESS.md](PROCESS.md), [docs/REPO_MEMORY.md](REPO_MEMORY.md), [docs/TECHNICAL_DEBT.md](TECHNICAL_DEBT.md). _(Per [PROCESS.md](PROCESS.md) §2, `.env` / `.env.local` were never inspected.)_
- **Schema & Migrations:** [src/db/schema.ts](../src/db/schema.ts), [drizzle/0001_spicy_fixer.sql](../drizzle/0001_spicy_fixer.sql), [drizzle/0002_purple_skin.sql](../drizzle/0002_purple_skin.sql), [drizzle/meta/_journal.json](../drizzle/meta/_journal.json).
- **Backend Layers:** [src/validation/task.schema.ts](../src/validation/task.schema.ts), [src/validation/organization.schema.ts](../src/validation/organization.schema.ts), [src/validation/project.schema.ts](../src/validation/project.schema.ts), [src/validation/tag.schema.ts](../src/validation/tag.schema.ts), [src/repositories/task.repository.ts](../src/repositories/task.repository.ts), [src/repositories/project.repository.ts](../src/repositories/project.repository.ts), [src/repositories/tag.repository.ts](../src/repositories/tag.repository.ts), [src/services/task.service.ts](../src/services/task.service.ts), [src/services/project.service.ts](../src/services/project.service.ts), [src/services/tag.service.ts](../src/services/tag.service.ts), [src/lib/http.ts](../src/lib/http.ts), [src/lib/errors.ts](../src/lib/errors.ts).
- **API Routes:** [src/app/api/tasks/route.ts](../src/app/api/tasks/route.ts), [src/app/api/tasks/[id]/route.ts](../src/app/api/tasks/%5Bid%5D/route.ts), [src/app/api/tasks/[id]/complete/route.ts](../src/app/api/tasks/%5Bid%5D/complete/route.ts), [src/app/api/tasks/[id]/restore/route.ts](../src/app/api/tasks/%5Bid%5D/restore/route.ts), [src/app/api/tasks/[id]/tags/route.ts](../src/app/api/tasks/%5Bid%5D/tags/route.ts), [src/app/api/tasks/[id]/tags/[tagId]/route.ts](../src/app/api/tasks/%5Bid%5D/tags/%5BtagId%5D/route.ts), [src/app/api/trash/route.ts](../src/app/api/trash/route.ts), [src/app/api/trash/[id]/route.ts](../src/app/api/trash/%5Bid%5D/route.ts).
- **UI & Tests:** [src/app/globals.css](../src/app/globals.css), [src/components/tasks/PlanoraWorkspace.tsx](../src/components/tasks/PlanoraWorkspace.tsx), [src/components/tasks/TaskList.tsx](../src/components/tasks/TaskList.tsx), [src/components/tasks/TaskItem.tsx](../src/components/tasks/TaskItem.tsx), [src/components/tasks/TaskFormDialog.tsx](../src/components/tasks/TaskFormDialog.tsx), [src/components/tasks/QuickAddCard.tsx](../src/components/tasks/QuickAddCard.tsx), [src/components/tasks/TrashView.tsx](../src/components/tasks/TrashView.tsx), [src/components/tasks/task-client.ts](../src/components/tasks/task-client.ts), [tests/unit/task.schema.test.ts](../tests/unit/task.schema.test.ts), [tests/unit/task.service.test.ts](../tests/unit/task.service.test.ts), [tests/integration/task.repository.test.ts](../tests/integration/task.repository.test.ts), [tests/integration/tasks-api.test.ts](../tests/integration/tasks-api.test.ts), [tests/integration/projects-tags-api.test.ts](../tests/integration/projects-tags-api.test.ts).

---

## 2. Requirements, Approved Decisions & Strict Scope Boundaries

### 2.1 Authoritative Decisions Governing `WP-1B-04`

- **`FR-EXT-002` (Subtasks and Checklists):** Flat checklist items owned by an active parent task.
- **`D-046` (`Confirmed` in [SRS.md](SRS.md) §15):**
  - Flat checklist (`depth = 1`, maximum one level of hierarchy, no nested subtasks).
  - Automatically complete the parent task when all of its subtasks become completed.
- **`PO-1B-EDGE-05` (`Provisional V1 Default` in [SRS.md](SRS.md) §15):**
  - Parent completion (`POST /api/tasks/:id/complete` or `PATCH /api/tasks/:id { completed: true }`) is allowed independently even if subtasks remain incomplete (incomplete subtasks are **not** forcibly marked complete).
  - Reopening a completed subtask (`completed: false`) does **not** automatically reopen its completed parent.
- **`PO-1B-EDGE-07` (`Provisional V1 Default` in [SRS.md](SRS.md) §15):**
  - Operational cap: maximum **`50` subtasks per parent task** (`MAX_SUBTASKS_PER_TASK = 50`).

### 2.2 Scope Inclusions

- Subtask creation, listing (deterministic `position ASC, created_at ASC, id ASC` order), title update, completion/reopening, and deletion on active user-owned parent tasks.
- Transactional auto-completion of the parent task when all subtasks are completed, safe under concurrent updates (`SELECT ... FOR UPDATE`).
- Batched `subtaskSummary: { total, completed }` on `TaskDto` without N+1 queries.
- Preservation of user ownership (`user_id`), Projects (`projectId`), Tags (`tags[]`), active task queries/counts, and Trash & Restore behavior (`WP-1B-02`).
- Expandable inline checklist UI on `TaskItem.tsx` plus checklist management inside `TaskFormDialog.tsx` (editing mode), preserving Planora's visual tokens and `360px`+ responsiveness.

### 2.3 Explicit Exclusions & Reordering Scope Evaluation (Lean V1 Decision)

- **No `WP-1B-05`–`08` scope:** No Today/Upcoming view changes, no bulk task actions, no recurring task cloning (`PO-1B-EDGE-04` belongs to `WP-1B-07`), and no Calendar view.
- **No Phase 2+ AI/Agent scope:** No `src/agent/*` files, no AI SDK packages, no LLM tools (`eslint.config.mjs` `no-restricted-imports` remains enforced).
- **No nested subtasks (`depth >= 2`), drag-and-drop, or redesign of unrelated views.**
- **Reordering Scope Evaluation (`AC-1B-006` Deferred for Lean V1):**
  - _Drag-and-drop:_ **Excluded** — adds pointer/touch complexity, dependencies, and mobile `360px` friction not needed for V1.
  - _Manual keyboard reordering (`POST /api/tasks/:id/subtasks/reorder` + Up/Down row buttons):_ Evaluated against `FR-EXT-002` / `D-046` / `PO-1B-EDGE-05`. Neither `SRS.md` nor `D-046` requires manual reordering in V1, and adding per-row Up/Down buttons + a dedicated reorder endpoint/exact-set transaction adds unnecessary UI crowding (`>= 44×44px` mobile touch targets at `360px`) and API surface.
  - _Selected Lean V1 Approach:_ **Simple deterministic ordering.** `task_subtasks.position` is retained as a forward-compatible integer column populated monotonically (`COALESCE(MAX(position), -1) + 1` inside the locked create transaction) and always queried with `ORDER BY position ASC, created_at ASC, id ASC`. `POST /api/tasks/:id/subtasks/reorder` and Up/Down buttons are deferred from V1 `WP-1B-04`.

---

## 3. Architecture & Layering Compliance

All new code strictly follows [AGENTS.md](../AGENTS.md) and [eslint.config.mjs](../eslint.config.mjs):

- **Validation (`src/validation/`):**
  - New `src/validation/subtask.schema.ts` defining `MAX_SUBTASKS_PER_TASK = 50`, `MAX_SUBTASK_TITLE_LENGTH = 200`, `subtaskIdSchema`, `createSubtaskSchema`, `updateSubtaskSchema`, `SubtaskDto`, and `SubtaskSummaryDto`.
  - Extend `TaskDto` in `src/validation/task.schema.ts` with `subtaskSummary: SubtaskSummaryDto` (`{ total: number; completed: number }`).
- **Database (`src/db/`):**
  - Extend `src/db/schema.ts` with `taskSubtasks` (`task_subtasks` table) and exported row types `SubtaskRow`, `NewSubtaskRow`.
- **Repositories (`src/repositories/`):**
  - New `src/repositories/subtask.repository.ts` for all SQL queries on `task_subtasks`, strictly scoped by `user_id` + `task_id` + `isNull(tasks.deletedAt)` inside transactions where needed.
  - Extend `hydrateTasksWithExecutor` in `src/repositories/task.repository.ts` with a single batched SQL `GROUP BY` aggregate query on `task_subtasks` so `list`, `findById`, `listTrash`, `create`, `update`, `complete`, `restore` all populate `subtaskSummary` with zero N+1 queries.
- **Services (`src/services/`):**
  - New `src/services/subtask.service.ts` enforcing business rules, `NotFoundError` / `ValidationError` mapping, and `toSubtaskDto`.
  - Update `toTaskDto` in `src/services/task.service.ts` to include `subtaskSummary`.
- **Route Handlers (`src/app/api/`):**
  - Thin handlers using `handleRoute()`, `getCurrentUserId()`, `parseJsonBody()`, Zod `.parse()`, and `subtaskService` calls only.
- **Components (`src/components/`):**
  - Fetch helpers in `src/components/tasks/task-client.ts`; UI components call `/api/*` only (never import `services`, `repositories`, or `db`).

---

## 4. Database & Migration Planning

### 4.1 Schema Evaluation: Existing Fields vs. Hierarchy Mechanism

1. **Current `tasks` schema inspection ([src/db/schema.ts](../src/db/schema.ts)):**
   - `tasks` currently has `id`, `userId`, `title`, `description`, `completed`, `dueDate`, `priority`, `projectId`, `deletedAt`, `createdAt`, `updatedAt`.
   - **Finding:** There is **no** `parent_task_id` column, self-referential FK, or `task_subtasks` table in the schema. Therefore, **a new additive Drizzle migration (`0003_*`) is required**.
2. **Evaluation of `task_subtasks` (Approved Option D1 from [WP_1B_IMPLEMENTATION_PLAN.md](WP_1B_IMPLEMENTATION_PLAN.md) §3.2 & §4.D) vs. `tasks.parent_task_id`:**
   - **Selected & Locked Mechanism (`D-046`):** Dedicated flat `task_subtasks` table (`Option D1`), **not** a self-referential `tasks.parent_task_id`.
   - **Why `task_subtasks` is strictly superior and satisfies all constraints:**
     - **Single hierarchy mechanism:** No `parent_task_id` exists in the repo, so `task_subtasks` is the sole hierarchy mechanism.
     - **Structural integrity:** Cycles, self-parenting, and nested subtasks (`depth >= 2`) are **impossible by schema** because `task_subtasks.task_id` only references `tasks.id`. Attempting to pass a `subtaskId` as `:id` to `/api/tasks/:id/subtasks` fails the `tasks` lookup with `404 Not Found`.
     - **Zero query/count pollution:** `GET /api/tasks`, `projectRepository` `taskCount`, `tagRepository` `taskCount`, `TaskStatsCard`, and `GET /api/trash` continue operating exclusively on top-level `tasks` without needing `WHERE parent_task_id IS NULL` guards across every existing query and future WP (`WP-1B-05`–`08`).
     - **Clean Trash & Restore compatibility:** Soft-deleting a parent task (`tasks.deleted_at`) automatically hides its subtasks from active queries (`tasks.deleted_at IS NULL` check) while preserving them intact in `task_subtasks`; restoring the parent restores full subtask access; permanent deletion of the parent (`DELETE /api/trash/:id` or 30-day purge) cascades cleanly via `ON DELETE CASCADE`.
     - **Single-subtask deletion lifecycle clarification:** Per [WP_1B_IMPLEMENTATION_PLAN.md](WP_1B_IMPLEMENTATION_PLAN.md) §3.2 & `AC-1B-007`, individual checklist items (`task_subtasks`) are removed directly from the checklist (`DELETE /api/tasks/:id/subtasks/:subtaskId`), while whole-task soft-delete / 30-day Trash / Restore / permanent delete governs the parent `tasks` record. _(No separate `task_subtasks.deleted_at` Trash queue is added unless explicitly requested by the PO.)_

### 4.2 Exact Schema Changes (`src/db/schema.ts`)

Add table `task_subtasks`:

| Column       | Drizzle Definition                                                              | Constraints & Notes                                                |
| ------------ | ------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `id`         | `uuid('id').defaultRandom().primaryKey()`                                       | UUID PK per `SRS.md` §8                                            |
| `task_id`    | `uuid('task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' })` | FK to parent `tasks.id`; cascades on permanent parent delete/purge |
| `user_id`    | `text('user_id').notNull().default('local-user')`                               | Owner scoping on every query (`FR-TASK-010`, `SECURITY.md` T2/T3)  |
| `title`      | `varchar('title', { length: 200 }).notNull()`                                   | Trimmed `1..200` chars                                             |
| `completed`  | `boolean('completed').notNull().default(false)`                                 | Default pending                                                    |
| `position`   | `integer('position').notNull().default(0)`                                      | Zero-based checklist order                                         |
| `created_at` | `timestamp('created_at', { withTimezone: true }).notNull().defaultNow()`        | UTC `timestamptz`                                                  |
| `updated_at` | `timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()`        | UTC `timestamptz`                                                  |

**Indexes on `task_subtasks`:**

1. `task_subtasks_user_task_pos_idx`: `index('task_subtasks_user_task_pos_idx').on(table.userId, table.taskId, table.position, table.createdAt)` — accelerates ordered subtask listing and parent-scoped ownership lookups.
2. `task_subtasks_task_completed_idx`: `index('task_subtasks_task_completed_idx').on(table.taskId, table.completed)` — accelerates single-query `GROUP BY` summary counts (`total`, `completed`) across `1,000` tasks (`NFR-PERF-001`).

_(Optional DB-level check or service/schema enforcement: `position >= 0` enforced by integer validation and service ordering.)_

### 4.3 SQL Migration Strategy, Compatibility & Rollback

- **Migration Type:** 100% additive (`CREATE TABLE "task_subtasks"`, `ALTER TABLE ... ADD CONSTRAINT ... ON DELETE CASCADE`, `CREATE INDEX ...`). Zero edits to `tasks`, `projects`, `tags`, or `task_tags` rows; existing tasks seamlessly report `subtaskSummary: { total: 0, completed: 0 }`.
- **Test-First Migration Procedure ([PROCESS.md](PROCESS.md) §3):**
  1. Back up `planora_dev` with `pg_dump` before applying schema changes.
  2. Update `src/db/schema.ts` and run `npm.cmd run db:generate` to produce `drizzle/0003_*.sql`.
  3. Inspect generated SQL to confirm purely additive DDL.
  4. Apply to `planora_test` first: `$env:DRIZZLE_TARGET = 'test'; npm.cmd run db:migrate; Remove-Item Env:DRIZZLE_TARGET`.
  5. Run full integration suite against `planora_test`.
  6. Apply to `planora_dev`: `npm.cmd run db:migrate`.
- **Rollback Strategy ([WP_1B_IMPLEMENTATION_PLAN.md](WP_1B_IMPLEMENTATION_PLAN.md) §9.2):**
  - _Safe code-level rollback:_ Reverting application commits leaves `task_subtasks` dormant in PostgreSQL with zero data loss or impact on `tasks`.
  - _Schema rollback (only with explicit PO approval):_ Export `task_subtasks` rows first, then `DROP TABLE "task_subtasks"`.

---

## 5. Parent-Child Integrity & Completion State Machine

### 5.1 Parent Completion Rules (`D-046` + `PO-1B-EDGE-05`)

| Event / Operation                                                                                       | Subtask State Change                         | Parent `tasks.completed` Behavior                                                                                                                        |
| ------------------------------------------------------------------------------------------------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Create subtask (`completed: false`) on pending parent                                                   | Added at end (`position = max + 1`)          | Remains `false`.                                                                                                                                         |
| Create subtask (`completed: false`) on **already completed** parent                                     | Added at end (`completed: false`)            | Remains `true` (symmetric with `PO-1B-EDGE-05`: never auto-reopens parent).                                                                              |
| Complete a subtask (`completed: true`) while other subtasks remain `false`                              | Subtask becomes `true`                       | Remains unchanged (`false` stays `false`; `true` stays `true`).                                                                                          |
| Complete the **final remaining** incomplete subtask (`remainingPending === 0`, `total >= 1`)            | Subtask becomes `true`                       | **Auto-completes** parent (`tasks.completed = true`, `tasks.updatedAt = now`) inside the same DB transaction (`D-046`).                                  |
| Complete a subtask when parent is **already `completed: true`**                                         | Subtask becomes `true`                       | Remains `true` (idempotent).                                                                                                                             |
| Reopen a completed subtask (`completed: false`)                                                         | Subtask becomes `false`                      | **Never auto-reopens parent** (`PO-1B-EDGE-05`).                                                                                                         |
| Delete a subtask when `remainingTotal === 0` (parent drops from `1 -> 0` subtasks)                      | Subtask removed                              | Remains unchanged (a parent with `0` subtasks is a normal standalone task and is **not** auto-completed).                                                |
| Delete an incomplete subtask when `remainingTotal >= 1` and `remainingPending === 0`                    | Subtask removed                              | **Auto-completes** parent inside the same transaction so the `D-046` invariant ("all existing subtasks complete => parent complete") holds consistently. |
| Manual parent completion (`POST /api/tasks/:id/complete` or `PATCH /api/tasks/:id { completed: true }`) | Unchanged (incomplete subtasks stay `false`) | Allowed independently (`PO-1B-EDGE-05`).                                                                                                                 |
| Manual parent reopen (`PATCH /api/tasks/:id { completed: false }`)                                      | Unchanged                                    | Parent becomes `false`.                                                                                                                                  |

### 5.2 Parent-Child Integrity, Deletion & Trash/Restore Lifecycle

1. **No Self-Parenting / No Cycles / No Nested Subtasks:**
   - Enforced structurally by `task_subtasks.task_id -> tasks.id` (`NOT NULL`).
   - Explicitly verified at runtime: if a caller passes any UUID that is not an active `tasks.id` owned by `userId` (including a `subtask.id`), the parent lookup fails with `404 Not Found`.
2. **Parent Deletion & Cascade Safety (`ON DELETE CASCADE` Scope):**
   - **Soft-delete (`taskRepository.softDelete`, `DELETE /api/tasks/:id`):** Executes `UPDATE tasks SET deleted_at = $now, updated_at = $now WHERE id = $id AND user_id = $userId AND deleted_at IS NULL`. Because this is a SQL `UPDATE` (not `DELETE FROM tasks`), PostgreSQL `ON DELETE CASCADE` **does NOT trigger**. All `task_subtasks` rows remain completely intact.
   - **Normal Trash operations (`GET /api/trash`, `POST /api/tasks/:id/restore`, `UndoToast`):** `taskRepository.listTrash` hydrates `subtaskSummary` via `hydrateTasksWithExecutor` without altering or removing any `task_subtasks` rows, preserving subtask progress visibility in `TrashView` and full data across restore.
   - **Actual database deletion (`ON DELETE CASCADE` fires ONLY here):**
     1. _Explicit permanent delete (`DELETE /api/trash/:id` -> `taskRepository.hardDelete`):_ Executes `DELETE FROM tasks WHERE id = $id AND user_id = $userId AND deleted_at IS NOT NULL`, causing PostgreSQL to cascade-delete all associated `task_subtasks` rows atomically.
     2. _30-day lazy permanent purge (`purgeExpiredTrashWithExecutor`, invoked inside `listTrash`, `restore`, and `hardDelete` transactions):_ Executes `DELETE FROM tasks WHERE user_id = $userId AND deleted_at IS NOT NULL AND deleted_at <= $cutoff`, causing PostgreSQL to cascade-delete all `task_subtasks` belonging to expired parents.
   - **Post-30-day purge behavior:** After lazy purge removes an expired parent and cascades its `task_subtasks`, zero rows remain in either table; any subsequent `GET /api/tasks/:id`, `POST /api/tasks/:id/restore`, or `/api/tasks/:id/subtasks*` returns `404 Not Found`.
3. **Trash & Restore Coupling (Parent + Children as One Unit):**
   - **Trashed & restored together:** `task_subtasks` has no separate `deleted_at` column; soft-deleting a parent task hides the parent and its entire checklist from all active queries together, and restoring the parent via `POST /api/tasks/:id/restore` brings back the parent and all preserved subtasks in their exact pre-trash `completed` states.
   - **No orphaned active subtasks:** `task_subtasks.task_id` is `NOT NULL REFERENCES tasks(id) ON DELETE CASCADE`, making DB-level orphans impossible. Every subtask read/write endpoint joins or locks `tasks` with `isNull(tasks.deletedAt)` and `eq(tasks.userId, userId)`, so subtasks of a trashed parent can never be read or mutated (`404 Not Found`).
   - **No independent child restoration into invalid state:** No `/api/tasks/:id/subtasks/:subtaskId/restore` endpoint exists. Children cannot be restored while their parent remains trashed, and existing `WP-1B-02` behavior (`DELETE /api/tasks/:id` -> `204`, `GET /api/tasks/:id` -> `404` while trashed, idempotent `POST /api/tasks/:id/restore` -> `200`, `DELETE /api/trash/:id` -> `204`) is 100% preserved.
4. **Projects & Tags Integration:**
   - Subtasks inherit no separate project/tag columns; parent `projectId` and `tags[]` remain intact across all subtask mutations, auto-completion, soft-delete, and restore.
   - `project.taskCount` and `tag.taskCount` continue counting active parent tasks only.

### 5.3 Concurrency & Transaction Safety (`NFR-REL-002`)

- **Database Dialect & Drizzle Capabilities Verified:**
  - [drizzle.config.ts](../drizzle.config.ts) specifies `dialect: 'postgresql'` targeting local PostgreSQL `18.4` (`planora_dev`, `planora_test`).
  - [src/db/client.ts](../src/db/client.ts) uses `drizzle-orm/node-postgres` (`drizzle-orm@^0.45.4` over `pg.Pool`) providing `db.transaction(async (tx) => ...)`.
  - Verified in `node_modules/drizzle-orm/pg-core/query-builders/select.d.ts`: Drizzle `pg-core` natively supports `.for('update')` (`LockStrength = 'update'`), emitting PostgreSQL `SELECT ... FOR UPDATE`.
- **Race condition prevented:** Under PostgreSQL `READ COMMITTED`, two simultaneous requests completing the final two pending subtasks (`Promise.all([patch(S1, true), patch(S2, true)])`) would otherwise read stale uncommitted state of the sibling row and fail to auto-complete the parent.
- **Transaction-Safe Algorithm (for `create`, `update`, `delete` in `subtask.repository.ts`):**
  1. Open `db.transaction(async (tx) => ...)`.
  2. **Lock parent row first:**
     ```ts
     const [parent] = await tx
       .select()
       .from(tasks)
       .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId), isNull(tasks.deletedAt)))
       .limit(1)
       .for('update');
     ```
     If `!parent`, return `{ status: 'task_not_found' }` (`404`).
  3. **Verify & mutate target subtask** (`eq(taskSubtasks.id, subtaskId)` + `eq(taskSubtasks.taskId, taskId)` + `eq(taskSubtasks.userId, userId)`), or check `count(*) < 50` and insert at `COALESCE(MAX(position), -1) + 1` on `create`.
  4. **Recompute aggregate counts inside the same locked transaction:**
     `SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE NOT completed)::int AS pending FROM task_subtasks WHERE task_id = $taskId AND user_id = $userId`.
  5. **Evaluate parent completion (`D-046` & `PO-1B-EDGE-05`):**
     - When `total > 0 && pending === 0 && !parent.completed` (triggered on subtask completion or deleting a pending subtask while completed subtasks remain): `UPDATE tasks SET completed = true, updated_at = $now WHERE id = $taskId AND user_id = $userId`.
     - Never auto-reopen `parent.completed` when a subtask is unchecked (`PO-1B-EDGE-05`) or when a new pending subtask is added.
  6. **Hydrate & return updated DTOs**, then commit.
- **Guarantees:**
  1. Concurrent completions on the same parent serialize cleanly at Step 2; the second transaction blocks until the first commits, then observes the committed `S1.completed = true` in Step 4 and deterministically sets `tasks.completed = true`.
  2. Concurrent `POST /subtasks` requests serialize cleanly when checking `count(*) < 50`, preventing race-condition bypass of `MAX_SUBTASKS_PER_TASK = 50`.
  3. Consistent lock order (`tasks` parent row first -> `task_subtasks` row -> `tasks` completion update) eliminates deadlocks.

---

## 6. REST API Contract Plan

All routes use `handleRoute()`, attach `x-request-id`, derive `userId = getCurrentUserId()`, parse UUID params with Zod (`400 VALIDATION_ERROR`), and return `404 NOT_FOUND` when the parent task or subtask is missing, foreign, or trashed.

### 6.1 Shared DTOs

- **`SubtaskDto`:**
  ```json
  {
    "id": "423e4567-e89b-42d3-a456-426614174000",
    "taskId": "123e4567-e89b-42d3-a456-426614174000",
    "userId": "local-user",
    "title": "Draft database migration",
    "completed": false,
    "position": 0,
    "createdAt": "2026-12-17T10:00:00.000Z",
    "updatedAt": "2026-12-17T10:00:00.000Z"
  }
  ```
- **`TaskDto` addition:**
  ```json
  "subtaskSummary": {
    "total": 4,
    "completed": 2
  }
  ```

### 6.2 Endpoints (Minimal, Non-Redundant Set)

| Method & Path                               | Request Schema                                                                                       | Response DTO & Status                                                                                                           | Transaction / Idempotency                                                                                                                                                                         | Errors                                                                                                          |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `GET /api/tasks/:id/subtasks`               | Path: `id` (`taskIdSchema`)                                                                          | `200 OK`: `{ "task": TaskDto, "subtasks": SubtaskDto[] }` ordered by `(position ASC, createdAt ASC, id ASC)`                    | Read-only consistent query; idempotent                                                                                                                                                            | `400` (`VALIDATION_ERROR`), `404` (`NOT_FOUND` if parent missing/foreign/trashed)                               |
| `POST /api/tasks/:id/subtasks`              | Path: `id` (`taskIdSchema`); Body: `{ "title": string }` (`trim`, `1..200` chars)                    | `201 Created`: `{ "subtask": SubtaskDto, "task": TaskDto }`                                                                     | Single `tx` with parent `FOR UPDATE`; checks `count < 50`; inserts at `COALESCE(MAX(position), -1) + 1`; touches parent `updatedAt`; non-idempotent                                               | `400` (invalid body or `>= 50` subtasks), `404` (missing/foreign/trashed parent or `subtaskId` passed as `:id`) |
| `PATCH /api/tasks/:id/subtasks/:subtaskId`  | Path: `id`, `subtaskId` (`UUID`); Body (`>= 1` field): `{ "title"?: string, "completed"?: boolean }` | `200 OK`: `{ "subtask": SubtaskDto, "task": TaskDto }`                                                                          | Single `tx` with parent `FOR UPDATE`; updates subtask; evaluates auto-complete (`D-046` / `PO-1B-EDGE-05`); **idempotent** on repeat `{ completed: true }` / `{ completed: false }` / `{ title }` | `400` (invalid UUID or empty/invalid body), `404` (parent or subtask missing/foreign, or parent trashed)        |
| `DELETE /api/tasks/:id/subtasks/:subtaskId` | Path: `id`, `subtaskId` (`UUID`)                                                                     | `200 OK`: `{ "task": TaskDto }` _(matches `DELETE /api/tasks/:id/tags/:tagId` precedent by returning updated parent `TaskDto`)_ | Single `tx` with parent `FOR UPDATE`; deletes subtask; re-evaluates auto-complete if `remainingTotal >= 1 && remainingPending === 0`; touches parent `updatedAt`                                  | `400` (invalid UUID), `404` (parent or subtask missing/foreign, or parent trashed)                              |

_(No standalone `/api/subtasks/:subtaskId` endpoints and no `POST /api/tasks/:id/subtasks/reorder` endpoint are created in Lean V1; scoping under `/api/tasks/:id/subtasks` guarantees explicit parent ownership validation while deterministic `position ASC, created_at ASC, id ASC` ordering keeps V1 simple.)_

---

## 7. Frontend & UX Plan

### 7.1 UI Architecture & Components

1. **New `src/components/tasks/SubtaskChecklist.tsx` (Reusable Checklist Widget):**
   - Rendered inside:
     - **Expandable drawer on `TaskItem.tsx`** (below the task row when expanded).
     - **`TaskFormDialog.tsx`** (edit mode section below Tags / above Completed checkbox, so users opening Edit Task can also view/add/toggle subtasks without closing the modal).
   - **Data loading:** Uses SWR key `/api/tasks/${task.id}/subtasks` **only when expanded or when editing in `TaskFormDialog`** (lazy fetch avoids loading subtask arrays for all tasks on initial page render). Revalidates both the subtask key and `onTasksChanged` (`/api/tasks*`) after any mutation so `subtaskSummary` and `task.completed` stay synchronized everywhere.
   - **Interactive States:**
     - **Progress indicator:** Compact pill on `TaskItem.tsx` (`{completed}/{total}`, e.g. `2/4`) with subtle styling (`--card-alt-bg`, `--border-color`, `--text-color`), plus a dedicated expand/collapse toggle button (`aria-expanded`, `aria-controls`, `min-h-[44px] min-w-[44px]` on mobile). Even tasks with `0` subtasks have a subtle `+ Subtasks` / expand trigger inside `TaskItem` (or via `Edit`) without cluttering the row.
     - **Subtask creation input:** Inline form (`placeholder="Add a subtask..."`, `maxLength={200}`, `Add` button disabled when empty/busy/at 50-item cap, inline error banner if limit reached or validation fails).
     - **Completion checkbox:** Accessible button/checkbox (`min-h-[44px] min-w-[44px]` touch target on mobile, `aria-pressed` / `<input type="checkbox">`, strikethrough + `--muted-color` when completed).
     - **Inline editing:** Clicking a subtask's Edit button (or activating title edit) turns the row into a compact inline input (`Enter` or `Save` commits `PATCH`, `Escape` cancels cleanly, empty title blocked with inline error).
     - **Deterministic ordering (No drag/drop, no manual reorder controls in V1):** Subtasks render in deterministic creation/position order (`position ASC, createdAt ASC, id ASC`), keeping checklist rows uncluttered on `360px` mobile screens with `>= 44×44px` touch targets.
     - **Delete button:** Uses `--danger-fg` / `--danger-hover-bg` tokens and calls `DELETE /api/tasks/:id/subtasks/:subtaskId`.
     - **Empty / Loading / Error states:**
       - Loading: compact 2-row skeleton matching `TaskList` tokens.
       - Error: inline alert with `Retry` button (`role="alert"`).
       - Empty: concise `"No subtasks yet. Add steps below to break down this task."`
     - **Live region announcement (`aria-live="polite"`):** Announces when completing the final subtask automatically completes the parent task (e.g., `"All subtasks completed. Task marked as completed."`).

### 7.2 Visual & Responsive Guardrails Preserved

- **Zero `backdrop-blur` / glassmorphism**, **zero green accents**, **zero corner botanicals**, **preserve original emojis/icons**.
- **Themes & Periods:** Uses existing `--card-bg`, `--card-alt-bg`, `--border-color`, `--text-color`, `--muted-color`, `--input-bg`, `--scene-accent`, `--danger-fg`, `--danger-hover-bg`, `--focus-ring` across `Light`, `Dark`, and `System` modes and all 4 sky periods.
- **Responsive `360px`+:** Checklist container wraps cleanly on `360px` mobile with `min-w-0 flex-1 break-words`, zero horizontal overflow, and `>= 44×44px` mobile touch targets.
- **TrashView preservation:** `TrashView.tsx` can display the `subtaskSummary` pill (`e.g. 2/4 subtasks`) read-only if `total > 0`, confirming subtasks remain preserved while in Trash.

---

## 8. Security & Reliability Verification Plan

| Control / Threat (`SECURITY.md`)                      | `WP-1B-04` Enforcement                                                                                                                                                                               | Verification                                                                                                          |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| **Cross-user access & IDOR (`T2`, `T3`)**             | `userId` derived solely from `getCurrentUserId()`. Every query scopes by `eq(tasks.userId, userId)` and `eq(taskSubtasks.userId, userId)`. Foreign parent/subtask returns `404` (never `403`/`409`). | 2-user integration tests across `GET`, `POST`, `PATCH`, `DELETE`.                                                     |
| **Nesting / cycle / self-parent rejection**           | `task_subtasks.task_id` references `tasks.id` only; passing a `subtaskId` as parent `:id` returns `404`.                                                                                             | Integration test passing `subtask.id` as `:id` to `POST /api/tasks/:id/subtasks`.                                     |
| **Concurrent completion consistency (`NFR-REL-002`)** | Parent `tasks` row locked `FOR UPDATE` at start of `db.transaction` before mutating `task_subtasks` and evaluating auto-complete.                                                                    | `Promise.all` integration test completing the last 2 subtasks simultaneously -> parent `completed === true` reliably. |
| **Cap & input DoS (`T10`, `PO-1B-EDGE-07`)**          | Zod enforces `title` `1..200`, valid UUIDs; locked tx enforces `MAX_SUBTASKS_PER_TASK = 50`.                                                                                                         | Unit & integration negative tests (empty title, `>200` chars, invalid UUID, 51st subtask rejected with `400`).        |
| **Trash / Restore consistency**                       | Subtask routes check `isNull(tasks.deletedAt)` on parent; trashed parent rejects all subtask reads/writes with `404`; restore preserves subtasks; permanent delete / 30-day purge cascades.          | Integration Trash + Subtask + 30-day purge lifecycle test.                                                            |
| **XSS prevention (`T9`)**                             | Subtask titles rendered as plain JSX text only; zero `dangerouslySetInnerHTML`.                                                                                                                      | Code review & UI inspection.                                                                                          |
| **Transaction rollback (`NFR-REL-002`)**              | Parent `FOR UPDATE` + single-transaction mutations ensure failed writes/cap rejections roll back cleanly without partial updates.                                                                    | Integration cap-limit & concurrent `Promise.all` tests.                                                               |

---

## 9. Testing Strategy

_(Note: `TD-TEST-002` remains open until measurable source-mapped V8 coverage tooling is configured; no fabricated coverage percentages are claimed.)_

### 9.1 Unit Tests (`tests/unit/`)

- **`tests/unit/subtask.schema.test.ts`:**
  - `createSubtaskSchema`: trims whitespace, rejects empty/`>200` char title.
  - `updateSubtaskSchema`: rejects empty `{}` payload, validates partial `title` / `completed`.
  - `subtaskIdSchema`: rejects non-UUID strings.
- **`tests/unit/subtask.service.test.ts`:**
  - `list`, `create`, `update`, `delete` happy paths + DTO serialization (`ISO` timestamps).
  - `NotFoundError` (`404`) when parent task missing/foreign/trashed or subtask missing.
  - `ValidationError` (`400`) on `>50` subtasks limit.
  - Parent auto-completion vs. `PO-1B-EDGE-05` reopen rule assertions on returned `task` DTO.
- **Extend `tests/unit/task.service.test.ts`:**
  - Assert `subtaskSummary` (`{ total, completed }`) serialization in `toTaskDto` / `toTrashedTaskDto`.

### 9.2 Integration Tests (`tests/integration/subtasks-api.test.ts` against `planora_test`)

1. **Full lifecycle & deterministic ordering:** Create parent -> create 3 subtasks -> verify monotonic `position` (`0, 1, 2`) and deterministic order -> update title -> delete middle subtask -> verify remaining order and `subtaskSummary`.
2. **2-user isolation & IDOR:** User A creates task + subtasks; User B gets `404` on `GET`, `POST`, `PATCH`, `DELETE` using User A's `taskId` or `subtaskId`.
3. **Anti-nesting / self-parenting:** Passing a `subtaskId` as `:id` to `POST /api/tasks/:id/subtasks` returns `404` and writes 0 rows.
4. **Parent auto-completion (`D-046`) & `PO-1B-EDGE-05`:**
   - Completing 1 of 2 subtasks keeps parent `completed: false`.
   - Completing 2 of 2 subtasks transitions parent to `completed: true`.
   - Reopening 1 subtask (`completed: false`) keeps parent `completed: true`.
   - Adding a new subtask to an already-completed parent keeps parent `completed: true`.
   - Manually completing parent (`POST /api/tasks/:id/complete`) while subtasks are pending leaves incomplete subtasks `false`.
   - Deleting the last remaining subtask (`1 -> 0`) does NOT auto-complete parent; deleting the sole pending subtask when another completed subtask remains (`2 -> 1` completed) DOES auto-complete parent.
5. **Concurrent completion consistency (`Promise.all`):**
   - Seed parent `P` (`completed: false`) with 2 pending subtasks `S1`, `S2`.
   - Execute `await Promise.all([patch(P.id, S1.id, { completed: true }), patch(P.id, S2.id, { completed: true })])`.
   - Assert both requests return `200`, `GET /api/tasks/${P.id}` returns `task.completed === true` and `subtaskSummary: { total: 2, completed: 2 }`, and both subtasks are `completed: true`.
6. **50-subtask cap (including concurrency):** 50th subtask succeeds (`201`); 51st fails (`400`) leaving count at `50`; concurrent `Promise.all` at 49 subtasks admits only 1 (`201`) and rejects the other (`400`).
7. **Trash / Restore / 30-day Purge / Cascade + Projects & Tags preservation:**
   - Task with Project, Tags, and 2 Subtasks moved to Trash (`DELETE /api/tasks/:id`) -> `/api/tasks/:id/subtasks` returns `404`, `task_subtasks` rows remain in DB, `GET /api/trash` shows `subtaskSummary: { total: 2, completed: ... }` -> `POST /api/tasks/:id/restore` restores task with Project, Tags, and all 2 Subtasks intact -> move to Trash again -> `DELETE /api/trash/:id` cascades `task_subtasks` (`0` rows left in DB).
   - Also verify 30-day lazy purge (`deleted_at <= now - 30 days`) cascades `task_subtasks` (`0` rows left) and subsequent restore/subtask access returns `404`.
8. **1,000-task list latency (`NFR-PERF-001`):** Verify `GET /api/tasks` with batched `subtaskSummary` SQL aggregation across 1,000 tasks remains `< 300ms`.

### 9.3 Regression & Visual Audit Gates

- Re-run all existing unit (`tests/unit/*`) and integration (`health.test.ts`, `task.repository.test.ts`, `tasks-api.test.ts`, `projects-tags-api.test.ts`) suites.
- Run `npx.cmd prettier --check`, `npm.cmd run lint`, `npm.cmd run typecheck`, and `npm.cmd run build` (sequentially, never `typecheck` concurrent with `build`).
- Live Chrome DevTools isolated-context audit across `360px`, `768px`, `1024px`, `1440px`, all 4 sky periods (`?previewPeriod=*`), `System`/`Light`/`Dark` themes, `prefers-reduced-motion`, keyboard navigation, zero console/hydration errors, zero failed requests, and DB cleanup afterward.

---

## 10. Dependency-Ordered Implementation Sequence

| Step    | Objective                                                                                                  | Files / Layers Expected                                                                                                                      | Dependencies               | Acceptance Criteria                                                                                             | Test Evidence                                                      | Stop Condition                                                         |
| ------- | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| **4.1** | Add `task_subtasks` schema & test-first Drizzle migration `0003`                                           | `src/db/schema.ts`, `drizzle/0003_*.sql`, `drizzle/meta/*`                                                                                   | Approved plan (`WP-1B-04`) | Purely additive DDL; applied to `planora_test` then `planora_dev`                                               | Migration applies cleanly on both DBs; existing rows intact        | Stop if generated SQL proposes destructive changes to `tasks`          |
| **4.2** | Define Zod schemas & DTO contracts (`subtaskSummary` on `TaskDto`)                                         | `src/validation/subtask.schema.ts`, `src/validation/task.schema.ts`                                                                          | Step 4.1                   | `MAX_SUBTASKS_PER_TASK = 50`, title `1..200`, `subtaskIdSchema`, `createSubtaskSchema`, `updateSubtaskSchema`   | `tests/unit/subtask.schema.test.ts` passes                         | Stop if Zod contract breaks existing `TaskDto` consumers               |
| **4.3** | Implement `subtaskRepository` + batched `subtaskSummary` hydration in `taskRepository`                     | `src/repositories/subtask.repository.ts`, `src/repositories/task.repository.ts`                                                              | Steps 4.1, 4.2             | `.for('update')` parent lock, `user_id` + `deleted_at IS NULL` guards, `GROUP BY` summary hydration             | Integration repo/API tests pass (`planora_test`)                   | Stop if `eslint.config.mjs` layer boundaries fail or N+1 queries occur |
| **4.4** | Implement `subtaskService` & update `toTaskDto`                                                            | `src/services/subtask.service.ts`, `src/services/task.service.ts`                                                                            | Steps 4.2, 4.3             | `D-046` auto-complete + `PO-1B-EDGE-05` reopen rules enforced cleanly                                           | `tests/unit/subtask.service.test.ts` & `task.service.test.ts` pass | Stop if any business logic leaks into routes or tools                  |
| **4.5** | Add REST route handlers & update `docs/API.md`                                                             | `src/app/api/tasks/[id]/subtasks/route.ts`, `[subtaskId]/route.ts`, `docs/API.md`                                                            | Step 4.4                   | Thin routes via `handleRoute`, uniform error envelope, `404` on foreign/trashed parent                          | `tests/integration/subtasks-api.test.ts` + full regression pass    | Stop if any 2-user isolation or `Promise.all` concurrency test fails   |
| **4.6** | Build client helpers, `SubtaskChecklist.tsx`, and integrate into `TaskItem`, `TaskFormDialog`, `TrashView` | `src/components/tasks/task-client.ts`, `SubtaskChecklist.tsx`, `TaskItem.tsx`, `TaskFormDialog.tsx`, `TrashView.tsx`, `PlanoraWorkspace.tsx` | Step 4.5                   | Expandable checklist, `2/4` badge, inline edit, deterministic order, `360px` zero overflow, Light/Dark contrast | Chrome DevTools audit across `360`–`1440px`, 4 periods, 3 themes   | Stop on any console/hydration error, overflow, or contrast violation   |
| **4.7** | Final verification gates & doc closure                                                                     | `docs/PHASES.md`, `docs/ARCHITECTURE.md`, `docs/TECHNICAL_DEBT.md`, `docs/REPO_MEMORY.md`                                                    | Step 4.6                   | `prettier`, `lint`, `typecheck`, `test`, `test:integration`, `build`, Chrome audit all pass after final edit    | All checks green; clean `git status` (no `.env*`)                  | Do not start `WP-1B-05`; wait for commit/next-WP approval              |

---

## 11. Risks & Traceability

### 11.1 Key Risks & Mitigations

1. **Concurrent subtask completion skew:** Mitigated by acquiring `SELECT ... FOR UPDATE` on the parent `tasks` row inside `db.transaction` before updating `task_subtasks` (`AC-1B-005`, Step 4.3).
2. **N+1 latency regression on 1,000-task list (`NFR-PERF-001`):** Mitigated by single `GROUP BY` aggregate query in `hydrateTasksWithExecutor` and lazy per-task subtask array fetching only when expanded.
3. **Mobile `360px` row crowding in `TaskItem.tsx`:** Mitigated by keeping the collapsed row indicator to a compact `{completed}/{total}` pill + expand toggle and wrapping checklist controls inside a clean full-width drawer below the row header.
4. **Stale parent state after subtask auto-complete:** Mitigated by returning `{ subtask, task }` / `{ task }` from subtask mutation endpoints and revalidating `/api/tasks*` SWR keys immediately.

### 11.2 Requirements Traceability

| Requirement / Decision                                        | Plan Section        | Target Acceptance Criteria                                                          |
| ------------------------------------------------------------- | ------------------- | ----------------------------------------------------------------------------------- |
| `FR-EXT-002`                                                  | §§2–10              | `AC-1B-005`, `AC-1B-007` (`AC-1B-006` manual reorder deferred for Lean V1 per §2.3) |
| `D-046` (Flat `depth = 1`, auto-complete parent)              | §§4.1, 5.1, 5.3     | `AC-1B-005`                                                                         |
| `PO-1B-EDGE-05` (Independent parent complete; no auto-reopen) | §5.1                | `AC-1B-005`                                                                         |
| `PO-1B-EDGE-07` (`50` subtasks/task cap)                      | §§3, 5.3, 6.2       | `AC-1B-005`                                                                         |
| `FR-EXT-005` / `WP-1B-02` (Trash & Restore coupling)          | §§4.1, 5.2, 8       | `AC-1B-007`                                                                         |
| `FR-EXT-001` / `WP-1B-03` (Projects & Tags preservation)      | §§4.1, 5.2, 9.2     | Regression + integration tests                                                      |
| `NFR-PERF-001`, `NFR-REL-002`, `NFR-SEC-001`, `NFR-A11Y-001`  | §§4.2, 5.3, 7, 8, 9 | `AC-1B-004`, `AC-1B-023`, `AC-1B-024`                                               |

---

## 12. Final Planning-Readiness Audit

| Audit Criterion                                           | Status   | Evidence / Rationale                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| All requirements trace to approved decisions              | **PASS** | `FR-EXT-002` traces directly to `Confirmed` `D-046` and approved V1 defaults `PO-1B-EDGE-05` & `PO-1B-EDGE-07` in [SRS.md](SRS.md) §15.                                                                                                                                                                                                                                                                                                                               |
| No unresolved critical product decisions                  | **PASS** | All core rules (flat checklist, auto-complete parent, independent manual completion, non-reopening on subtask uncheck, 50-item cap, 0-subtask behavior, completed-parent add behavior, concurrent locking) are unambiguously specified in §5.1–§5.3. _(Note: single checklist-item delete follows the already-approved [WP_1B_IMPLEMENTATION_PLAN.md](WP_1B_IMPLEMENTATION_PLAN.md) §3.2 / `AC-1B-007` direct-delete model while parent tasks govern Trash/Restore.)_ |
| No conflict with `WP-1B-01` through `WP-1B-03`            | **PASS** | Reuses `WP-1B-01` theme tokens, hooks cleanly into `WP-1B-02` `tasks.deleted_at` Trash/Restore/cascade, and preserves `WP-1B-03` Projects/Tags and `project.taskCount`/`tag.taskCount`.                                                                                                                                                                                                                                                                               |
| No accidental expansion into `WP-1B-05` or later packages | **PASS** | Zero Today/Upcoming, Bulk, Recurrence, Calendar, or Phase 2+ AI/agent code is included.                                                                                                                                                                                                                                                                                                                                                                               |
| Migration approach is safe                                | **PASS** | `0003` migration is 100% additive (`CREATE TABLE task_subtasks` + indexes + `ON DELETE CASCADE`), test-first on `planora_test` before `planora_dev`, with non-destructive rollback documented in §4.3.                                                                                                                                                                                                                                                                |
| Parent-child lifecycle behavior is unambiguous            | **PASS** | State matrix (§5.1), integrity rules (§5.2), and `FOR UPDATE` concurrency serialization (§5.3) cover every edge case.                                                                                                                                                                                                                                                                                                                                                 |
| Acceptance criteria are objectively testable              | **PASS** | Mapped to concrete unit, integration, `Promise.all` concurrency, isolation, latency, and Chrome DevTools checks in §9 & §10 (`AC-1B-005`, `AC-1B-007`, `AC-1B-022`–`024`; `AC-1B-006` manual reorder deferred for Lean V1 per §2.3).                                                                                                                                                                                                                                  |

---

**WP-1B-04 — PLANNING COMPLETE — AWAITING PRODUCT OWNER APPROVAL**
