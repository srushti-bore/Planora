# Planora — Phase 8 Authentication, Session & Deployment Architecture (`WP-8A`)

**Status:** Complete Specification (`WP-8A`) — Pending PO Acceptance; Implementation deferred to `WP-8B`–`WP-8D`  
**Related:** [ARCHITECTURE.md](ARCHITECTURE.md), [API.md](API.md), [SECURITY.md](SECURITY.md), [PLANORA_PHASE8_IMPLEMENTATION_PLAN.md](PLANORA_PHASE8_IMPLEMENTATION_PLAN.md)

---

## 1. Current Authentication Architecture & Shortcomings

- **Current Implementation:** [src/lib/current-user.ts](../src/lib/current-user.ts) exports `getCurrentUserId()` returning the hardcoded constant `LOCAL_USER_ID = 'local-user'`.
- **Database Columns:** All user-owned tables (`projects`, `tags`, `recurrence_rules`, `tasks`, `usage_records`, `conversations`, `pending_actions`, `tool_call_logs`) already store `user_id text NOT NULL DEFAULT 'local-user'`, and every repository method already filters by `user_id`.
- **Shortcomings for Production:**
  1. Zero authentication: any caller hitting `/api/*` operates as `'local-user'`.
  2. No unauthenticated `401 UNAUTHORIZED` boundary.
  3. No `users` or `sessions` persistence, password/credential verification, session expiry, or revocation.
  4. No separation between local single-user dev data (`'local-user'`) and multi-user production accounts.

---

## 2. Target Real-Session Authentication Architecture

### 2.1 Design Goals

- Zero-trust server-side identity resolution: `userId` is **never** accepted from request bodies, query params, headers, or AI tool arguments.
- Replaceable boundary: replace synchronous `getCurrentUserId()` in `src/lib/current-user.ts` with async `requireCurrentUserId(): Promise<string>` (Next.js 16 `cookies()` is async) without changing repository or agent tool signatures.
- **No Auth Bypass Backdoor:** API routes must **never** fall back to `'local-user'` when a session cookie is missing, even in development. CLI scripts (`npm run agent:cli`) and integration tests must supply an explicit `userId` / real session row rather than bypassing `requireCurrentUserId()`.
- Dependency minimalism: use Node.js built-in `crypto` (`scryptSync` + `timingSafeEqual` for password hashing; `randomBytes(32)` + SHA-256 token hashing for opaque session tokens) and standard HTTP-only cookies — no heavy external auth vendor lock-in required for v1 free-tier deployment.

### 2.2 Database Ownership & Migration Implications (`WP-8B`)

Add two tables via Drizzle migration in `WP-8B`:

1. **`users`**: `id` (`uuid` PK), `email` (`varchar(255)` unique, lowercased index), `name` (`varchar(100)`), `password_hash` (`text`), `created_at`, `updated_at`.
2. **`sessions`**: `id` (`uuid` PK), `user_id` (`uuid` FK → `users.id` `ON DELETE CASCADE`), `token_hash` (`text` unique index — SHA-256 of cookie token; raw token is never stored in DB), `expires_at` (`timestamptz`), `revoked_at` (`timestamptz` nullable), `created_at`, `last_seen_at` (`timestamptz`).

- **Existing `user_id` Columns:** Existing tables retain `user_id text NOT NULL` (storing `users.id::text` for authenticated users and `'local-user'` only for legacy local dev rows), avoiding a destructive type rewrite of 8 existing tables while keeping existing indexes intact. Remove or guard `.default('local-user')` expectations in app code so authenticated routes always pass `userId` explicitly.

### 2.3 Session Lifecycle (Creation, Validation, Expiry, Revocation, Logout)

1. **Registration / Sign-In (`POST /api/auth/register`, `POST /api/auth/login`):**
   - Normalize `email` (`trim().toLowerCase()`); validate email and password (`min 8`, `max 128` chars) with Zod `.strict()`.
   - Hash passwords using `crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 })` with a 16-byte `crypto.randomBytes(16)` salt stored as `scrypt$N$r$p$saltHex$hashHex`, verified via `crypto.timingSafeEqual`.
   - Login must return generic `401 UNAUTHORIZED` (`"Invalid email or password"`) on both unknown email and password mismatch (constant-time dummy scrypt check when email is absent) to prevent account enumeration.
   - Generate 32-byte cryptographic random token (`base64url`), store `sha256(token)` in `sessions` with `expires_at = now + SESSION_TTL_DAYS` (default `7` days, bounded `1..30`), and set cookie `planora_session`:
     - `HttpOnly: true`, `SameSite: 'lax'`, `Path: '/'`, `Secure: NODE_ENV === 'production'`, `Max-Age: SESSION_TTL_DAYS * 86400`.
2. **Validation (`requireCurrentUserId()`):**
   - Read `planora_session` cookie via `await cookies()`.
   - Hash token (`sha256`) and query `sessions` where `token_hash = $1 AND revoked_at IS NULL AND expires_at > now()`.
   - If missing, invalid, revoked, or expired → throw `UnauthorizedError` (`401 UNAUTHORIZED`).
   - Sliding refresh: if remaining TTL `< 50%`, extend `expires_at` and `last_seen_at`.
   - CSRF defense-in-depth (`WP-8C`): mutating `/api/*` requests verify `SameSite=Lax` cookie plus `Origin`/`Host` consistency when `Origin` header is present.
