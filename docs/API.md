# Planora REST API Reference

**Scope:** Phase 0 (`Health`) + Phase 1 (`Tasks` Classic CRUD) + Phase 1B `WP-1B-02`–`WP-1B-08` (`Trash`, `Projects` & `Tags`, `Subtasks`, `Today` & `Upcoming`, `Bulk Operations`, `Recurring Tasks Engine`, `Calendar`) + Phase 2–4 (`Chat` Streaming Tools & `Usage`) + Phase 5 (`Conversations` Persistence).  
**Base URL:** `http://localhost:3000`  
**User Scoping:** All `/api/tasks*`, `/api/recurrences*`, `/api/trash*`, `/api/projects*`, `/api/tags*`, `/api/chat`, `/api/conversations*`, and `/api/usage*` endpoints derive `userId` server-side via `getCurrentUserId()` (never from query parameters, headers, or request bodies).

---

## Common Contracts

### Request ID

Every response includes an `x-request-id` header (`UUID v4`) for server log correlation.

### Error Envelope

All non-2xx API errors follow one uniform JSON format:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request input",
    "details": {
      "title": ["Title is required"]
    }
  }
}
```

| Error Code          | HTTP Status | Meaning                                                                                                                            |
| ------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `VALIDATION_ERROR`  | `400`       | Request body, path parameter, or query parameter failed Zod validation.                                                            |
| `UNAUTHORIZED`      | `401`       | Missing, expired, or revoked user session on protected routes (Phase 8 `WP-8B`; see [AUTH_ARCHITECTURE.md](AUTH_ARCHITECTURE.md)). |
| `NOT_FOUND`         | `404`       | Resource does not exist or belongs to a different user.                                                                            |
| `CONFLICT`          | `409`       | Invalid state transition.                                                                                                          |
| `RATE_LIMITED`      | `429`       | Upstream rate limit or reserved per-route rate limiting.                                                                           |
| `BUDGET_EXCEEDED`   | `429`       | Monthly ₹25 application-level AI estimated budget reached (`100%`, `D-019`); Classic Mode remains active.                          |
| `MODEL_UNAVAILABLE` | `503`       | AI provider failure, missing API key, or Free-Tier quota exhausted across eligible models (generic message).                       |
| `INTERNAL`          | `500`       | Unexpected server error (generic message; details logged server-side only).                                                        |

---

## Health

### `GET /api/health`

Returns application and PostgreSQL connection health.

- **Responses:**
  - `200 OK`:
    ```json
    {
      "status": "ok",
      "app": "ok",
      "database": "connected",
      "timestamp": "2026-12-16T10:30:00.000Z"
    }
    ```
  - `503 Service Unavailable`: `"status": "degraded"`, `"database": "disconnected"`.

---

## Tasks

### Task Resource (`TaskDto`)

```json
{
  "id": "123e4567-e89b-42d3-a456-426614174000",
  "userId": "local-user",
  "title": "Plan project structure",
  "description": "Review SRS and Architecture docs",
  "completed": false,
  "dueDate": "2026-12-17T11:30:00.000Z",
  "priority": "HIGH",
  "projectId": null,
  "project": null,
  "tags": [],
  "subtaskSummary": {
    "total": 0,
    "completed": 0
  },
  "recurrence": null,
  "createdAt": "2026-12-16T10:00:00.000Z",
  "updatedAt": "2026-12-16T10:00:00.000Z"
}
```

---

### `GET /api/tasks`

List active (non-trashed) tasks owned by the current user with optional filters, search, and sorting.

- **Query Parameters (all optional):**
  - `status`: `'all'` (default) | `'pending'` | `'completed'`
  - `priority`: `'LOW'` | `'MEDIUM'` | `'HIGH'`
  - `projectId`: `'unassigned'` or Project UUID (`WP-1B-03`)
  - `tagId`: Tag UUID (`WP-1B-03`)
  - `dueBefore`: ISO 8601 datetime with offset (e.g. `2026-12-20T23:59:59.000Z`)
  - `dueAfter`: ISO 8601 datetime with offset
  - `calendar`: `'true' | 'false'` (`WP-1B-08` — when `'true'`, strictly requires both `dueAfter` and `dueBefore`, validates `dueAfter <= dueBefore`, and rejects spans exceeding `MAX_CALENDAR_RANGE_DAYS = 42` + 2h DST margin with `400 VALIDATION_ERROR`; returns materialized scheduled tasks only per `DEC-01` & `DEC-05`)
  - `search`: Case-insensitive substring matched against `title` and `description` (max 200 chars)
  - `sortBy`: `'createdAt'` (default) | `'dueDate'` | `'priority'`
  - `sortOrder`: `'desc'` (default) | `'asc'`
  - `limit`: Integer `1..1000`
- **Responses:**
  - `200 OK`: `{ "tasks": TaskDto[] }`
  - `400 Bad Request`: `VALIDATION_ERROR`

---

### `POST /api/tasks`

Create a new task.

- **Request Body:**
  ```json
  {
    "title": "Plan project structure",
    "description": "Optional notes (max 2000 chars)",
    "dueDate": "2026-12-17T11:30:00.000Z",
    "priority": "HIGH",
    "projectId": "223e4567-e89b-42d3-a456-426614174000",
    "tagIds": ["323e4567-e89b-42d3-a456-426614174000"]
  }
  ```
  - `title` (required): trimmed string, 1–200 characters.
  - `description` (optional/nullable): trimmed string, max 2000 characters.
  - `dueDate` (optional/nullable): ISO 8601 datetime with offset (required when `recurrence` is provided).
  - `priority` (optional): `'LOW' | 'MEDIUM' | 'HIGH'` (defaults to `'MEDIUM'`).
  - `projectId` (optional/nullable): owned Project UUID.
  - `tagIds` (optional): array of owned Tag UUIDs (deduplicated, max 20 per task).
  - `recurrence` (optional/nullable, `WP-1B-07`): `{ "frequency": "DAILY" | "WEEKLY" | "MONTHLY" | "CUSTOM_DAYS", "interval"?: number, "daysOfWeek"?: number[] | null, "dayOfMonth"?: number | null, "timeOfDay"?: "HH:mm", "endsAt"?: string | null, "maxOccurrences"?: number | null }` (creates `recurrence_rules` + occurrence `#1` atomically).
