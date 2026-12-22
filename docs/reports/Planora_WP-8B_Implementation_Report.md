# Planora — `WP-8B` Implementation & Security Evidence Report

**Work Package:** `WP-8B` — Real Authentication & Two-User Isolation  
**Phase:** Phase 8 — Final Product Readiness  
**Date:** 2026-12-21  
**Baseline:** `main` @ `d66d67f`  
**Technical Verdict:** **`PASS`**  
**PO Acceptance Status:** **PENDING** (`WP-8C`–`WP-8F` remain behind separate approval gates)

---

## 1. Files Created & Modified

### Created

- [src/lib/auth-crypto.ts](../../src/lib/auth-crypto.ts) — `scryptSync` (`N=16384, r=8, p=1, keylen=64`) password hashing + `timingSafeEqual`, dummy-check anti-enumeration, 32-byte `base64url` opaque session tokens, SHA-256 token hashing.
- [src/lib/auth-cookies.ts](../../src/lib/auth-cookies.ts) — `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` (prod) cookie helpers (`planora_session`).
- [src/validation/auth.schema.ts](../../src/validation/auth.schema.ts) — Strict Zod schemas (`registerSchema`, `loginSchema`) with normalized lowercase email and `8..128` char password bounds.
- [src/repositories/auth.repository.ts](../../src/repositories/auth.repository.ts) — Lazy-DB Drizzle repository for `users` & `sessions`, `23505` `ConflictError`, active session lookup, sliding refresh, revocation.
- [src/services/auth.service.ts](../../src/services/auth.service.ts) — Registration, login, session validation with `< 50%` TTL sliding renewal, logout, and logout-all.
- [src/app/api/auth/register/route.ts](../../src/app/api/auth/register/route.ts), [login/route.ts](../../src/app/api/auth/login/route.ts), [logout/route.ts](../../src/app/api/auth/logout/route.ts), [logout-all/route.ts](../../src/app/api/auth/logout-all/route.ts), [me/route.ts](../../src/app/api/auth/me/route.ts).
- [src/components/auth/AuthScreen.tsx](../../src/components/auth/AuthScreen.tsx) — Accessible Sign-In / Create Account UI reusing `AtmosphericScene`.
- [drizzle/0008_sparkling_jackal.sql](../../drizzle/0008_sparkling_jackal.sql) + Drizzle snapshot/journal (`0008`).
- [tests/unit/auth.service.test.ts](../../tests/unit/auth.service.test.ts) (`4` tests) & [tests/integration/auth-isolation-api.test.ts](../../tests/integration/auth-isolation-api.test.ts) (`2` multi-scenario integration tests on `planora_test`).

### Modified

- [src/db/schema.ts](../../src/db/schema.ts) — Added `users` and `sessions` (`ON DELETE CASCADE`) tables and indexes.
- [src/lib/errors.ts](../../src/lib/errors.ts) — Added `UNAUTHORIZED` (`401`) error code and `UnauthorizedError`.
- [src/lib/env.ts](../../src/lib/env.ts) — Added `SESSION_TTL_DAYS` (`1..30`, default `7`).
- [src/lib/current-user.ts](../../src/lib/current-user.ts) — Replaced synchronous `getCurrentUserId()` with async `requireCurrentUser()` / `requireCurrentUserId()` (dynamic `next/headers` `cookies()`, zero `'local-user'` fallback).
- All 31 protected API route files in `src/app/api/**` — Migrated from `getCurrentUserId()` to `await requireCurrentUserId()`.
- [src/app/page.tsx](../../src/app/page.tsx) & [src/components/tasks/PlanoraWorkspace.tsx](../../src/components/tasks/PlanoraWorkspace.tsx) — Server-side session check rendering `AuthScreen` when unauthenticated and `Sign out` control when signed in.
- [scripts/agent-cli.ts](../../scripts/agent-cli.ts) & existing route-calling test files — Updated CLI to explicit `LOCAL_USER_ID` and existing route test spies to async `requireCurrentUserId`.

---

## 2. Database Schema & Migrations

