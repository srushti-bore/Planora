# Planora — `WP-8A` Specification Review Report

**Work Package:** `WP-8A` — Architecture, Auth & Deployment Specification Closure  
**Phase:** Phase 8 — Final Product Readiness  
**Review Date:** 2026-12-21  
**Baseline:** `main` @ `d66d67f`  
**Technical Verdict:** **`PASS`** _(4 documentation findings identified and remediated in [AUTH_ARCHITECTURE.md](../AUTH_ARCHITECTURE.md))_  
**PO Acceptance Status:** **PENDING** (Awaiting PO acceptance of `WP-8A` and authorization for `WP-8B`)

---

## 1. Twelve-Area Specification Evaluation

| #   | Evaluation Criterion                                 | Verification Basis                                                                                 | Result                | Notes                                                                                                                                                                  |
| --- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Authentication architecture & identity lifecycle     | Verified by source inspection ([AUTH_ARCHITECTURE.md](../AUTH_ARCHITECTURE.md) §§1–2)              | **PASS**              | Covers `'local-user'` shortcomings, `users` + `sessions`, register/login/me/logout/logout-all.                                                                         |
| 2   | Password hashing & security parameters               | Verified by source inspection (`AUTH_ARCHITECTURE.md` §2.3)                                        | **PASS (Remediated)** | Added explicit `scrypt` (`N=16384, r=8, p=1, keylen=64`), 16-byte salt, `timingSafeEqual`, min/max password bounds, and constant-time anti-enumeration (`FIND-8A-01`). |
| 3   | Session token generation & storage                   | Verified by source inspection (`AUTH_ARCHITECTURE.md` §§2.2–2.3)                                   | **PASS**              | 32-byte `base64url` opaque token; only `sha256(token)` stored in `sessions.token_hash`.                                                                                |
| 4   | Cookie security attributes                           | Verified by source inspection (`AUTH_ARCHITECTURE.md` §2.3)                                        | **PASS (Remediated)** | `HttpOnly: true`, `SameSite: 'lax'`, `Path: '/'`, `Secure: NODE_ENV === 'production'`, `Max-Age`, plus Origin/Host CSRF defense-in-depth in `WP-8C` (`FIND-8A-03`).    |
| 5   | Session expiry, renewal, revocation & logout         | Verified by source inspection (`AUTH_ARCHITECTURE.md` §2.3)                                        | **PASS**              | Bounded `SESSION_TTL_DAYS` (`1..30`, default `7`), `< 50%` sliding refresh, `revoked_at` on logout/logout-all.                                                         |
| 6   | Server-side identity resolution                      | Verified by source inspection (`AUTH_ARCHITECTURE.md` §§2.1, 2.3)                                  | **PASS (Remediated)** | Clarified async `requireCurrentUserId(): Promise<string>` and prohibited `'local-user'` fallback in API routes (`FIND-8A-02`).                                         |
| 7   | API authentication & `401` handling                  | Verified by source inspection ([API.md](../API.md), `AUTH_ARCHITECTURE.md` §3.1)                   | **PASS**              | Protected endpoints vs public `/api/health` + `/api/auth/*`, `401 UNAUTHORIZED` envelope.                                                                              |
| 8   | Cross-user isolation & `404` behavior                | Verified by source inspection (`AUTH_ARCHITECTURE.md` §3.2)                                        | **PASS**              | Foreign resource IDs return `404 NOT_FOUND` (no existence enumeration).                                                                                                |
| 9   | Database schema requirements                         | Verified by source inspection (`AUTH_ARCHITECTURE.md` §2.2, [schema.ts](../../src/db/schema.ts))   | **PASS**              | `users` & `sessions` tables with `ON DELETE CASCADE`; existing 8 tables retain `user_id text`.                                                                         |
| 10  | Deployment architecture & operational requirements   | Verified by source inspection (`AUTH_ARCHITECTURE.md` §4)                                          | **PASS**              | Serverless `pg.Pool` bounds, TLS `DATABASE_URL`, env var names only (zero secrets).                                                                                    |
| 11  | Consistency across Architecture, API & Security docs | Verified by source inspection (`ARCHITECTURE.md`, `API.md`, `SECURITY.md`, `AUTH_ARCHITECTURE.md`) | **PASS (Remediated)** | Corrected premature `"Approved Specification"` label to `"Complete Specification (WP-8A) — Pending PO Acceptance"` (`FIND-8A-04`).                                     |
| 12  | Five mandatory two-user acceptance scenarios         | Verified by source inspection (`AUTH_ARCHITECTURE.md` §3.2)                                        | **PASS**              | All 5 scenarios explicitly defined for `WP-8B` integration tests on `planora_test`.                                                                                    |