- **Responses:**
  - `201 Created`: `{ "task": TaskDto }`
  - `400 Bad Request`: `VALIDATION_ERROR`
  - `404 Not Found`: `NOT_FOUND` (referenced `projectId` or `tagIds` missing or owned by another user)

---

### `GET /api/tasks/:id`

Retrieve a single active (non-trashed) task by UUID. Trashed tasks return `404 Not Found`.

- **Path Parameter:** `id` (UUID)
- **Responses:**
  - `200 OK`: `{ "task": TaskDto }`
  - `400 Bad Request`: `VALIDATION_ERROR` (invalid UUID)
  - `404 Not Found`: `NOT_FOUND` (missing or owned by another user)

---

### `PATCH /api/tasks/:id`

Partially update a task. Only supplied fields are modified; at least one field must be provided. Supports `editScope` (`'occurrence'` default | `'series'`) and `recurrence` updates (`PO-1B-EDGE-03`).

- **Path Parameter:** `id` (UUID)
- **Request Body (at least one field required):**
  ```json
  {
    "title": "Updated title",
    "description": null,
    "dueDate": null,
    "priority": "MEDIUM",
    "completed": false,
    "projectId": null,
    "tagIds": [],
    "editScope": "occurrence",
    "recurrence": null
  }
  ```
- **Responses:**
  - `200 OK`: `{ "task": TaskDto }`
  - `400 Bad Request`: `VALIDATION_ERROR`
  - `404 Not Found`: `NOT_FOUND`

---

### `DELETE /api/tasks/:id`

Soft-delete (Move to Trash) an active task by setting `deleted_at`. Tasks remain eligible for restoration for 30 days (`D-049`, `FR-EXT-005`).

- **Path Parameter:** `id` (UUID)
- **Query Parameter (optional):** `scope`: `'occurrence'` (default — trashes only this occurrence; if active recurring pending, keeps series active and spawns next occurrence per `PO-1B-07-08-DEC-06`) | `'series'` (stops `recurrence_rules.active = false` and trashes active pending series tasks per `PO-1B-EDGE-02` & `DEC-06`)
- **Responses:**
  - `204 No Content` (empty body)
  - `400 Bad Request`: `VALIDATION_ERROR`
  - `404 Not Found`: `NOT_FOUND` (missing, already trashed, or owned by another user)

---

### `POST /api/tasks/:id/complete`

Idempotently mark an active task as completed. If active recurring (`D-050`), atomically spawns the next occurrence (preserving wall-clock `timeOfDay` in `APP_TIMEZONE` from `max(dueDate, now)` per `DEC-03` and cloning subtasks unchecked per `PO-1B-EDGE-04`). Repeating on an already-completed task returns `200 OK` with `nextOccurrence: null`.

- **Path Parameter:** `id` (UUID)
- **Responses:**
  - `200 OK`: `{ "task": TaskDto, "nextOccurrence": TaskDto | null }`
  - `400 Bad Request`: `VALIDATION_ERROR`
  - `404 Not Found`: `NOT_FOUND`

---

### `POST /api/tasks/:id/skip` (`WP-1B-07`)

Marks an active pending recurring task occurrence `occurrenceStatus = 'SKIPPED'` (hiding it from pending/Home/Upcoming queues without marking completed) and atomically spawns the next occurrence if rule limits permit.

- **Path Parameter:** `id` (UUID)
- **Responses:**
  - `200 OK`: `{ "skippedTask": TaskDto, "nextTask": TaskDto | null }`
  - `400 Bad Request`: `VALIDATION_ERROR`
  - `404 Not Found`: `NOT_FOUND`
  - `409 Conflict`: `CONFLICT` (non-recurring, already completed, or already skipped task)

---

### `POST /api/tasks/:id/restore`

Idempotently restore a soft-deleted task from Trash within the 30-day retention window (`D-049`, `FR-EXT-005`). Expired tasks (`deleted_at <= now - 30 days`) are lazily purged and return `404 Not Found`. Repeating restore on an already-active task returns `200 OK`. Manual restore keeps stopped recurrence rules inactive (`paused`) and detaches tasks whose active series already spawned a newer occurrence (`PO-1B-07-08-DEC-04`, `DEC-06`).

- **Path Parameter:** `id` (UUID)
- **Responses:**
  - `200 OK`: `{ "task": TaskDto }`
  - `400 Bad Request`: `VALIDATION_ERROR`
  - `404 Not Found`: `NOT_FOUND` (missing, expired past 30 days, permanently deleted, or owned by another user)

---

## Today & Upcoming (`WP-1B-05` / `FR-EXT-003`, `D-047`, `PO-1B-EDGE-06`, `PO-1B-EDGE-07`, `PO-1B-05-01`, `PO-1B-05-02`)

> Note: All calendar day boundaries (`[startOfToday, startOfTomorrow)`, `[startOfTomorrow, endExclusive)`) are computed server-side in `APP_TIMEZONE` (`Asia/Kolkata` by default) from the server clock. Soft-deleted tasks (`deleted_at IS NOT NULL`) are always excluded.

### `GET /api/tasks/today`

Returns active tasks bucketed for the Home Today view:

- `overdue`: pending (`completed = false`) tasks with `dueDate < startOfToday`
- `today`: all tasks with `dueDate` in `[startOfToday, startOfTomorrow)` — pending tasks first, completed due-today tasks at the bottom (`PO-1B-05-01`), ordered by `(completed ASC, due_date ASC, priority DESC, created_at DESC)`
- `undated`: pending (`completed = false`) tasks with `dueDate IS NULL`

- **Responses:**
  - `200 OK`:
    ```json
    {
      "meta": {
        "timeZone": "Asia/Kolkata",
        "todayDateKey": "2026-12-17"
      },
      "overdue": [],
      "today": [],
      "undated": []
    }
    ```

---

### `GET /api/tasks/upcoming`

Returns active tasks falling within the fixed `14`-day inclusive horizon (`Day +1` through `Day +14` in `APP_TIMEZONE`, `PO-1B-EDGE-07`), grouped chronologically by local `dateKey` (`YYYY-MM-DD`). Completed tasks are hidden by default (`PO-1B-05-02`); setting `includeCompleted=true` reveals completed tasks only inside the same 14-day window.