- Added `users` (`id`, `email` unique lowercased index, `name`, `password_hash`, `created_at`, `updated_at`) and `sessions` (`id`, `user_id` FK → `users.id` `ON DELETE CASCADE`, `token_hash` unique index, `expires_at`, `revoked_at`, `created_at`, `last_seen_at`).
- Generated [0008_sparkling_jackal.sql](../../drizzle/0008_sparkling_jackal.sql) and applied sequentially to `planora_test` (`DRIZZLE_TARGET=test`) then `planora_dev`.

---

## 3. Authentication & Session Security Evidence

- **Password Security:** `scryptSync` (`N=16384, r=8, p=1, keylen=64`) with 16-byte random salt, `timingSafeEqual`, and dummy scrypt verification on unknown email (`401 "Invalid email or password"`).
- **Session Security:** 32-byte `base64url` opaque tokens; only SHA-256 `token_hash` is persisted (`auth-isolation-api.test.ts` asserts `sessions[0].tokenHash !== rawToken`). `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` in production.
- **No Auth Bypass:** `requireCurrentUserId()` has zero `'local-user'` fallback. All unauthenticated requests to protected endpoints return HTTP `401 UNAUTHORIZED`.

---

## 4. Two-User Isolation Verification (`planora_test`)

Verified by execution in [auth-isolation-api.test.ts](../../tests/integration/auth-isolation-api.test.ts):

1. **Unauthenticated `401`:** `/api/auth/me`, `/api/tasks`, `POST /api/tasks`, `/api/conversations`, `/api/confirmations`, `/api/traces`, `/api/usage`, `POST /api/chat` all return `401 UNAUTHORIZED`.
2. **User A cannot read User B's tasks:** `GET /api/tasks` excludes User B's task; `GET /api/tasks/:id` returns `404`.
3. **User A cannot modify or delete User B's tasks:** `PATCH` and `DELETE /api/tasks/:id` return `404`; User B's task remains intact.
4. **User A cannot access User B's conversations/messages:** `GET /api/conversations` excludes User B's chat; `GET/PATCH/DELETE /api/conversations/:id` return `404`.
5. **User A cannot confirm or cancel User B's pending actions:** `GET /api/confirmations` excludes User B's pending action; `POST /api/confirmations/:id/{confirm,cancel}` return `404`.
6. **Lifecycle:** Registration `201`, duplicate email `409`, login `200`, bad credentials `401`, `logout` revocation + `Max-Age=0`, `logout-all`, and expired session `401` all passed.

---

## 5. Exact Verification Results (`2026-12-21`)

| Check                                               | Result   | Exact Evidence                                                                                                                                                                      |
| --------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Formatting (`prettier --write` on WP-8B files)      | **PASS** | Exit code `0`                                                                                                                                                                       |
| ESLint (`npm.cmd run lint`)                         | **PASS** | Exit code `0`; `0` errors, `0` warnings                                                                                                                                             |
| TypeScript (`npm.cmd run typecheck`)                | **PASS** | Exit code `0`; `tsc --noEmit` clean                                                                                                                                                 |
| Production Build (`npm.cmd run build`)              | **PASS** | Exit code `0`; `24/24` routes compiled (including all `/api/auth/*`)                                                                                                                |
| Full Suite & Coverage (`npm.cmd run test:coverage`) | **PASS** | **`61/61` test files, `286/286` tests passed**; `All files`: **`87.35%` lines**, `87.16%` statements, `85.27%` functions, `76.98%` branches; `[EVALS] 32/32`, `[VOICE_EVALS] 22/22` |
| Auth Module Line Coverage                           | **PASS** | `auth-cookies.ts` `100%`, `current-user.ts` `100%`, `auth.schema.ts` `100%`, `auth.service.ts` `97.72%`, `auth-crypto.ts` `90.32%`, `auth.repository.ts` `75.86%`                   |

_(Note: Live browser E2E against `AuthScreen` in Chrome DevTools was not executed in `WP-8B`; UI/route behavior is verified via SSR/build compilation + unit/integration suites.)_

---

## 6. Governance, `D-041` & Git State

- **`D-041` & Budget:** `VERIFIED_FREE_TIER_MODELS = []` preserved fail-closed; ₹25 monthly cap intact; zero live/paid Gemini calls; zero `.env*` reads.
- **Git Baseline & Status:** `main` @ `d66d67f`; zero Git staging, commits, pushes, resets, or stashes performed.
- **Technical Verdict:** **`PASS`** — Ready for Product Owner review and `WP-8C` authorization.
