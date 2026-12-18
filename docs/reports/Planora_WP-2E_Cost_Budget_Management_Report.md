# Planora — WP-2E Cost & Budget Management Report

**Work Package:** `WP-2E` — Cost and Budget Management (Phase 2)  
**Date:** `2026-12-18`  
**Verdict:** **`PASS`** — Centralized INR pricing config (`D-044`), `APP_TIMEZONE` DST-safe monthly reset (`D-021`), concurrency-safe ₹20 warn / ₹25 block enforcement (`pg_advisory_xact_lock` + `IN_PROGRESS` reservation), `ESTIMATED_FALLBACK` for interrupted/failed streams, and `/api/usage*` endpoints implemented and verified (`22` offline + `11` integration test files passing).

---

## 1. WP-2E Scope & Traceability

- **Scope:** `D-016`–`D-025`, `D-044`, `D-054`, `D-056`, `NFR-COST-001`, `NFR-REL-002`, `SRS.md` §§5.4–5.6 & §10.6, `API.md`.
- **Exclusions Preserved:** No `WP-2F`/`WP-2G` `/api/chat` or `prompts.ts`, no `WP-2H` `/chat-test` UI; Classic Mode (`/api/tasks*`) verified unaffected when AI budget is blocked (`D-020`).

## 2. Files Created & Modified

- **Modified:**
  - [src/lib/env.ts](file:///d:/Planora/src/lib/env.ts) — Added `AI_MONTHLY_BUDGET_INR` (`25`), `AI_BUDGET_WARN_PCT` (`80`), and `AI_USD_TO_INR_RATE` (`85`).
  - [.env.example](file:///d:/Planora/.env.example) — Documented `AI_MONTHLY_BUDGET_INR`, `AI_BUDGET_WARN_PCT`, `AI_USD_TO_INR_RATE` (zero secrets).
  - [src/lib/errors.ts](file:///d:/Planora/src/lib/errors.ts) — Added `BUDGET_EXCEEDED` error code and `BudgetExceededError` (`429`).
  - [src/lib/dates.ts](file:///d:/Planora/src/lib/dates.ts) — Added DST-safe `getZonedMonthBounds()`.
- **Created:**
  - [src/validation/usage.schema.ts](file:///d:/Planora/src/validation/usage.schema.ts)
  - [src/services/usage.service.ts](file:///d:/Planora/src/services/usage.service.ts)
  - [src/app/api/usage/route.ts](file:///d:/Planora/src/app/api/usage/route.ts) (`GET`, confirmed `DELETE`)
  - [src/app/api/usage/[id]/route.ts](file:///d:/Planora/src/app/api/usage/[id]/route.ts) (`DELETE`)
  - [tests/unit/usage.service.test.ts](file:///d:/Planora/tests/unit/usage.service.test.ts)
  - [tests/integration/usage-api.test.ts](file:///d:/Planora/tests/integration/usage-api.test.ts)
  - [docs/reports/Planora_WP-2E_Cost_Budget_Management_Report.md](file:///d:/Planora/docs/reports/Planora_WP-2E_Cost_Budget_Management_Report.md)

## 3. Verification & Exact Results

- `npm.cmd run lint` & `npm.cmd run typecheck`: **PASS** (`0` errors).
- `npm.cmd run test` (`unit` + `ui` + `agent`): **PASS** (`22` files, `115/115` tests, `14.94s`), including `tests/unit/usage.service.test.ts` (`5/5` covering `79.9%` OK, `80%` WARNING, `100%` & `>100%` BLOCKED, `Asia/Kolkata` rollover, `America/New_York` DST bounds, non-zero Free-Tier INR math, `ESTIMATED_FALLBACK` on aborted streams, and `{ confirm: true }` validation).
- `npm.cmd run test:integration -- --no-file-parallelism`: **PASS** (`11` files, `42/42` tests, `22.36s`), including `tests/integration/usage-api.test.ts` (`2/2` covering 8-way concurrent `reserveBudgetForChat` race at ₹24.50 without overspending ₹25, Classic `/api/tasks` operational while blocked, `GET /api/usage`, `DELETE /api/usage/:id`, and confirmed `DELETE /api/usage`).