- **Query Parameters (strict — unknown keys such as `days` are rejected with `400 VALIDATION_ERROR`):**
  - `includeCompleted` (optional): `'true' | 'false'` (defaults to false)
  - `projectId` (optional): `'unassigned'` or Project UUID
  - `tagId` (optional): Tag UUID
- **Responses:**
  - `200 OK`:
    ```json
    {
      "meta": {
        "timeZone": "Asia/Kolkata",
        "startDateKey": "2026-12-18",
        "endDateKey": "2026-12-31",
        "days": 14
      },
      "groups": [
        {
          "dateKey": "2026-12-18",
          "label": "Tomorrow — Fri, Dec 18",
          "tasks": []
        }
      ]
    }
    ```
  - `400 Bad Request`: `VALIDATION_ERROR` (invalid query parameter or disallowed parameter such as `days=30`)

---

## Bulk Operations (`WP-1B-06` / `FR-EXT-004`, `D-048`, `PO-1B-EDGE-07`, `PO-1B-06-01`, `PO-1B-06-02`)

> Note: Permanent bulk deletion (`bulk-delete` / Empty Trash) is prohibited in Phase 1B (`D-048`, `FR-SAFE-001`). Every bulk endpoint enforces `1..100` valid UUIDs on the raw `taskIds` array (`bulkTaskIdsSchema.strict()`), deduplicates internally, locks sorted rows (`ORDER BY id ASC FOR UPDATE`) inside `db.transaction()`, and fails atomically (`404 NOT_FOUND`, `0` rows modified) if any requested ID is missing, foreign-owned, or ineligible.

### `POST /api/tasks/bulk-complete`

Idempotently marks `1..100` active owned tasks completed inside an atomic transaction without modifying child `task_subtasks` (`PO-1B-EDGE-05`), spawning next occurrences transactionally for active recurring tasks (`PO-1B-07-08-DEC-02`).

- **Request Body:** `{ "taskIds": ["<uuid>", ...] }` (`1..100` valid UUIDs, `.strict()`)
- **Responses:**
  - `200 OK`: `{ "tasks": TaskDto[], "updatedCount": number, "nextOccurrences": TaskDto[] }`
  - `400 Bad Request`: `VALIDATION_ERROR` (`0` IDs, `> 100` IDs including duplicates, malformed UUID, unknown keys)
  - `404 Not Found`: `NOT_FOUND` (any ID missing, trashed, or owned by another user — `0` rows modified)

---

### `POST /api/tasks/bulk-trash`

Atomically soft-deletes (`deleted_at = now`) `1..100` active owned tasks (`D-048`, `D-049`), preserving `project_id`, `task_tags`, and `task_subtasks`. Defaults to `'occurrence'` (`PO-1B-07-08-DEC-02`, `DEC-06`) so a recurring series is never stopped silently.

- **Request Body:** `{ "taskIds": ["<uuid>", ...], "recurrenceScope"?: "occurrence" | "series" }` (`.strict()`)
- **Responses:**
  - `200 OK`: `{ "trashedIds": string[], "count": number, "expiresAt": string, "recurrenceScope": "occurrence" | "series", "stoppedRuleIds": string[], "spawnedOccurrenceIds": string[] }`
  - `400 Bad Request`: `VALIDATION_ERROR`
  - `404 Not Found`: `NOT_FOUND` (any ID missing, already trashed, or owned by another user — `0` rows modified)

---

### `POST /api/tasks/bulk-restore`

Atomically restores `1..100` owned tasks from Trash within the 30-day retention window (`PO-1B-06-02`; idempotent if an owned task is already active) and runs per-user lazy expiry purge on older Trash items. Supports Immediate Bulk Undo tokens (`reactivateRuleIds` for `'series'` Trash or `revertSpawnedTaskIds` for `'occurrence'` Trash per `PO-1B-07-08-DEC-06`); without undo tokens (Later Manual Restore), restores standalone/paused (`DEC-04`, `DEC-06`).

- **Request Body:** `{ "taskIds": ["<uuid>", ...], "reactivateRuleIds"?: ["<uuid>", ...], "revertSpawnedTaskIds"?: ["<uuid>", ...] }` (`.strict()`)
- **Responses:**
  - `200 OK`: `{ "tasks": TaskDto[], "count": number }`
  - `400 Bad Request`: `VALIDATION_ERROR`
  - `404 Not Found`: `NOT_FOUND` (any ID missing, expired `> 30` days, or owned/referenced by another user — `0` rows restored)

---

## Recurrences (`WP-1B-07` / `FR-EXT-006`)

### `GET /api/recurrences`

Lists owned recurrence rules ordered by `active DESC, created_at DESC`.

- **Responses:** `200 OK`: `{ "recurrences": RecurrenceRuleDto[] }`

### `PATCH /api/recurrences/:id`

Updates an owned recurrence rule (`title`, `description`, `priority`, `projectId`, `tagIds`, `frequency`, `interval`, `daysOfWeek`, `dayOfMonth`, `timeOfDay`, `endsAt`, `maxOccurrences`, `active`) and syncs active pending `'ACTIVE'` occurrence metadata when template content changes.

- **Responses:** `200 OK`: `{ "recurrence": RecurrenceRuleDto }` | `400` `VALIDATION_ERROR` | `404` `NOT_FOUND`

### `DELETE /api/recurrences/:id`

Stops future spawning by setting `recurrence_rules.active = false` without deleting past tasks.

- **Responses:** `204 No Content` | `400` `VALIDATION_ERROR` | `404` `NOT_FOUND`

---

## Phase 2 Planned Contracts (`WP-2A` Specification — Implementation Pending `WP-2E`–`WP-2G`)

> **Status Note:** The contracts below are specified in `WP-2A` (`TD-SPEC-001`, `TD-SPEC-002`, `SRS.md` §§5 & 10) and are **not implemented yet** (`WP-2E` implements `/api/usage*`; `WP-2F`/`WP-2G` implement `/api/chat`).

### `POST /api/chat` (`WP-2F` / `WP-2G` — `FR-AGENT-001`, `006`, `008`, `009`, `011`, `012`)

