# Planora — Phase 8 Implementation Plan (`WP-8A`–`WP-8F`)

**Phase:** Phase 8 — Final Product Readiness (Auth, Hardening, Deployment & Release Verification)  
**Plan Date:** 2026-12-19  
**Baseline:** `main` @ `d66d67f` (Phase 7 PO ACCEPTED WITH OPEN ITEMS)  
**Plan Status:** **DRAFT — AWAITING PRODUCT OWNER APPROVAL OF WORK-PACKAGE SCOPE & SEQUENCE**  
**Source Authority:** [PHASES.md](PHASES.md) (Phase 8), [SECURITY.md](SECURITY.md) (§7), [Planora_Phase8_Readiness_Assessment_Report.md](reports/Planora_Phase8_Readiness_Assessment_Report.md)

---

## 1. Governance & Non-Negotiable Constraints

1. **Work-Package Discipline:** Execute sequentially one work package at a time (`WP-8A` → `WP-8F`) after explicit Product Owner approval of this plan.
2. **D-041 Boundary:** `VERIFIED_FREE_TIER_MODELS = []` in [src/agent/provider.ts](../src/agent/provider.ts#L52) **must remain unchanged** during `WP-8A`–`WP-8D`. No live Gemini calls, no paid API calls, and no automatic paid upgrades are permitted without separate `D-041` authorization in `WP-8E`.
3. **Classic Mode & Phase 1–7 Preservation:** Preserve all Classic Mode To-Do features, `AtmosphericScene`, Light/Dark/System themes, ₹20/₹25 monthly budget enforcement, Phase 6 `pending_actions` confirmation, and Phase 7 safe voice defaults (`autoSend: false`, `autoSpeak: false`).
4. **Secrets & Git:** Never read, print, or commit `.env` / `.env.local` / secrets. No unapproved dependencies without explicit approval.

---

## 2. Work-Package Breakdown (`WP-8A` through `WP-8F`)

### `WP-8A` — Architecture, Auth & Deployment Specification Closure

- **D-041 Dependency:** **Independent** (can proceed immediately without resolving `D-041`).
- **Objective & Scope:** Close architectural decisions for real session authentication (`getCurrentUserId()` replacement, sign-in/sign-out flows, `401` API boundary, session storage/cookies), `/api/chat` rate limiting, `/chat-test` production gating (`FIND-4-04`), security headers, and target free-tier hosting + pooled PostgreSQL architecture.
- **Requirements & Acceptance Criteria:**
  - Documented auth/session flow, `401 UNAUTHORIZED` contract, rate-limit `429 RATE_LIMITED` contract, and production env matrix in [ARCHITECTURE.md](ARCHITECTURE.md), [API.md](API.md), and [SECURITY.md](SECURITY.md).
  - Zero unresolved `SECURITY.md` §7 design questions.
- **Dependencies:** Approved Phase 8 Plan.
- **Risks & Security:** Avoid breaking existing `'local-user'` dev ergonomics or leaking session/CSRF vulnerabilities; keep `userId` strictly server-derived.
- **Verification Strategy:** Specification review against `SECURITY.md` §7 and `AGENTS.md`.
- **Deliverables:** Updated `docs/ARCHITECTURE.md`, `docs/API.md`, `docs/SECURITY.md`.

### `WP-8B` — Real Authentication, Session Management & Two-User Isolation

- **D-041 Dependency:** **Independent** (can proceed without `D-041`).
- **Objective & Scope:** Replace hardcoded `'local-user'` in [src/lib/current-user.ts](../src/lib/current-user.ts) with real session-backed `getCurrentUserId()` / `requireCurrentUserId()`, add Sign-In / Sign-Out UI & API routes, and reject unauthenticated API requests with `401`.
- **Requirements & Acceptance Criteria:**
  - Unauthenticated requests to `/api/tasks*`, `/api/projects*`, `/api/tags*`, `/api/conversations*`, `/api/confirmations*`, `/api/traces`, `/api/usage*`, `/api/chat` return `401`.
  - Authenticated User A cannot read, mutate, confirm, cancel, or delete User B's tasks, conversations, pending actions, traces, or usage records (`404` / isolation).
  - `SECURITY.md` §7 items 1–2 satisfied and tested.
- **Dependencies:** `WP-8A`.
- **Risks & Security:** Session fixation, cookie flags (`HttpOnly`, `SameSite`, `Secure` in prod), migration path for existing `'local-user'` dev data.
- **Verification Strategy:** Unit tests for session resolution, PostgreSQL `planora_test` 2-user isolation integration tests across all endpoints, UI auth flow tests.
- **Deliverables:** Auth/session module, login/session routes & UI, updated `getCurrentUserId()`, integration & UI auth tests.

### `WP-8C` — API Rate Limiting, Security Headers & Non-Blocking Polish

- **D-041 Dependency:** **Independent** (can proceed without `D-041`).
- **Objective & Scope:** Implement server-side rate limiting on `/api/chat` (and auth endpoints), configure HTTP security headers & allowed-origins/CORS checks in [next.config.ts](../next.config.ts), gate or clean up `/chat-test` (`FIND-4-04`), and optionally resolve non-blocking UX polish (`FIND-7-04` `1024px` Theme Mode layout, `FIND-7-07` pending-create voice draft preservation).
- **Requirements & Acceptance Criteria:**
  - Excessive `/api/chat` requests return sanitized `429` without hitting provider or leaking internals (`SECURITY.md` §7 item 3).
  - Security headers (`X-Content-Type-Options`, `X-Frame-Options` / `CSP` frame-ancestors, `Referrer-Policy`) verified on responses.
  - `/chat-test` gated off in production or updated to remove stale Phase 2 copy (`FIND-4-04`).
- **Dependencies:** `WP-8B`.
- **Risks & Security:** Rate limiter memory/DB bounds under multi-request bursts; ensure `CSP` does not break Tailwind/GSAP/Web Speech APIs.
- **Verification Strategy:** Unit/route tests for rate limiting & headers, `Phase7VoiceUi.test.tsx` regression for `FIND-7-07`, responsive DevTools check for `FIND-7-04`.
- **Deliverables:** Rate-limiter service/middleware, `next.config.ts` headers, `/chat-test` fix, targeted polish + tests.

### `WP-8D` — Production Database Pooling, Deployment Config & Operational Runbook

- **D-041 Dependency:** **Independent** (can proceed without `D-041`).
- **Objective & Scope:** Harden `pg.Pool` configuration ([src/db/client.ts](../src/db/client.ts)) for serverless/pooled free-tier PostgreSQL, verify function timeout & streaming behavior, create deployment/ops documentation (env matrix, secret rotation, Drizzle migration & rollback SOP, health monitoring), and execute a non-AI production smoke check (`GET /api/health`, auth, Classic CRUD).
- **Requirements & Acceptance Criteria:**
  - `pg.Pool` respects configurable pool size / idle timeout / SSL for hosted Postgres.
  - Operational runbook covers `SECURITY.md` §7 items 4–7 (separate prod keys, DB network restriction, pooled runtime, audit log retention).
  - Production build (`npm run build`) and `GET /api/health` verified.
- **Dependencies:** `WP-8C`.
- **Risks & Security:** Connection exhaustion on free-tier Postgres; serverless idle pool leaks.
- **Verification Strategy:** Config unit tests, `next build`, production server smoke test (`GET /api/health` `200`, auth + Classic CRUD).
- **Deliverables:** Hardened `src/db/client.ts`, `docs/DEPLOYMENT.md` (or ops section in `README.md`), `.env.example` updates (names only).

### `WP-8E` — Live Gemini Free-Tier Gate (`D-041`), Voice Hardware & Multilingual E2E

- **D-041 Dependency:** **BLOCKED BY `D-041` & PHYSICAL HARDWARE** (cannot execute until Product Owner authorizes verified Free-Tier model IDs and physical mic/speaker testing is performed).
- **Objective & Scope:** Upon separate PO `D-041` resolution, populate `VERIFIED_FREE_TIER_MODELS` with verified Free-Tier Gemini model IDs, execute `npm run test:live` (within strict ₹25 budget ceiling), verify English/Hindi/Hinglish live tool calling, verify `FIND-7-03` live `44px` `Listen` button pixels on an actual assistant reply, and record physical microphone/speaker manual test results (`FIND-7-06`).
- **Requirements & Acceptance Criteria:**
  - `D-041` resolved with documented Free-Tier quota evidence and zero paid API calls.
  - `npm run test:live` passes; live English/Hindi/Hinglish task creation, `pending_actions` delete confirmation, and `Listen` TTS button verified.
  - `FIND-7-06` hardware checklist signed off.
- **Dependencies:** `WP-8B`–`WP-8D` + **Product Owner `D-041` authorization** + **Physical audio hardware**.
- **Risks & Security:** Accidental paid-tier billing if unverified model IDs are configured; enforce strict Free-Tier-only check and ₹25 ceiling.
- **Verification Strategy:** Authorized `npm run test:live` + live Chrome DevTools + manual physical mic/speaker protocol.
- **Deliverables:** `D-041` closure evidence, `test:live` report, `FIND-7-06` hardware verification record.

### `WP-8F` — Final Pre-Release Verification, Security Audit & Release Acceptance

- **D-041 Dependency:** Offline/Auth/Classic/Ops verification can run after `WP-8D`; **Full AI Release Sign-Off depends on `WP-8E` (`D-041`)**.
- **Objective & Scope:** Execute full pre-release verification (`prettier --check`, `lint`, `typecheck`, `test:coverage`, `test:integration`, `next build`, critical E2E journeys, `SECURITY.md` §7 checklist audit), reconcile `TECHNICAL_DEBT.md` & `PHASES.md`, and prepare the Phase 8 Final Release Acceptance Package for Product Owner sign-off.
- **Requirements & Acceptance Criteria:**
  - Zero regressions across Phases 1–7 (`>= 80%` line coverage, `32/32` agent evals, `22/22` voice evals).
  - All `SECURITY.md` §7 items verified and closed.
  - Clear release verdict (`READY FOR PRODUCTION` vs `READY FOR CLASSIC-ONLY / AI-DISABLED RELEASE` if `D-041` remains open).
- **Dependencies:** `WP-8D` (and `WP-8E` for full AI release).
- **Risks & Security:** Never claim live AI readiness if `D-041` remains open.
- **Verification Strategy:** Independent read-only audit + full command suite + Chrome DevTools production verification.
- **Deliverables:** Phase 8 Final Audit Report & Final Release Acceptance Package.

---

## 3. Recommended Execution Sequence

1. **Immediate Track (No `D-041` blocker):** `WP-8A` → `WP-8B` → `WP-8C` → `WP-8D`
2. **External Gate (`D-041` + Hardware):** `WP-8E` _(runs as soon as Product Owner resolves `D-041` and approves live Free-Tier verification; can run in parallel once `WP-8B`–`WP-8D` are stable)_
3. **Release Gate:** `WP-8F` → Formal Product Owner Release Acceptance.

---

## 4. Approval Requested

Product Owner approval is requested on:

1. The six-package breakdown (`WP-8A` through `WP-8F`) and execution order.
2. Proceeding immediately with **`WP-8A` (Architecture, Auth & Deployment Specification Closure)** while keeping `VERIFIED_FREE_TIER_MODELS = []` (`D-041` OPEN).
