# Planora — `WP-8C` Implementation & Security Configuration Report

**Work Package:** `WP-8C` — API Rate Limiting, Security Headers & Non-Blocking Polish  
**Phase:** Phase 8 — Final Product Readiness  
**Date:** 2026-12-22  
**Baseline:** `main` @ `d7d5c6c`  
**Technical Verdict:** **`PASS WITH RETAINED TEST-TIMING NOTES`** _(All WP-8C security, gating, and polish tests passed; full `test:coverage` hit 2 pre-existing CPU/timing-sensitive thresholds under V8 instrumentation)_  
**PO Acceptance Status:** **PENDING** (`WP-8D`–`WP-8F` remain behind separate approval gates)

---

## 1. Files Created & Modified

### Created

- [src/lib/rate-limit.ts](../../src/lib/rate-limit.ts) — Bounded sliding-window rate limiter (`MAX_BUCKETS = 10_000`, `CHAT_RATE_LIMIT_MAX = 20 / 60s`, `AUTH_RATE_LIMIT_MAX = 15 / 60s`, `extractClientIp`).
- [src/lib/origin-guard.ts](../../src/lib/origin-guard.ts) — `validateSameOriginMutation()` rejecting cross-origin/malformed `Origin` mutating `/api/*` requests with `403 FORBIDDEN`.
- [tests/unit/wp8c-security.test.ts](../../tests/unit/wp8c-security.test.ts) (`4` tests) & [tests/integration/wp8c-protection-api.test.ts](../../tests/integration/wp8c-protection-api.test.ts) (`2` tests).

### Modified

- [src/lib/errors.ts](../../src/lib/errors.ts) — Added `FORBIDDEN` (`403`) error code and `ForbiddenError`.
- [src/lib/http.ts](../../src/lib/http.ts) — Wired `validateSameOriginMutation(request)` into `handleRoute()`.
- [src/app/api/chat/route.ts](../../src/app/api/chat/route.ts) — Added per-user `/api/chat` rate limiting (`20 / 60s`, evaluated after `requireCurrentUserId()`).
- [src/app/api/auth/login/route.ts](../../src/app/api/auth/login/route.ts) & [register/route.ts](../../src/app/api/auth/register/route.ts) — Added per-IP auth burst rate limiting (`15 / 60s`).
- [next.config.ts](../../next.config.ts) — Exported `getSecurityHeaders()` and configured `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` (`microphone=(self)`), and `Strict-Transport-Security` (production).
- [src/app/chat-test/page.tsx](../../src/app/chat-test/page.tsx) & [src/components/chat/ChatTestWorkspace.tsx](../../src/components/chat/ChatTestWorkspace.tsx) — Gated `/chat-test` to `404` (`notFound()`) in `NODE_ENV === 'production'` and removed stale Phase 2 copy (`FIND-4-04`).
- [src/components/tasks/SettingsView.tsx](../../src/components/tasks/SettingsView.tsx) — Resolved `FIND-7-04` (`xl:grid-cols-3` + `flex-wrap` `min-w-0` on Theme Mode cards).
- [src/components/chat/ChatPanel.tsx](../../src/components/chat/ChatPanel.tsx) — Resolved `FIND-7-07` (preserves any voice transcript appended while `createConversation()` is in flight).
- [tests/ui/Phase7VoiceUi.test.tsx](../../tests/ui/Phase7VoiceUi.test.tsx) — Added regression assertions for `FIND-7-04` and `FIND-7-07`.
- [tests/agent/reliability-security.test.ts](../../tests/agent/reliability-security.test.ts) — Added `requireCurrentUserId` spy for the `POST /api/chat` malformed-payload test after auth moved ahead of `parseJsonBody`.

---

## 2. Security Evidence

- **API Rate Limiting:** `/api/chat` rejects the 21st request in 60s per authenticated user with HTTP `429 RATE_LIMITED` before budget reservation or AI provider invocation. `/api/auth/login` and `/api/auth/register` reject bursts >15/60s per IP with `429 RATE_LIMITED`. Classic `/api/tasks*` routes remain unaffected. _(Note: in-memory per-instance rate limiting is serverless-compatible with zero paid dependencies; cross-instance shared Redis/DB rate limiting is noted as a future scaling enhancement if multi-region traffic requires it.)_
- **Security Headers & Origin/Host Protection:** `next.config.ts` sets strict same-origin CSP (`frame-ancestors 'none'`), `nosniff`, `DENY`, `Referrer-Policy`, `Permissions-Policy`, and production HSTS without wildcard CORS. `validateSameOriginMutation()` rejects mismatched/null `Origin` headers on mutating requests with `403 FORBIDDEN`.
- **Production Gating (`FIND-4-04`):** `/chat-test` calls `notFound()` in `NODE_ENV === 'production'` and stale Phase 2 copy was removed.
- **Carried-Forward Polish:** `FIND-7-04` and `FIND-7-07` remediated and covered by unit/UI tests; `FIND-7-08` (`100ms` suppression window) remains informational.

---

## 3. Exact Verification Results (`2026-12-22`)

| Check                                             | Result                          | Exact Evidence                                                                                                                                                                                 |
| ------------------------------------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prettier (`--write` on WP-8C files)               | **PASS**                        | Exit code `0`                                                                                                                                                                                  |
| ESLint (`npm.cmd run lint`)                       | **PASS**                        | Exit code `0`; `0` errors, `0` warnings                                                                                                                                                        |
| TypeScript (`npm.cmd run typecheck`)              | **PASS**                        | Exit code `0`; `tsc --noEmit` clean                                                                                                                                                            |
| Production Build (`npm.cmd run build`)            | **PASS**                        | Exit code `0`; `24/24` routes compiled                                                                                                                                                         |
| `tests/unit/wp8c-security.test.ts`                | **PASS**                        | `4/4` tests passed                                                                                                                                                                             |
| `tests/integration/wp8c-protection-api.test.ts`   | **PASS**                        | `2/2` tests passed                                                                                                                                                                             |
| `tests/ui/Phase7VoiceUi.test.tsx`                 | **PASS**                        | `4/4` tests passed (`FIND-7-04`, `FIND-7-07`)                                                                                                                                                  |
| `tests/agent/reliability-security.test.ts`        | **PASS**                        | `6/6` tests passed                                                                                                                                                                             |
| `tests/ui/PlanoraWorkspace.test.tsx` (standalone) | **PASS**                        | `6/6` tests passed (`13.55s`)                                                                                                                                                                  |
| `npm.cmd run test:coverage`                       | **61/63 files (290/292 tests)** | 2 timing-sensitive failures under V8 coverage load: `PlanoraWorkspace.test.tsx:438` (`5000ms` timeout) and pre-existing `TD-TEST-003` `projects-tags-api.test.ts:585` (`365.80ms` vs `<300ms`) |

---

## 4. Governance, `D-041` & Git State

- **`D-041` & Budget:** `VERIFIED_FREE_TIER_MODELS = []` preserved fail-closed; ₹25 monthly cap intact; zero live/paid Gemini calls; zero `.env*` reads.
- **Git Baseline & Status:** `main` @ `d7d5c6c`; zero Git staging, commits, pushes, resets, or stashes performed.
- **Next Gate:** Awaiting Product Owner review/acceptance of `WP-8C` and explicit authorization for **`WP-8D` (Production Database Pooling & Deployment Readiness)**.