Streams a response from Google Gemini (via Google AI Studio and Vercel AI SDK) with **no task tools** in Phase 2. Enforces the ₹25/month application-level budget ceiling (`D-017`–`D-021`) and Free-Tier-only bounded fallback (`D-013`–`D-015`).

- **Request Body (`chatRequestSchema`):**
  ```json
  {
    "conversationId": "optional-uuid",
    "messages": [
      {
        "id": "msg-1",
        "role": "user",
        "parts": [{ "type": "text", "text": "Help me plan my afternoon." }]
      }
    ]
  }
  ```
  - `conversationId` (optional UUID): When supplied, `POST /api/chat` verifies ownership (`404 NOT_FOUND` if missing or owned by another user), loads persisted history bounded by `MAX_HISTORY_MESSAGES` from PostgreSQL, appends the incoming user message + auto-derives conversation title on first turn, and persists the completed assistant response parts (`text`, `step-start`, and `tool-*`/`dynamic-tool` parts) to `messages`.
  - `messages` (required): non-empty array of AI SDK UI messages (`role: 'user' | 'assistant'`), bounded server-side to the most recent `MAX_HISTORY_MESSAGES` (`30` default) and per-message text length limits.
- **Streaming Protocol (`200 OK`):**
  - Uses Vercel AI SDK UI Message Stream (`Content-Type: text/event-stream`, `x-vercel-ai-ui-message-stream: v1`, `x-request-id: <uuid>`).
  - Emits text token chunks plus optional structured Phase 2 notification data parts (never containing secrets or stack traces):
    - `data-model-fallback` (`D-014`): `{ "previousModel": string, "backupModel": string, "reason": "rate_limit" | "provider_unavailable" | "timeout" }`
    - `data-budget-warning` (`D-018`): `{ "status": "WARNING", "budgetInr": 25, "spentInr": number, "thresholdPct": 80, "message": string }`
- **Error Responses (Pre-Stream):**
  - `400 Bad Request` (`VALIDATION_ERROR`): invalid `messages` payload or empty prompt.
  - `429 Too Many Requests` (`BUDGET_EXCEEDED`, `D-019`): monthly estimated AI spend reached `>= ₹25` (`100%`). Response `details`: `{ "budgetInr": 25, "spentInr": number, "remainingInr": 0, "monthKey": "YYYY-MM", "resetsAt": string }`. Classic Mode (`/api/tasks*`) continues working normally (`D-020`).
  - `503 Service Unavailable` (`MODEL_UNAVAILABLE`): missing/invalid `GEMINI_API_KEY`, unconfigured Free-Tier models, upstream failure, or Free-Tier quota exhausted across primary and `FALLBACK` models (zero paid upgrades). Never returns provider error bodies or keys.
- **Mid-Stream Failures:** Emits a sanitized stream error chunk, marks the `usage_records` row `FAILED` or `ABORTED` with `PROVIDER_REPORTED` or `ESTIMATED_FALLBACK` token counts, and logs details server-side.

---

### Usage Resource (`UsageRecordDto`) & Budget Summary (`WP-2D` / `WP-2E`)

```json
{
  "id": "523e4567-e89b-42d3-a456-426614174000",
  "userId": "local-user",
  "requestId": "623e4567-e89b-42d3-a456-426614174000",
  "modelId": "gemini-free-tier-candidate",
  "modelRole": "FAST",
  "status": "COMPLETED",
  "inputTokens": 420,
  "outputTokens": 180,
  "totalTokens": 600,
  "usageSource": "PROVIDER_REPORTED",
  "estimatedCostInr": "0.042500",
  "fallbackUsed": false,
  "createdAt": "2026-12-18T07:00:00.000Z"
}
```

### `GET /api/usage` (`WP-2E` — `SRS.md` §§5.4–5.6, `D-016`–`D-023`, `D-044`)

Returns the current user's `APP_TIMEZONE` monthly estimated budget summary and retained usage history ordered by `createdAt DESC`.

- **Query Parameters (optional):**
  - `limit`: Integer `1..1000` (default `100`)
- **Responses:**
  - `200 OK`:
    ```json
    {
      "summary": {
        "timeZone": "Asia/Kolkata",
        "monthKey": "2026-12",
        "resetsAt": "2026-12-31T18:30:00.000Z",
        "budgetInr": 25,
        "warningThresholdInr": 20,
        "warningThresholdPct": 80,
        "spentInr": 4.125,
        "remainingInr": 20.875,
        "percentUsed": 16.5,
        "status": "OK",
        "disclaimer": "Application-level estimated usage cost for budget control only; not an official Google billing statement."
      },
      "records": []
    }
    ```
    - `summary.status`: `'OK'` (`< 80%`), `'WARNING'` (`>= 80%` and `< 100%`, i.e., `>= ₹20`), `'BLOCKED'` (`>= 100%`, i.e., `>= ₹25`).
    - History excludes transient `IN_PROGRESS` reservation placeholders; monthly `spentInr` sums finalized records plus active non-stale reservations for concurrency safety.
  - `400 Bad Request` (`VALIDATION_ERROR`): invalid `limit` parameter.

---

### `DELETE /api/usage/:id` (`WP-2E` — `SRS.md` §5.5, `D-024`)

Deletes a single finalized usage record owned by the current user (`user_id` scoped). Active `IN_PROGRESS` rows cannot be deleted via this endpoint.

- **Path Parameter:** `id` (UUID)
- **Responses:**
  - `204 No Content` (empty body)
  - `400 Bad Request` (`VALIDATION_ERROR`): invalid UUID
  - `404 Not Found` (`NOT_FOUND`): missing, `IN_PROGRESS`, or owned by another user

---

### `DELETE /api/usage` (`WP-2E` — `SRS.md` §5.5, `D-025`)

Deletes all finalized usage records owned by the current user. **Requires explicit confirmation enforced in code** (`confirm: true` in JSON body), separate from Phase 6 `pending_actions` agent confirmations.

- **Request Body (`deleteAllUsageSchema`):**
  ```json
  {
    "confirm": true
  }
  ```
  - Calling `DELETE /api/usage` without `{ "confirm": true }` (missing body or `confirm !== true`) MUST fail with `400 VALIDATION_ERROR`.
