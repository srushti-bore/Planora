# Planora — WP-2A Architecture & Specification Closure Report

**Work Package:** `WP-2A` — Architecture and Specification Closure (Phase 2)  
**Date:** `2026-12-18`  
**Baseline Commit:** `b4630cc50bb4b14b43018630a436d197abd02945` (`main` @ `origin/main`)  
**Verdict:** **`PASS WITH OPEN ITEMS`** — Documentation and architecture closure completed with zero code/package/DB/Git-history changes; exact Gemini Free-Tier model IDs (`D-041`) and exact per-model INR reference rates (`D-044`) remain explicitly unresolved pending `WP-2B`/`WP-2J` live Google AI Studio validation (no live Gemini API calls permitted in `WP-2A`).

---

## 1. Executive Summary & Verdict

`WP-2A` resolved the Phase 2 architecture and specification gaps (`TD-SPEC-001`, `TD-SPEC-002`, `TD-DOC-001`, `TD-DOC-003`) across the repository's authoritative documentation while preserving all ten original Phase 2 work packages (`WP-2A` through `WP-2J`), all binding Product Owner decisions (`D-052`–`D-056`), and all Phase 2 exclusions (no task tools, no conversation DB persistence, no Phase 6 `pending_actions`, no Voice code, no paid AI calls).

**Verdict:** **`PASS WITH OPEN ITEMS`** — Documentation completed, Prettier-verified, and link-checked; `D-041` (exact Free-Tier-verified Gemini model IDs) and `D-044` (exact per-model INR reference rates) remain explicitly open for technical validation in `WP-2B`/`WP-2J` without inventing model IDs or billing rates.

---

## 2. Files Changed

All changes are strictly documentation/configuration-template updates:

1. [docs/ARCHITECTURE.md](file:///d:/Planora/docs/ARCHITECTURE.md) — Updated §4 folder structure (`chat-test`, `/api/usage*`, `run-chat.ts`, `usage.service.ts`, `usage.repository.ts`, `usage.schema.ts`, `docs/reports/`), added `usage_records` schema (§5), added §6.5 Phase 2 streaming/budget/fallback flow, updated §7 agent design (`FAST`/`ADVANCED`/`FALLBACK` Free-Tier roles, `prompts.ts`, `run-chat.ts`), §8 streaming data-parts contract, §9 `BUDGET_EXCEEDED` `429` error code, and §10 configuration variables.
2. [docs/API.md](file:///d:/Planora/docs/API.md) — Updated scope header (`WP-1B-08` + Phase 2 planned contracts), added `BUDGET_EXCEEDED` (`429`) to Error Envelope, and documented planned Phase 2 contracts for `POST /api/chat`, `GET /api/usage`, `DELETE /api/usage/:id`, and confirmed `DELETE /api/usage`.
3. [docs/SRS.md](file:///d:/Planora/docs/SRS.md) — Reconciled §§5.1–5.6 (Google Gemini Free-Tier-only policy, 3 model roles, zero paid calls/upgrades, non-zero INR estimation on Free Tier, `APP_TIMEZONE` monthly reset, delete-all confirmation), §8.1 & §8.5 (`usage_records`), §9.1 (`TD-DOC-001` Option A structure), §9.3, §10.6 (`/api/usage*`), and §15 (`D-041`, `D-044`, and PO-approved `D-052`–`D-056`).
4. [docs/PHASES.md](file:///d:/Planora/docs/PHASES.md) — Fixed `SRS D-4` → `SRS D-041` (`TD-DOC-003`), aligned Phase 2 checklist with `/chat-test`, Free-Tier roles, and `₹25` budget, and documented the complete ten-package sequence (`WP-2A`–`WP-2J`) with requirement traceability (all left `[ ]` pending PO acceptance).
5. [docs/TECHNICAL_DEBT.md](file:///d:/Planora/docs/TECHNICAL_DEBT.md) — Closed `TD-DOC-001`, partially resolved `TD-DOC-003`, and updated `TD-SPEC-001` & `TD-SPEC-002` from design-pending (`High`) to design-closed / implementation-pending (`Medium`).
6. [.env.example](file:///d:/Planora/.env.example) — Documented variable names only (`AI_MODEL_FAST`, `AI_MODEL_ADVANCED`, `AI_MODEL_FALLBACK`, `AI_MONTHLY_BUDGET_INR`, `AI_BUDGET_WARN_PCT`, `AI_USD_TO_INR_RATE`) with zero secrets and without reading `.env`/`.env.local`.
7. [docs/reports/Planora_WP-2A_Architecture_Specification_Closure_Report.md](file:///d:/Planora/docs/reports/Planora_WP-2A_Architecture_Specification_Closure_Report.md) — This completion report.

---

## 3. Before / After Documentation Summary

| Document            | Before `WP-2A`                                                                                                                                                                                              | After `WP-2A`                                                                                                                                                                                        |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ARCHITECTURE.md`   | Single `AI_MODEL`, no `usage_records` schema, no Phase 2 `run-chat.ts` flow, no `BUDGET_EXCEEDED` error code, `page.tsx` described as split view                                                            | 3 Free-Tier Gemini roles, `usage_records` schema & indexes, §6.5 race-safe `pg_advisory_xact_lock` + `IN_PROGRESS` flow, `BUDGET_EXCEEDED` (`429`), `/chat-test` + `/api/usage*` paths, §10 env vars |
| `API.md`            | Header stopped at `WP-1B-07`; no `/api/chat` or `/api/usage*` contracts                                                                                                                                     | Header aligned (`WP-1B-08` + planned Phase 2); full contracts for `POST /api/chat`, `GET /api/usage`, `DELETE /api/usage/:id`, confirmed `DELETE /api/usage`, and `BUDGET_EXCEEDED` `429`            |
| `SRS.md`            | §9.1 had pre-Phase-0 paths (`db/index.ts`, `agent-runner.ts`, etc.); §5 lacked explicit Free-Tier-only/zero-paid guard and 3 roles; §8.1/§10 lacked `usage_records` & `/api/usage*`; §15 stopped at `D-051` | Option A paths reconciled (`TD-DOC-001`); §§5.1–5.6 updated for Free-Tier-only + non-zero INR estimation; `usage_records` & `/api/usage*` added; `D-052`–`D-056` recorded as PO-approved             |
| `PHASES.md`         | Referenced `SRS D-4`; lacked `WP-2A`–`WP-2J` table and `/chat-test` / `₹25` budget checklist items                                                                                                          | Fixed `SRS D-041`; preserved all 10 `WP-2A`–`WP-2J` packages in order with requirement traceability and unchecked PO gates                                                                           |
| `TECHNICAL_DEBT.md` | `TD-DOC-001`, `TD-DOC-003`, `TD-SPEC-001`, `TD-SPEC-002` open as Phase 2 design blockers                                                                                                                    | `TD-DOC-001` closed; `TD-DOC-003` partially resolved; `TD-SPEC-001`/`002` marked design-closed, implementation pending `WP-2B`–`2G`                                                                  |
| `.env.example`      | Listed only `AI_MODEL` and budget comment                                                                                                                                                                   | Lists role-based model and budget/rate variable names (no secrets)                                                                                                                                   |

---

## 4. Resolution Status for Tracked Issues & Decisions

| ID              | Status                                             | Summary                                                                                                                                                                                                                                                  |
| --------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TD-SPEC-001`   | **Design Closed (Impl Pending `WP-2B`/`2C`/`2G`)** | Defined 3 Free-Tier-only Gemini roles (`FAST`, `ADVANCED`, `FALLBACK`), deterministic complexity routing, bounded fallback (`data-model-fallback` notification), and zero paid upgrades.                                                                 |
| `TD-SPEC-002`   | **Design Closed (Impl Pending `WP-2D`/`2E`/`2G`)** | Defined `usage_records` schema, `pg_advisory_xact_lock` + `IN_PROGRESS` concurrency reservation, INR estimation + `ESTIMATED_FALLBACK`, `429 BUDGET_EXCEEDED`, `GET /api/usage`, `DELETE /api/usage/:id`, and `{ "confirm": true }` `DELETE /api/usage`. |
| `D-041`         | **Unresolved (Criteria & Candidates Documented)**  | Selection & Free-Tier verification criteria locked; exact active Gemini model IDs remain `Pending` live Google AI Studio validation (`WP-2B`/`WP-2J`).                                                                                                   |
| `D-044`         | **Methodology Closed / Rates Pending `D-041`**     | INR estimation formula, non-zero Free-Tier calculation, `ESTIMATED_FALLBACK`, and billing disclaimer locked; exact per-model USD/INR rates depend on finalized `D-041` IDs.                                                                              |
| `TD-DOC-001`    | **Closed**                                         | `SRS.md` §9.1 reconciled to Option A naming (`ARCHITECTURE.md` §4).                                                                                                                                                                                      |
| `TD-DOC-003`    | **Partially Resolved**                             | `PHASES.md` `SRS D-4` → `SRS D-041` fixed; minor duplicate phrase in `AGENTS.md` line 18 documented for routine maintenance (left untouched in `WP-2A`).                                                                                                 |
| `D-052`–`D-056` | **Confirmed (PO Approved)**                        | Recorded in `SRS.md` §15 covering Gemini-only v1, 3 Free-Tier roles / zero paid calls, ₹25 budget with non-zero Free-Tier INR estimates, `/chat-test` UI boundary, and `{ "confirm": true }` delete-all UX.                                              |

---

## 5. Final Gemini Model Strategy & Unresolved Eligibility Evidence

- **Provider Boundary (`D-052`):** Google Gemini via Google AI Studio **only** (`AI_PROVIDER=google`). OpenAI and Anthropic remain future integrations.
- **Three Logical Roles (`D-053`):**
  1. **`FAST` (`AI_MODEL_FAST`):** Default for short/simple single-turn queries.
  2. **`ADVANCED` (`AI_MODEL_ADVANCED`):** Selected automatically for higher-complexity queries (e.g., prompt length/turn-depth thresholds) while **still restricted to Free-Tier-eligible models**.
  3. **`FALLBACK` (`AI_MODEL_FALLBACK`):** Distinct Free-Tier backup model used only after primary transient/rate-limit/timeout failure (at most one bounded fallback hop before emitting `data-model-fallback` `{ previousModel, backupModel, reason }`).
- **Zero Paid Calls / No Paid Upgrades:** Paid-only frontier models are strictly excluded. If Free-Tier RPM/TPM/RPD quotas are exhausted across primary and fallback models, the system returns a friendly `503 MODEL_UNAVAILABLE` (or clean stream error) without switching to paid models.
- **Candidate Research & Unresolved Evidence (`D-041`):**
  - Public `ai.google.dev` documentation references Flash, Flash-Lite, and Free-Tier preview/standard lineages (e.g., `gemini-4-hydrogen`, `gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3.1-flash-lite`, `gemini-3-flash-preview`, alongside earlier-generation `gemini-2.5-*` models noted as deprecated/earlier-generation in docs), while `ai.google.dev/gemini-api/docs/rate-limits` states that exact per-model Free-Tier RPM/TPM/RPD availability is managed per Google AI Studio project and shifts dynamically.
  - Because live Gemini API calls and `.env` inspection are prohibited in `WP-2A`, **exact active model IDs and per-project Free-Tier eligibility remain UNRESOLVED** and MUST be verified against Google AI Studio (`aistudio.google.com/rate-limit` + `@ai-sdk/google` compatibility) during `WP-2B`/`WP-2J`.

---

## 6. Usage Schema & API Contract Summary

- **`usage_records` (`ARCHITECTURE.md` §5, `WP-2D`):** UUID PK, `user_id`, `request_id`, `model_id`, `model_role` (`FAST | ADVANCED | FALLBACK`), `status` (`IN_PROGRESS | COMPLETED | ABORTED | FAILED`), `input_tokens`, `output_tokens`, `total_tokens`, `usage_source` (`PROVIDER_REPORTED | ESTIMATED_FALLBACK`), `estimated_cost_inr` (`numeric(12,6)`), `fallback_used`, `created_at`, `updated_at`; indexed on `(user_id, created_at desc)` and `(user_id, status, created_at)`.
- **API Contracts (`docs/API.md`):**
  - `POST /api/chat`: `chatRequestSchema` (`messages` capped by `MAX_HISTORY_MESSAGES`); streams Vercel AI SDK UI Message Stream (`text/event-stream`) with optional `data-model-fallback` and `data-budget-warning` parts; returns `400 VALIDATION_ERROR`, `429 BUDGET_EXCEEDED`, or `503 MODEL_UNAVAILABLE` on pre-stream failures.
  - `GET /api/usage`: returns `APP_TIMEZONE` monthly summary (`OK` / `WARNING` / `BLOCKED`, `budgetInr: 25`, `warningThresholdInr: 20`, `spentInr`, `remainingInr`, `resetsAt`, `disclaimer`) and finalized `records[]`.
  - `DELETE /api/usage/:id`: deletes one finalized user-owned record (`204`, `400`, `404`).
  - `DELETE /api/usage`: deletes all finalized user-owned records; requires `{ "confirm": true }` in JSON body (`400 VALIDATION_ERROR` if absent) + `ConfirmDialog` in `/chat-test` UI (separate from Phase 6 `pending_actions`).

---

## 7. ₹25 Budget & INR Estimation Policy

- **Thresholds & Reset:** ₹25/month ceiling (`100%` hard block), ₹20 warning (`80%`), automatic reset at `00:00:00` on the 1st of each month in `APP_TIMEZONE` (`D-021`). Classic Mode (`/`, `/api/tasks*`) remains 100% operational when AI is blocked (`D-020`).
- **Concurrency-Safe Enforcement:** `UsageService` acquires a short per-user-per-month `pg_advisory_xact_lock` before streaming, sums finalized `estimated_cost_inr` plus active non-stale `IN_PROGRESS` reservations, inserts an `IN_PROGRESS` reservation row, and releases the DB lock **before** opening the Gemini HTTP stream.
- **Non-Zero Estimates on Free Tier:** Estimated INR cost is computed from token counts × configurable model INR rate (`AI_USD_TO_INR_RATE` + per-model rate table) even when Free-Tier billing is `$0`, ensuring deterministic local budget enforcement (`D-054`).
- **Unavailable Token Metadata Fallback:** When a stream aborts or errors without `usageMetadata`, `usage_source` is recorded as `ESTIMATED_FALLBACK` using conservative character-based token estimation (`Math.ceil(chars / 4)`) so failed/aborted loops cannot bypass the ₹25 ceiling.
- **Billing Disclaimer:** Explicitly documented across `SRS.md`, `API.md`, and `ARCHITECTURE.md` as an application-level estimate, not an official Google billing statement.

---

## 8. Requirement Traceability Matrix (`WP-2A`–`WP-2J`)

| WP      | Work Package                            | Authoritative Requirements & Decisions                                                                          |
| ------- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `WP-2A` | Architecture and specification closure  | `TD-SPEC-001`, `TD-SPEC-002`, `TD-DOC-001`, `TD-DOC-003`, `D-041`, `D-044`, `D-052`–`D-056`, `SRS` §§8.5 & 10.5 |
| `WP-2B` | AI SDK and provider foundation          | `D-004`, `D-010`, `D-052`, `FR-AGENT-008`, `AGENTS.md`                                                          |
| `WP-2C` | Model registry and factory              | `D-011`–`D-015`, `D-041`, `D-053`, `SRS` §§5.2–5.3                                                              |
| `WP-2D` | AI usage database foundation            | `D-022`–`D-023`, `SRS` §§5.4–5.5 & §8.5                                                                         |
| `WP-2E` | Cost and budget management              | `D-016`–`D-025`, `D-044`, `D-054`, `D-056`, `NFR-COST-001`, `NFR-REL-002`, `SRS` §10.5–10.6                     |
| `WP-2F` | Streaming API contract                  | `FR-AGENT-001`, `FR-AGENT-011`, `FR-AGENT-012`, `D-014`, `D-018`–`D-019`, `ARCHITECTURE.md` §§8–9               |
| `WP-2G` | Chat backend integration                | `FR-AGENT-001`, `006`, `009`, `011`, `012`, `FR-SAFE-004`/`005`, `NFR-PERF-002`, `NFR-OBS-001`                  |
| `WP-2H` | Temporary chat interface (`/chat-test`) | `PHASES.md` Phase 2, `D-014`, `D-018`–`D-020`, `D-024`–`D-025`, `D-055`–`D-056`, `SECURITY.md` `T9`             |
| `WP-2I` | Reliability and security testing        | `NFR-REL-001`, `NFR-TEST-001`, `SECURITY.md` `T5`–`T7`                                                          |
| `WP-2J` | Final integration and acceptance audit  | `NFR-MAINT-001`, `NFR-MAINT-002` (`>= 80%`), `PHASES.md` Done-when, `PROCESS.md` §4                             |

---

## 9. Documentation Verification Results

- **Prettier Check (`npx.cmd prettier --check`):** **PASS** on `docs/ARCHITECTURE.md`, `docs/API.md`, `docs/SRS.md`, `docs/PHASES.md`, and `docs/TECHNICAL_DEBT.md`.
- **Relative Markdown Link Check:** **PASS** — PowerShell verification across all 5 modified `docs/*.md` files returned zero broken local links.
- **Ten-WP Sequence Check:** **PASS** — `Select-String` on `docs/PHASES.md` confirmed all ten work packages (`WP-2A` through `WP-2J`) are preserved in exact sequence with requirement traceability.
- **Diff Boundary Check (`git status -sb`, `git diff --stat`):** **PASS** — Zero changes to `src/`, `tests/`, `drizzle/`, `package.json`, `package-lock.json`, `vitest.config.mts`, `.env`, or `.env.local`.

---

## 10. Explicit Confirmation of Prohibited Actions Not Performed

Confirmed NOT performed during `WP-2A`:

- No packages installed or updated (`package.json` & `package-lock.json` untouched).
- No application source code, Drizzle schemas, migrations, tests, or Vitest config modified.
- No database migrations or DB writes executed.
- No `.env`, `.env.local`, or secret-bearing files read, printed, exposed, or modified.
- No API keys accessed or exposed.
- No live paid or free Gemini API calls made.
- No Git staging (`git add`), commits (`git commit`), pushes (`git push`), or history edits performed.
- `WP-2B` was not started.

---

## 11. Remaining Risks, Assumptions & Open Decisions

1. **`D-041` (Unresolved — Blocks `WP-2C` finalization / `WP-2J` live test):** Exact Free-Tier Gemini model IDs for `FAST`, `ADVANCED`, and `FALLBACK` must be verified against the active Google AI Studio Rate Limits Dashboard (`aistudio.google.com/rate-limit`) and `@ai-sdk/google` before finalizing `README.md` / `.env.local`.
2. **`D-044` (Open):** Exact per-model reference token rates and `AI_USD_TO_INR_RATE` default must be finalized once `D-041` IDs are verified in `WP-2B`/`WP-2E`.
3. **Stale `IN_PROGRESS` Reservation TTL:** `WP-2E` must define and unit-test a conservative stale-reservation timeout (e.g., 5 minutes) so an unexpected process crash cannot permanently lock a user's ₹25 monthly budget.
4. **Retained Low-Priority Debt:** `TD-DOC-002` (missing archive/image assets), `TD-DOC-003` (`AGENTS.md` line 18 typo), `TD-TEST-003`, `TD-UI-003`, `TD-GIT-001`.

---

## 12. Git Status & Diff Summary

- **Branch:** `main...origin/main` (HEAD `b4630cc`).
- **Modified Tracked Files:** `.env.example`, `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/PHASES.md`, `docs/SRS.md`, `docs/TECHNICAL_DEBT.md`.
- **Untracked New File:** `docs/reports/Planora_WP-2A_Architecture_Specification_Closure_Report.md`.
- **Staging / Commits:** `0` staged files, `0` commits, `0` pushes.