---

## 2. WP-8A Review Findings & Remediations

| ID           | Severity   | Finding                                                                                                                                                                | Remediation Applied                                                                                                                                                                                                     |
| ------------ | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `FIND-8A-01` | **MEDIUM** | Password hashing lacked explicit `scrypt` cost parameters (`N, r, p`), password length bounds, email normalization, and anti-enumeration login rule.                   | Added `N=16384, r=8, p=1, keylen=64`, 16-byte salt, `8..128` char password validation, lowercased email, and generic `401` with dummy scrypt check in [AUTH_ARCHITECTURE.md](../AUTH_ARCHITECTURE.md#L40-L43).          |
| `FIND-8A-02` | **MEDIUM** | `AUTH_ARCHITECTURE.md` did not address Next.js 16 async `cookies()` (`requireCurrentUserId(): Promise<string>`) or prohibit `'local-user'` dev fallback in API routes. | Specified async `requireCurrentUserId(): Promise<string>` and explicitly prohibited `'local-user'` API fallback (`agent:cli` & tests pass explicit context) in [AUTH_ARCHITECTURE.md](../AUTH_ARCHITECTURE.md#L25-L26). |
| `FIND-8A-03` | **LOW**    | Mutating cookie-authenticated `/api/*` routes needed explicit Origin/Host CSRF defense-in-depth alongside `SameSite=Lax`.                                              | Documented `Origin`/`Host` consistency check for `WP-8C` in [AUTH_ARCHITECTURE.md](../AUTH_ARCHITECTURE.md#L50).                                                                                                        |
| `FIND-8A-04` | **INFO**   | `AUTH_ARCHITECTURE.md` line 3 prematurely read `Approved Specification (WP-8A)` prior to PO review.                                                                    | Updated status line to `Complete Specification (WP-8A) — Pending PO Acceptance` in [AUTH_ARCHITECTURE.md](../AUTH_ARCHITECTURE.md#L3).                                                                                  |

---

## 3. Testable Acceptance Criteria for `WP-8B` through `WP-8F`

- **`WP-8B` (Real Auth & Two-User Isolation):**
  1. `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` pass unit and `planora_test` integration tests (`scrypt` + `sha256` token storage; raw token never stored).
  2. Unauthenticated requests to every protected `/api/*` route return HTTP `401` with `{ error: { code: "UNAUTHORIZED" } }`.
  3. All 5 mandatory 2-user isolation scenarios pass on `planora_test` (User B accessing User A's tasks, conversations, messages, or `pending_actions` returns `404`; logout/expired session returns `401`).
  4. Existing unit, UI, agent, and integration suites pass without weakening assertions.
- **`WP-8C` (Rate Limiting, Security Headers & Polish):**
  1. Excessive requests to `/api/chat` and `/api/auth/{login,register}` return HTTP `429 RATE_LIMITED` without invoking AI providers or leaking internals.
  2. `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `CSP`, and `Origin`/`Host` checks verified on responses.
  3. `/chat-test` returns `404` when `NODE_ENV === 'production'` and stale Phase 2 copy (`FIND-4-04`) is removed.
  4. Evaluated `FIND-7-04`, `FIND-7-07`, `FIND-7-08` with regression tests for any applied fixes.
- **`WP-8D` (Database Pooling & Deployment Readiness):**
  1. `pg.Pool` in `src/db/client.ts` enforces bounded serverless pool settings and SSL/TLS config without exposing credentials.
  2. Drizzle migrations (`0000`–`0008+`) verified cleanly on `planora_test`; `GET /api/health` verified (`200`/`503`).
  3. Deployment & operations runbook covers env names, build/runtime, migrations, health, logging, backup/restore, and rollback.
- **`WP-8E` (Gemini Free-Tier Gate `D-041`, Voice Hardware & Multilingual E2E):**
  1. **Blocked until** `D-041` is independently verified and explicitly PO-approved (`VERIFIED_FREE_TIER_MODELS = []` untouched until then).
  2. Physical mic/speaker checklist (`FIND-7-06`) and live `en-IN`/`hi-IN`/Hinglish E2E verified only with actual hardware and authorized Free-Tier models.
- **`WP-8F` (Final Security Audit & Release Acceptance):**
  1. Independent read-only audit + full suite (`prettier --check`, `lint`, `typecheck`, `test:coverage` `>= 80%`, `next build`, browser verification) pass with zero unresolved Critical/High blockers.
  2. Explicitly separates **Offline/Classic+Auth Readiness** vs **Fully Integrated AI Readiness** if `D-041` remains open.

---

## 4. Required Reporting Summary (`WP-8A` Review)

1. **Work package:** `WP-8A` — Architecture, Auth & Deployment Specification Closure (Review & Doc Remediation).
2. **Implementation status:** Specification review complete; no application code implemented (by governance rule).
3. **Files created:** `docs/reports/Planora_WP-8A_Review_Report.md`.
4. **Files modified:** [docs/AUTH_ARCHITECTURE.md](../AUTH_ARCHITECTURE.md) (closed `FIND-8A-01`..`04`).
5. **Files intentionally not modified:** All `src/`, `tests/`, `drizzle/`, `package.json`, `.env*`, and prior Phase 1–7 reports.
6. **Tests executed:** Formatting check (`prettier --write` / `--check` on WP-8A docs); no code/runtime tests modified or executed in doc-only `WP-8A`.
7. **Exact test results:** Prettier formatting clean (`exit code 0`).
8. **Security verification:** Zero `.env*` reads; `VERIFIED_FREE_TIER_MODELS = []` preserved; zero `'local-user'` API bypasses allowed in spec.
9. **Git branch & baseline:** `main` @ `d66d67f`.
10. **Git status summary:** Only `docs/` files modified/untracked (`M docs/API.md`, `M docs/ARCHITECTURE.md`, `M docs/REPO_MEMORY.md`, `?? docs/AUTH_ARCHITECTURE.md`, `?? docs/PLANORA_PHASE8_IMPLEMENTATION_PLAN.md`, `?? docs/reports/Planora_Phase8_Readiness_Assessment_Report.md`, `?? docs/reports/Planora_WP-8A_Architecture_Specification_Closure_Report.md`, `?? docs/reports/Planora_WP-8A_Review_Report.md`). Zero Git operations performed.
11. **Findings resolved:** `FIND-8A-01`, `FIND-8A-02`, `FIND-8A-03`, `FIND-8A-04`.
12. **Findings carried forward:** `FIND-7-04`..`FIND-7-08` (unchanged for `WP-8C`/`WP-8E`), `D-041` OPEN.
13. **Blockers & unverified items:** `WP-8B`–`WP-8D` awaiting sequential PO authorization; `WP-8E` blocked by `D-041` & physical hardware.
14. **Budget & `D-041` status:** ₹25 cap intact; `D-041` **OPEN & fail-closed** (`VERIFIED_FREE_TIER_MODELS = []`).
15. **Final technical verdict:** **`PASS`** (Specification ready for PO acceptance).
16. **PO decision required:** Formal acceptance of **`WP-8A`** and explicit authorization to implement **`WP-8B`**.