- **Responses:**
  - `200 OK`: `{ "deletedCount": number }`
  - `400 Bad Request` (`VALIDATION_ERROR`): missing or invalid confirmation payload

---

## Conversations (Phase 5 — `FR-CONV-001`–`007`, `FR-CHAT-005`)

All conversation endpoints enforce `userId = getCurrentUserId()` ownership in PostgreSQL queries and return `404 NOT_FOUND` for missing or cross-user IDs.

### `GET /api/conversations`

Lists all conversations owned by the current user, ordered by `updatedAt DESC, createdAt DESC`.

- **Response (`200 OK`):** `{ "conversations": ConversationDto[] }`

### `POST /api/conversations`

Creates a new conversation. Body is optional (`{ "title"?: string }`, 1–200 chars).

- **Response (`201 Created`):** `{ "conversation": ConversationDto }`

### `GET /api/conversations/:id`

Retrieves conversation metadata and all persisted chronological messages (`text`, `step-start`, and tool call/result JSONB `parts`).

- **Response (`200 OK`):** `{ "conversation": ConversationDto, "messages": ConversationMessageDto[] }`
- **Errors:** `400 VALIDATION_ERROR` (invalid UUID), `404 NOT_FOUND`

### `PATCH /api/conversations/:id`

Renames a conversation (`{ "title": string }`, 1–200 trimmed chars).

- **Response (`200 OK`):** `{ "conversation": ConversationDto }`
- **Errors:** `400 VALIDATION_ERROR`, `404 NOT_FOUND`

### `DELETE /api/conversations/:id`

Deletes a conversation owned by the current user and cascades deletion to all child `messages`. UI enforces confirmation via `ConfirmDialog` (`FR-CONV-007`).

- **Response (`204 No Content`)**
- **Errors:** `400 VALIDATION_ERROR`, `404 NOT_FOUND`

---

## Confirmations & Execution Traces (Phase 6 — `FR-SAFE-001`–`006`, `FR-TOOL-004`, `FR-CHAT-004`, `NFR-OBS-001`)

All Phase 6 confirmation and trace endpoints enforce `userId = getCurrentUserId()` ownership in PostgreSQL queries and return `404 NOT_FOUND` for missing or cross-user IDs.

### `GET /api/confirmations`

Lists `pending_actions` rows owned by the current user ordered by `createdAt DESC, id DESC`.

- **Query Parameters (optional):**
  - `conversationId` (UUID): filter actions linked to a specific conversation.
  - `limit`: Integer `1..100` (default `25`).
- **Response (`200 OK`):** `{ "actions": PendingActionDto[] }`
- **Errors:** `400 VALIDATION_ERROR`

### `POST /api/confirmations/:id/confirm`

Atomically claims a single `PENDING` confirmation (`SELECT ... FOR UPDATE`), verifies expiry (`expiresAt > now`) and user ownership, transitions status to `CONFIRMED`, and executes the underlying task deletion (`taskService.delete`).

- **Path Parameter:** `id` (UUID)
- **Responses:**
  - `200 OK`: `{ "action": PendingActionDto, "deletedTaskId": string }`
  - `400 VALIDATION_ERROR`: invalid UUID
  - `404 NOT_FOUND`: missing or owned by another user
  - `409 CONFLICT`: confirmation already resolved (`CONFIRMED` / `CANCELLED`) or expired (`EXPIRED`, persisted atomically on resolution attempt)

### `POST /api/confirmations/:id/cancel`

Atomically claims a `PENDING` confirmation owned by the current user and transitions status to `CANCELLED` without deleting the task.

- **Path Parameter:** `id` (UUID)
- **Responses:**
  - `200 OK`: `{ "action": PendingActionDto }`
  - `400 VALIDATION_ERROR`
  - `404 NOT_FOUND`
  - `409 CONFLICT`: confirmation already resolved or expired

### `GET /api/traces`

Lists structured `tool_call_logs` rows (`stepIndex`, `toolName`, `arguments`, `result`, `status`, `durationMs`, `createdAt`) owned by the current user.

- **Query Parameters (optional):**
  - `conversationId` (UUID)
  - `limit`: Integer `1..200` (default `50`).
- **Response (`200 OK`):** `{ "traces": ToolCallLogDto[] }`
- **Errors:** `400 VALIDATION_ERROR`

---

## Trash (`WP-1B-02` / `FR-EXT-005`)

> Note: Bulk `"Empty Trash"` (`DELETE /api/trash`) is intentionally excluded in Phase 1B (`D-048`, `FR-SAFE-001`) and deferred until Phase 6 confirmation infrastructure is built.

### Trashed Task Resource (`TrashedTaskDto`)

Extends `TaskDto` with Trash retention metadata:

```json
{
  "id": "123e4567-e89b-42d3-a456-426614174000",
  "userId": "local-user",
  "title": "Plan project structure",
  "description": "Review SRS and Architecture docs",
  "completed": false,
  "dueDate": "2026-12-17T11:30:00.000Z",
  "priority": "HIGH",
  "projectId": null,
  "project": null,
  "tags": [],
  "subtaskSummary": {
    "total": 0,
    "completed": 0
  },
  "createdAt": "2026-12-16T10:00:00.000Z",
  "updatedAt": "2026-12-16T10:00:00.000Z",
  "deletedAt": "2026-12-16T12:00:00.000Z",
  "expiresAt": "2027-01-15T12:00:00.000Z",
  "daysRemaining": 30
}
```

---

### `GET /api/trash`

Lazily purges the current user's tasks whose `deleted_at` is older than 30 days, then returns remaining trashed tasks ordered by `deleted_at` descending.

- **Query Parameters (optional):**
  - `limit`: Integer `1..1000`
- **Responses:**
  - `200 OK`: `{ "tasks": TrashedTaskDto[] }`
  - `400 Bad Request`: `VALIDATION_ERROR`

---

### `DELETE /api/trash/:id`

Permanently delete a single task currently in Trash (hard delete). Active tasks cannot be permanently deleted directly via this endpoint and return `404 Not Found`.

- **Path Parameter:** `id` (UUID)
- **Responses:**
  - `204 No Content` (empty body)
  - `400 Bad Request`: `VALIDATION_ERROR`
  - `404 Not Found`: `NOT_FOUND` (missing, still active, expired, or owned by another user)

