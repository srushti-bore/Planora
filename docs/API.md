# Planora REST API Reference

**Scope:** Phase 0 (`Health`) + Phase 1 (`Tasks` Classic CRUD) + Phase 1B `WP-1B-02` (`Trash` & `Restore`).  
**Base URL:** `http://localhost:3000`  
**User Scoping:** All `/api/tasks*` and `/api/trash*` endpoints derive `userId` server-side via `getCurrentUserId()` (never from query parameters, headers, or request bodies).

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

| Error Code          | HTTP Status | Meaning                                                                     |
| ------------------- | ----------- | --------------------------------------------------------------------------- |
| `VALIDATION_ERROR`  | `400`       | Request body, path parameter, or query parameter failed Zod validation.     |
| `NOT_FOUND`         | `404`       | Resource does not exist or belongs to a different user.                     |
| `CONFLICT`          | `409`       | Invalid state transition.                                                   |
| `RATE_LIMITED`      | `429`       | Reserved for future rate limiting.                                          |
| `MODEL_UNAVAILABLE` | `503`       | AI provider failure (Phase 2+).                                             |
| `INTERNAL`          | `500`       | Unexpected server error (generic message; details logged server-side only). |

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
  - `dueBefore`: ISO 8601 datetime with offset (e.g. `2026-12-20T23:59:59.000Z`)
  - `dueAfter`: ISO 8601 datetime with offset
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
    "priority": "HIGH"
  }
  ```
  - `title` (required): trimmed string, 1–200 characters.
  - `description` (optional/nullable): trimmed string, max 2000 characters.
  - `dueDate` (optional/nullable): ISO 8601 datetime with offset.
  - `priority` (optional): `'LOW' | 'MEDIUM' | 'HIGH'` (defaults to `'MEDIUM'`).
- **Responses:**
  - `201 Created`: `{ "task": TaskDto }`
  - `400 Bad Request`: `VALIDATION_ERROR`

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

Partially update a task. Only supplied fields are modified; at least one field must be provided.

- **Path Parameter:** `id` (UUID)
- **Request Body (at least one field required):**
  ```json
  {
    "title": "Updated title",
    "description": null,
    "dueDate": null,
    "priority": "MEDIUM",
    "completed": false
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
- **Responses:**
  - `204 No Content` (empty body)
  - `400 Bad Request`: `VALIDATION_ERROR`
  - `404 Not Found`: `NOT_FOUND` (missing, already trashed, or owned by another user)

---

### `POST /api/tasks/:id/complete`

Idempotently mark an active task as completed. Repeating the request on an already-completed task returns `200 OK` with the existing task.

- **Path Parameter:** `id` (UUID)
- **Responses:**
  - `200 OK`: `{ "task": TaskDto }`
  - `400 Bad Request`: `VALIDATION_ERROR`
  - `404 Not Found`: `NOT_FOUND`

---

### `POST /api/tasks/:id/restore`

Idempotently restore a soft-deleted task from Trash within the 30-day retention window (`D-049`, `FR-EXT-005`). Expired tasks (`deleted_at <= now - 30 days`) are lazily purged and return `404 Not Found`. Repeating restore on an already-active task returns `200 OK`.

- **Path Parameter:** `id` (UUID)
- **Responses:**
  - `200 OK`: `{ "task": TaskDto }`
  - `400 Bad Request`: `VALIDATION_ERROR`
  - `404 Not Found`: `NOT_FOUND` (missing, expired past 30 days, permanently deleted, or owned by another user)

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