3. **Revocation & Logout (`POST /api/auth/logout`, `POST /api/auth/logout-all`):**
   - Set `revoked_at = now()` on the active session row (or all rows for `user_id` on `logout-all`) and clear `planora_session` (`Max-Age=0`).
4. **Session Inspection (`GET /api/auth/me`):**
   - Returns `{ user: { id, email, name } }` (`200`) or `401 UNAUTHORIZED`.

---

## 3. API Authentication & Cross-User Isolation Contract

### 3.1 Endpoint Classification

- **Public:** `GET /api/health` (returns `{ status, app, database, timestamp }` only — no user data), `POST /api/auth/login`, `POST /api/auth/register`, `GET /api/auth/me` (returns `401` when unauthenticated), sign-in page UI.
- **Authenticated (Strict `401 UNAUTHORIZED` if no valid session):**
  - All `/api/tasks*`, `/api/projects*`, `/api/tags*`, `/api/recurrences*`, `/api/trash*`
  - All `/api/conversations*`, `/api/chat`, `/api/confirmations*`, `/api/traces`, `/api/usage*`
- **Diagnostic Route (`/chat-test`):** Disabled in `NODE_ENV === 'production'` (returns `404`), and stale Phase 2 copy fixed (`FIND-4-04`) in `WP-8C`.

### 3.2 Cross-User Data Isolation Model & Two-User Acceptance Scenarios

- **Rule:** Foreign resource IDs (`taskId`, `projectId`, `tagId`, `conversationId`, `pendingActionId`, `usageId`) owned by User B **must** return `404 NOT_FOUND` (not `403`, preventing resource-existence enumeration) when requested by User A.
- **Mandatory Two-User Acceptance Scenarios (`WP-8B` Integration Suite on `planora_test`):**
  1. Unauthenticated `GET/POST/PATCH/DELETE` across all protected routes → `401 UNAUTHORIZED`.
  2. User A creates task/project/tag/conversation/pending_action/usage → User B `GET`/`PATCH`/`DELETE`/`confirm`/`cancel` with User A's IDs → `404 NOT_FOUND`; User A's data unchanged.
  3. User A logs out (`POST /api/auth/logout`) → reusing User A's prior cookie → `401 UNAUTHORIZED`.
  4. Expired `sessions.expires_at` row → `401 UNAUTHORIZED`.
  5. AI agent `runChat` / `buildTaskTools(ctx)` invoked under User B session cannot read or mutate User A's tasks or `pending_actions`.

---

## 4. Target Deployment Architecture & Environment Requirements (`WP-8D`)

- **Compute & Database:** Next.js App Router deployed on a free-tier Node/serverless host with managed pooled PostgreSQL (`DATABASE_URL` with SSL/TLS in production; `pg.Pool` `max` bounded for serverless concurrency, e.g. `max: 5–10`, `idleTimeoutMillis: 10_000`).
- **Required Production Environment Variables (Names Only — Never Commit Values):**
  - `DATABASE_URL` (pooled PostgreSQL connection string with TLS)
  - `SESSION_SECRET` / `AUTH_COOKIE_NAME` (if signing/naming configured; minimum 32-char secret in prod)
  - `SESSION_TTL_DAYS` (default `7`)
  - `APP_TIMEZONE` (e.g. `Asia/Kolkata`)
  - `AI_PROVIDER=google`, `GEMINI_API_KEY`, `AI_MODEL_FAST`, `AI_MODEL_ADVANCED`, `AI_MODEL_FALLBACK` (optional if AI disabled via `D-041`)
  - `AI_MONTHLY_BUDGET_INR=25`, `AI_BUDGET_WARN_PCT=80`, `AI_USD_TO_INR_RATE=85`
  - `MAX_AGENT_STEPS=8`, `MAX_HISTORY_MESSAGES=30`, `MAX_OUTPUT_TOKENS=1024`, `LOG_LEVEL=info`
- **Security Headers & Rate Limiting (`WP-8C`):**
  - Rate limit `/api/chat` and `/api/auth/{login,register}` per user/IP (`429 RATE_LIMITED`).
  - Set `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and strict same-origin API policy in `next.config.ts`.

---

## 5. Work-Package Dependency Map & `D-041` Boundary

| Work Package                          | Depends On                 | `D-041` Dependency                                               | Exit Gate                                                    |
| ------------------------------------- | -------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------ |
| `WP-8A` (This Spec)                   | Phase 7 PO Acceptance      | Independent                                                      | Specs closed & PO approved                                   |
| `WP-8B` (Auth & Isolation)            | `WP-8A`                    | Independent                                                      | Real sessions + 2-user isolation tests pass                  |
| `WP-8C` (Rate Limit, Headers, Polish) | `WP-8B`                    | Independent                                                      | `429` rate limit + headers + `/chat-test` prod gate pass     |
| `WP-8D` (Pooling & Ops Runbook)       | `WP-8C`                    | Independent                                                      | `pg.Pool` hardened + ops runbook + `/api/health` smoke pass  |
| `WP-8E` (Live Gemini & Hardware)      | `WP-8B`–`WP-8D`            | **BLOCKED BY `D-041` & Hardware**                                | PO authorizes Free-Tier IDs + `test:live` + `FIND-7-06` pass |
| `WP-8F` (Final Release Audit)         | `WP-8D` (+ `WP-8E` for AI) | Partial (Classic/Auth ready without `D-041`; AI release blocked) | Final Release Acceptance Package                             |