---

### `POST /api/tasks/:id/tags`

Idempotently attach up to 20 total owned tags to an active task (`WP-1B-03`, `FR-EXT-001`).

- **Path Parameter:** `id` (Task UUID)
- **Request Body:** `{ "tagIds": ["<tag-uuid>"] }` (`1..20` unique Tag UUIDs)
- **Responses:**
  - `200 OK`: `{ "task": TaskDto }`
  - `400 Bad Request`: `VALIDATION_ERROR` (invalid input or adding exceeds `MAX_TAGS_PER_TASK = 20`)
  - `404 Not Found`: `NOT_FOUND` (task or any referenced tag missing/foreign)

---

### `DELETE /api/tasks/:id/tags/:tagId`

Detach a single owned tag from an active task (idempotent if already detached).

- **Path Parameters:** `id` (Task UUID), `tagId` (Tag UUID)
- **Responses:**
  - `200 OK`: `{ "task": TaskDto }`
  - `400 Bad Request`: `VALIDATION_ERROR`
  - `404 Not Found`: `NOT_FOUND`

---

## Subtasks (`WP-1B-04` / `FR-EXT-002`, `D-046`, `PO-1B-EDGE-05`)

> Note: Flat checklist (`depth = 1`, max `50` subtasks/task). Subtasks render deterministically ordered by `(position ASC, createdAt ASC, id ASC)`. Completing the last pending subtask auto-completes the parent transactionally (`D-046`); reopening a subtask does not reopen the parent (`PO-1B-EDGE-05`).

### Subtask Resource (`SubtaskDto`)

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

### `GET /api/tasks/:id/subtasks`

List ordered subtasks for an active owned parent task.

- **Path Parameter:** `id` (Task UUID)
- **Responses:**
  - `200 OK`: `{ "task": TaskDto, "subtasks": SubtaskDto[] }`
  - `400 Bad Request`: `VALIDATION_ERROR`
  - `404 Not Found`: `NOT_FOUND` (parent task missing, trashed, or owned by another user)

### `POST /api/tasks/:id/subtasks`

Add a subtask to an active owned parent task (max `50` subtasks per task).

- **Path Parameter:** `id` (Task UUID)
- **Request Body:** `{ "title": "Draft database migration" }` (trimmed, 1–200 chars)
- **Responses:**
  - `201 Created`: `{ "subtask": SubtaskDto, "task": TaskDto }`
  - `400 Bad Request`: `VALIDATION_ERROR` (invalid title or `>= 50` subtasks reached)
  - `404 Not Found`: `NOT_FOUND` (missing, trashed, foreign parent, or `subtaskId` passed as `:id`)

### `PATCH /api/tasks/:id/subtasks/:subtaskId`

Partially update a subtask (`title` and/or `completed`). Idempotent; completing the last remaining incomplete subtask auto-completes the parent inside the same `FOR UPDATE`-locked transaction.

- **Path Parameters:** `id` (Task UUID), `subtaskId` (Subtask UUID)
- **Request Body (at least one field):** `{ "title"?: string, "completed"?: boolean }`
- **Responses:**
  - `200 OK`: `{ "subtask": SubtaskDto, "task": TaskDto }`
  - `400 Bad Request`: `VALIDATION_ERROR`
  - `404 Not Found`: `NOT_FOUND`

### `DELETE /api/tasks/:id/subtasks/:subtaskId`

Delete a single subtask from an active parent task's checklist.

- **Path Parameters:** `id` (Task UUID), `subtaskId` (Subtask UUID)
- **Responses:**
  - `200 OK`: `{ "task": TaskDto }`
  - `400 Bad Request`: `VALIDATION_ERROR`
  - `404 Not Found`: `NOT_FOUND`

---

## Projects (`WP-1B-03` / `FR-EXT-001`, `D-045`)

> Note: Separate Categories are excluded per `D-045`. Projects have a 1:N relationship with tasks (`tasks.project_id`, `ON DELETE SET NULL`).

### Project Resource (`ProjectDto`)

```json
{
  "id": "223e4567-e89b-42d3-a456-426614174000",
  "userId": "local-user",
  "name": "Work",
  "colorKey": "indigo",
  "archived": false,
  "taskCount": 3,
  "createdAt": "2026-12-16T10:00:00.000Z",
  "updatedAt": "2026-12-16T10:00:00.000Z"
}
```

- Allowed `colorKey` values: `'slate' | 'sky' | 'indigo' | 'amber' | 'rose' | 'violet'`
- `taskCount` counts active (`deleted_at IS NULL`) owned tasks in the project.

### `GET /api/projects`

- **Query Parameters (optional):** `status`: `'active'` (default) | `'archived'` | `'all'`
- **Responses:** `200 OK`: `{ "projects": ProjectDto[] }` | `400 Bad Request`: `VALIDATION_ERROR`

### `POST /api/projects`

- **Request Body:** `{ "name": "Work", "colorKey": "indigo" }` (`name` 1–80 chars, unique case-insensitively per user)
- **Responses:** `201 Created`: `{ "project": ProjectDto }` | `400` `VALIDATION_ERROR` | `409` `CONFLICT`

### `GET /api/projects/:id`

- **Responses:** `200 OK`: `{ "project": ProjectDto }` | `400` `VALIDATION_ERROR` | `404` `NOT_FOUND`

### `PATCH /api/projects/:id`

- **Request Body (at least one field):** `{ "name"?, "colorKey"?, "archived"? }`
- **Responses:** `200 OK`: `{ "project": ProjectDto }` | `400` `VALIDATION_ERROR` | `404` `NOT_FOUND` | `409` `CONFLICT`

### `DELETE /api/projects/:id`

Delete a project without deleting its tasks.

- **Query Parameters (optional):**
  - `mode`: `'unassign'` (default — sets `tasks.project_id = NULL`) | `'reassign'` (moves tasks to `targetProjectId`)
  - `targetProjectId`: owned target Project UUID (required when `mode=reassign`, must differ from `:id`)
- **Responses:** `204 No Content` | `400` `VALIDATION_ERROR` | `404` `NOT_FOUND`

---

## Tags (`WP-1B-03` / `FR-EXT-001`, `D-045`)

### Tag Resource (`TagDto`)

