# Planora REST API Reference

**Scope:** Phase 0 (`Health`) + Phase 1 (`Tasks` Classic CRUD).  
**Base URL:** `http://localhost:3000`  
**User Scoping:** All `/api/tasks*` endpoints derive `userId` server-side via `getCurrentUserId()` (never from query parameters, headers, or request bodies).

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

| Error Code | HTTP Status | Meaning |
|---|---|---|
| `VALIDATION_ERROR` | `400` | Request body, path parameter, or query parameter failed Zod validation. |
| `NOT_FOUND` | `404` | Resource does not exist or belongs to a different user. |
| `CONFLICT` | `409` | Invalid state transition. |
| `RATE_LIMITED` | `429` | Reserved for future rate limiting. |
| `MODEL_UNAVAILABLE` | `503` | AI provider failure (Phase 2+). |
| `INTERNAL` | `500` | Unexpected server error (generic message; details logged server-side only). |

---

## Health

### `GET /api/health`
Returns application and PostgreSQL connection health.

* **Responses:**
  * `200 OK`:
    ```json
    {
      "status": "ok",
      "app": "ok",
      "database": "connected",
      "timestamp": "2026-12-16T10:30:00.000Z"
    }
    ```
  * `503 Service Unavailable`: `"status": "degraded"`, `"database": "disconnected"`.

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
List tasks owned by the current user with optional filters, search, and sorting.

* **Query Parameters (all optional):**
  * `status`: `'all'` (default) | `'pending'` | `'completed'`
  * `priority`: `'LOW'` | `'MEDIUM'` | `'HIGH'`
  * `dueBefore`: ISO 8601 datetime with offset (e.g. `2026-12-20T23:59:59.000Z`)
  * `dueAfter`: ISO 8601 datetime with offset
  * `search`: Case-insensitive substring matched against `title` and `description` (max 200 chars)
  * `sortBy`: `'createdAt'` (default) | `'dueDate'` | `'priority'`
  * `sortOrder`: `'desc'` (default) | `'asc'`
  * `limit`: Integer `1..1000`
* **Responses:**
  * `200 OK`: `{ "tasks": TaskDto[] }`
  * `400 Bad Request`: `VALIDATION_ERROR`

---

### `POST /api/tasks`
Create a new task.

* **Request Body:**
  ```json
  {
    "title": "Plan project structure",
    "description": "Optional notes (max 2000 chars)",
    "dueDate": "2026-12-17T11:30:00.000Z",
    "priority": "HIGH"
  }
  ```
  * `title` (required): trimmed string, 1–200 characters.
  * `description` (optional/nullable): trimmed string, max 2000 characters.
  * `dueDate` (optional/nullable): ISO 8601 datetime with offset.
  * `priority` (optional): `'LOW' | 'MEDIUM' | 'HIGH'` (defaults to `'MEDIUM'`).
* **Responses:**
  * `201 Created`: `{ "task": TaskDto }`
  * `400 Bad Request`: `VALIDATION_ERROR`

---

### `GET /api/tasks/:id`
Retrieve a single task by UUID.

* **Path Parameter:** `id` (UUID)
* **Responses:**
  * `200 OK`: `{ "task": TaskDto }`
  * `400 Bad Request`: `VALIDATION_ERROR` (invalid UUID)
  * `404 Not Found`: `NOT_FOUND` (missing or owned by another user)

---

### `PATCH /api/tasks/:id`
Partially update a task. Only supplied fields are modified; at least one field must be provided.

* **Path Parameter:** `id` (UUID)
* **Request Body (at least one field required):**
  ```json
  {
    "title": "Updated title",
    "description": null,
    "dueDate": null,
    "priority": "MEDIUM",
    "completed": false
  }
  ```
* **Responses:**
  * `200 OK`: `{ "task": TaskDto }`
  * `400 Bad Request`: `VALIDATION_ERROR`
  * `404 Not Found`: `NOT_FOUND`

---

### `DELETE /api/tasks/:id`
Permanently delete a task.

* **Path Parameter:** `id` (UUID)
* **Responses:**
  * `204 No Content` (empty body)
  * `400 Bad Request`: `VALIDATION_ERROR`
  * `404 Not Found`: `NOT_FOUND`

---

### `POST /api/tasks/:id/complete`
Idempotently mark a task as completed. Repeating the request on an already-completed task returns `200 OK` with the existing task.

* **Path Parameter:** `id` (UUID)
* **Responses:**
  * `200 OK`: `{ "task": TaskDto }`
  * `400 Bad Request`: `VALIDATION_ERROR`
  * `404 Not Found`: `NOT_FOUND`
