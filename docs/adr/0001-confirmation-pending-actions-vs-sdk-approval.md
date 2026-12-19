# ADR-0001: Database `pending_actions` & REST Endpoints vs Vercel AI SDK Native `toolApproval`

- **Status:** Accepted (Phase 6)
- **Date:** 2026-12-18
- **Related Requirements:** `FR-SAFE-001`–`FR-SAFE-006`, `FR-TOOL-004`, `D-021`, `D-022`, `D-023`

## Context

`deleteTask` is destructive (`FR-SAFE-001`). Even though the Vercel AI SDK (`ai@7.1.14`) provides native tool-approval primitives (`needsApproval`, `ToolApprovalRequestOutput`, `ToolApprovalResponseOutput`, and client-side `lastAssistantMessageIsCompleteWithApprovalResponses`), Phase 6 (`docs/PHASES.md` §174–186, `docs/ARCHITECTURE.md` §6.3) requires durable, single-use, user-scoped confirmation tracking across page reloads, tabs, and the future Phase 7 voice flow.

## Options Evaluated

### Option 1: Vercel AI SDK Native `toolApproval` (`needsApproval`)

- **How it works:** The model pauses on a tool invocation and emits an approval-request UI message part; the client collects approval and submits another `POST /api/chat` round-trip containing `ToolApprovalResponseOutput` so the SDK resumes tool execution inside the chat transport.
- **Pros:** Tightly integrated with `useChat`, zero custom REST endpoints required for simple single-session desktop flows.
- **Cons:**
  1. Approval state lives primarily inside chat message state rather than an indexed, queryable database table with independent TTL (`expires_at`) and audit resolution timestamps (`resolved_at`).
  2. Clicking **Confirm** re-enters `/api/chat` (incurring an additional LLM preflight / budget check and coupling deletion execution to live Gemini availability).
  3. Concurrent confirmation across two browser tabs has no transactional row lock (`SELECT ... FOR UPDATE`) independent of message replay.

### Option 2: Database `pending_actions` Table + REST Confirm/Cancel Endpoints (Selected)

- **How it works:**
  1. `deleteTask` verifies ownership via `taskService.getById(userId, id)`, inserts a `PENDING` row in `pending_actions` expiring in 10 minutes (`DEFAULT_CONFIRMATION_TTL_MS = 600_000`), and returns `{ status: 'confirmation_required', confirmationId, expiresAt, deleted: false }`.
  2. `ConfirmationCard` renders `Confirm delete` / `Cancel`, initialized and reconciled against `GET /api/confirmations`.
  3. Clicking Confirm calls `POST /api/confirmations/:id/confirm`, which runs `confirmationRepository.resolvePendingTx` (`SELECT ... FOR UPDATE` within a PostgreSQL transaction), verifies `user_id` ownership (`404` otherwise), checks `status === 'PENDING'` and `expires_at > now` (`409 CONFLICT` otherwise), transitions status to `CONFIRMED` or `EXPIRED`, and executes `taskService.delete(...)`.
  4. Clicking Cancel calls `POST /api/confirmations/:id/cancel`, atomically marking the row `CANCELLED`.
- **Pros:**
  1. **Zero AI dependency on confirm:** Deleting a task after confirmation succeeds even if Gemini quota is exhausted or the ₹25 budget ceiling is reached mid-session.
  2. **Concurrency & single-use guarantee:** PostgreSQL row-level `FOR UPDATE` guarantees concurrent confirm/cancel requests resolve cleanly (`200` for winner, `409 CONFLICT` for loser) with zero duplicate deletions.
  3. **Cross-reload & multi-modal continuity:** Status survives browser reloads via `GET /api/confirmations` and works cleanly for both chat buttons and future Phase 7 voice confirmation (`FR-VOICE`).
  4. **Explicit TTL & auditability:** 10-minute expiration (`expires_at`) and resolution timestamp (`resolved_at`) are first-class relational columns.

## Decision

Adopt **Option 2 (`pending_actions` + REST endpoints)** for Planora's safety gate. `VERIFIED_FREE_TIER_MODELS` remains empty (`D-041`), and zero destructive tool bypasses are permitted in code or prompts.

## Consequences

- Client UI components (`ToolCallCard`, `ConfirmationCard`, `ChatPanel`) fetch `GET /api/confirmations` via SWR and trigger `onMutatingToolSuccess()` directly on `POST /api/confirmations/:id/confirm` so the classic `TasksPanel` updates immediately.
- Reversal or future hybrid extension (e.g., mapping `ToolApprovalRequestOutput` onto `pending_actions`) remains straightforward because `ConfirmationService` encapsulates all state transitions cleanly behind REST endpoints.