```json
{
  "id": "323e4567-e89b-42d3-a456-426614174000",
  "userId": "local-user",
  "name": "urgent",
  "colorKey": "rose",
  "taskCount": 2,
  "createdAt": "2026-12-16T10:00:00.000Z"
}
```

### `GET /api/tags`

- **Responses:** `200 OK`: `{ "tags": TagDto[] }`

### `POST /api/tags`

- **Request Body:** `{ "name": "urgent", "colorKey": "rose" }` (`name` 1–40 chars, unique case-insensitively per user)
- **Responses:** `201 Created`: `{ "tag": TagDto }` | `400` `VALIDATION_ERROR` | `409` `CONFLICT`

### `GET /api/tags/:id`

- **Responses:** `200 OK`: `{ "tag": TagDto }` | `400` `VALIDATION_ERROR` | `404` `NOT_FOUND`

### `PATCH /api/tags/:id`

- **Request Body (at least one field):** `{ "name"?, "colorKey"? }`
- **Responses:** `200 OK`: `{ "tag": TagDto }` | `400` `VALIDATION_ERROR` | `404` `NOT_FOUND` | `409` `CONFLICT`

### `DELETE /api/tags/:id`

Delete a tag and remove its `task_tags` associations without deleting tasks.

- **Responses:** `204 No Content` | `400` `VALIDATION_ERROR` | `404` `NOT_FOUND`

---

## Phase 2 Planned Contracts (`WP-2A` Specification — Implementation Pending `WP-2E`–`WP-2G`)

> **Status Note:** The contracts below are specified in `WP-2A` (`TD-SPEC-001`, `TD-SPEC-002`, `SRS.md` §§5 & 10) and are **not implemented yet** (`WP-2E` implements `/api/usage*`; `WP-2F`/`WP-2G` implement `/api/chat`).

### `POST /api/chat` (`WP-2F` / `WP-2G` — `FR-AGENT-001`, `006`, `008`, `009`, `011`, `012`)

Streams a response from Google Gemini (via Google AI Studio and Vercel AI SDK) with **no task tools** in Phase 2. Enforces the ₹25/month application-level budget ceiling (`D-017`–`D-021`) and Free-Tier-only bounded fallback (`D-013`–`D-015`).

- **Request Body (`chatRequestSchema`):**
  ```json
  {
    "conversationId": "optional-uuid",
    "messages": [
      {
        "id": "msg-1",
        "role": "user",
        "parts": [{ "type": "text", "text": "Help me plan my afternoon." }]
      }
    ]
  }
  ```
  - `conversationId` (optional UUID): When supplied, `POST /api/chat` verifies ownership (`404 NOT_FOUND` if missing or owned by another user), loads persisted history bounded by `MAX_HISTORY_MESSAGES` from PostgreSQL, appends the incoming user message + auto-derives conversation title on first turn, and persists the completed assistant response parts (`text`, `step-start`, and `tool-*`/`dynamic-tool` parts) to `messages`.
  - `messages` (required): non-empty array of AI SDK UI messages (`role: 'user' | 'assistant'`), bounded server-side to the most recent `MAX_HISTORY_MESSAGES` (`30` default) and per-message text length limits.
- **Streaming Protocol (`200 OK`):**
  - Uses Vercel AI SDK UI Message Stream (`Content-Type: text/event-stream`, `x-vercel-ai-ui-message-stream: v1`, `x-request-id: <uuid>`).
  - Emits text token chunks plus optional structured Phase 2 notification data parts (never containing secrets or stack traces):
    - `data-model-fallback` (`D-014`): `{ "previousModel": string, "backupModel": string, "reason": "rate_limit" | "provider_unavailable" | "timeout" }`
    - `data-budget-warning` (`D-018`): `{ "status": "WARNING", "budgetInr": 25, "spentInr": number, "thresholdPct": 80, "message": string }`
- **Error Responses (Pre-Stream):**
  - `400 Bad Request` (`VALIDATION_ERROR`): invalid `messages` payload or empty prompt.
  - `429 Too Many Requests` (`BUDGET_EXCEEDED`, `D-019`): monthly estimated AI spend reached `>= ₹25` (`100%`). Response `details`: `{ "budgetInr": 25, "spentInr": number, "remainingInr": 0, "monthKey": "YYYY-MM", "resetsAt": string }`. Classic Mode (`/api/tasks*`) continues working normally (`D-020`).
  - `503 Service Unavailable` (`MODEL_UNAVAILABLE`): missing/invalid `GEMINI_API_KEY`, unconfigured Free-Tier models, upstream failure, or Free-Tier quota exhausted across primary and `FALLBACK` models (zero paid upgrades). Never returns provider error bodies or keys.
- **Mid-Stream Failures:** Emits a sanitized stream error chunk, marks the `usage_records` row `FAILED` or `ABORTED` with `PROVIDER_REPORTED` or `ESTIMATED_FALLBACK` token counts, and logs details server-side.

---

### Usage Resource (`UsageRecordDto`) & Budget Summary (`WP-2D` / `WP-2E`)

```json
{
  "id": "523e4567-e89b-42d3-a456-426614174000",
  "userId": "local-user",
  "requestId": "623e4567-e89b-42d3-a456-426614174000",
  "modelId": "gemini-free-tier-candidate",
  "modelRole": "FAST",
  "status": "COMPLETED",
  "inputTokens": 420,
  "outputTokens": 180,
  "totalTokens": 600,
  "usageSource": "PROVIDER_REPORTED",
  "estimatedCostInr": "0.042500",
  "fallbackUsed": false,
  "createdAt": "2026-12-18T07:00:00.000Z"
}
```

### `GET /api/usage` (`WP-2E` — `SRS.md` §§5.4–5.6, `D-016`–`D-023`, `D-044`)

Returns the current user's `APP_TIMEZONE` monthly estimated budget summary and retained usage history ordered by `createdAt DESC`.

- **Query Parameters (optional):**
  - `limit`: Integer `1..1000` (default `100`)
- **Responses:**
  - `200 OK`:
    ```json
    {
      "summary": {
        "timeZone": "Asia/Kolkata",
        "monthKey": "2026-12",
        "resetsAt": "2026-12-31T18:30:00.000Z",
        "budgetInr": 25,
        "warningThresholdInr": 20,
        "warningThresholdPct": 80,
        "spentInr": 4.125,
        "remainingInr": 20.875,
        "percentUsed": 16.5,
        "status": "OK",
        "disclaimer": "Application-level estimated usage cost for budget control only; not an official Google billing statement."
      },
      "records": []
    }
    ```
    - `summary.status`: `'OK'` (`< 80%`), `'WARNING'` (`>= 80%` and `< 100%`, i.e., `>= ₹20`), `'BLOCKED'` (`>= 100%`, i.e., `>= ₹25`).
    - History excludes transient `IN_PROGRESS` reservation placeholders; monthly `spentInr` sums finalized records plus active non-stale reservations for concurrency safety.
  - `400 Bad Request` (`VALIDATION_ERROR`): invalid `limit` parameter.

---

### `DELETE /api/usage/:id` (`WP-2E` — `SRS.md` §5.5, `D-024`)

Deletes a single finalized usage record owned by the current user (`user_id` scoped). Active `IN_PROGRESS` rows cannot be deleted via this endpoint.

- **Path Parameter:** `id` (UUID)
- **Responses:**
  - `204 No Content` (empty body)
  - `400 Bad Request` (`VALIDATION_ERROR`): invalid UUID
  - `404 Not Found` (`NOT_FOUND`): missing, `IN_PROGRESS`, or owned by another user

---

### `DELETE /api/usage` (`WP-2E` — `SRS.md` §5.5, `D-025`)

Deletes all finalized usage records owned by the current user. **Requires explicit confirmation enforced in code** (`confirm: true` in JSON body), separate from Phase 6 `pending_actions` agent confirmations.

- **Request Body (`deleteAllUsageSchema`):**
  ```json
  {
    "confirm": true
  }
  ```
  - Calling `DELETE /api/usage` without `{ "confirm": true }` (missing body or `confirm !== true`) MUST fail with `400 VALIDATION_ERROR`.
- **Responses:**
  - `200 OK`: `{ "deletedCount": number }`
  - `400 Bad Request` (`VALIDATION_ERROR`): missing or invalid confirmation payload

---

## Conversations (Phase 5 — `FR-CONV-001`–`007`, `FR-CHAT-005`)

All conversation endpoints enforce `userId = getCurrentUserId()` ownership in PostgreSQL queries and return `404 NOT_FOUND` for missing or cross-user IDs.

### `GET /api/conversations`

Lists all conversations owned by the current user, ordered by `updatedAt DESC, createdAt DESC`.

- **Response (`200 OK`):** `{ "conversations": ConversationDto[] }`

### `POST /api/conversations`

Creates a new conversation. Body is optional (`{ "title"?: string }`, 1–200 chars).

- **Response (`201 Created`):** `{ "conversation": ConversationDto }`

### `GET /api/conversations/:id`

Retrieves conversation metadata and all persisted chronological messages (`text`, `step-start`, and tool call/result JSONB `parts`).

- **Response (`200 OK`):** `{ "conversation": ConversationDto, "messages": ConversationMessageDto[] }`
- **Errors:** `400 VALIDATION_ERROR` (invalid UUID), `404 NOT_FOUND`

### `PATCH /api/conversations/:id`

Renames a conversation (`{ "title": string }`, 1–200 trimmed chars).

- **Response (`200 OK`):** `{ "conversation": ConversationDto }`
- **Errors:** `400 VALIDATION_ERROR`, `404 NOT_FOUND`

### `DELETE /api/conversations/:id`

Deletes a conversation owned by the current user and cascades deletion to all child `messages`. UI enforces confirmation via `ConfirmDialog` (`FR-CONV-007`).

- **Response (`204 No Content`)**
- **Errors:** `400 VALIDATION_ERROR`, `404 NOT_FOUND`

---

## Confirmations & Execution Traces (Phase 6 — `FR-SAFE-001`–`006`, `FR-TOOL-004`, `FR-CHAT-004`, `NFR-OBS-001`)

All Phase 6 confirmation and trace endpoints enforce `userId = getCurrentUserId()` ownership in PostgreSQL queries and return `404 NOT_FOUND` for missing or cross-user IDs.

### `GET /api/confirmations`

Lists `pending_actions` rows owned by the current user ordered by `createdAt DESC, id DESC`.

- **Query Parameters (optional):**
  - `conversationId` (UUID): filter actions linked to a specific conversation.
  - `limit`: Integer `1..100` (default `25`).
- **Response (`200 OK`):** `{ "actions": PendingActionDto[] }`
- **Errors:** `400 VALIDATION_ERROR`

### `POST /api/confirmations/:id/confirm`

Atomically claims a single `PENDING` confirmation (`SELECT ... FOR UPDATE`), verifies expiry (`expiresAt > now`) and user ownership, transitions status to `CONFIRMED`, and executes the underlying task deletion (`taskService.delete`).

- **Path Parameter:** `id` (UUID)
- **Responses:**
  - `200 OK`: `{ "action": PendingActionDto, "deletedTaskId": string }`
  - `400 VALIDATION_ERROR`: invalid UUID
  - `404 NOT_FOUND`: missing or owned by another user
  - `409 CONFLICT`: confirmation already resolved (`CONFIRMED` / `CANCELLED`) or expired (`EXPIRED`, persisted atomically on resolution attempt)

### `POST /api/confirmations/:id/cancel`

Atomically claims a `PENDING` confirmation owned by the current user and transitions status to `CANCELLED` without deleting the task.

- **Path Parameter:** `id` (UUID)
- **Responses:**
  - `200 OK`: `{ "action": PendingActionDto }`
  - `400 VALIDATION_ERROR`
  - `404 NOT_FOUND`
  - `409 CONFLICT`: confirmation already resolved or expired

### `GET /api/traces`

Lists structured `tool_call_logs` rows (`stepIndex`, `toolName`, `arguments`, `result`, `status`, `durationMs`, `createdAt`) owned by the current user.

- **Query Parameters (optional):**
  - `conversationId` (UUID)
  - `limit`: Integer `1..200` (default `50`).
- **Response (`200 OK`):** `{ "traces": ToolCallLogDto[] }`
- **Errors:** `400 VALIDATION_ERROR`
