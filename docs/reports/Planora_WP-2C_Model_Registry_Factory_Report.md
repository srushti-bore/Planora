# Planora — WP-2C Model Registry & Factory Report

**Work Package:** `WP-2C` — Model Registry and Factory (Phase 2)  
**Date:** `2026-12-18`  
**Baseline:** `b4630cc` (`main` @ `origin/main`) + accepted `WP-2A` (`PASS WITH OPEN ITEMS`) + accepted `WP-2B` (`PASS WITH OPEN ITEMS`)  
**Verdict:** **`PASS WITH OPEN ITEMS`** — Model registry, complexity-based role selector, bounded 1-hop Free-Tier fallback wrapper, and `D-014` fallback notification metadata implemented and verified via deterministic offline tests (`21` files, `110/110` tests), `lint`, `typecheck`, and Prettier; `D-041` live Google AI Studio Free-Tier model ID verification remains intentionally open (`VERIFIED_FREE_TIER_MODELS = []`).

---

## 1. Original WP-2C Scope & Requirement Traceability

Per [PHASES.md](file:///d:/Planora/docs/PHASES.md#L101), [SRS.md](file:///d:/Planora/docs/SRS.md#L401-L422) §§5.2–5.3, and [ARCHITECTURE.md](file:///d:/Planora/docs/ARCHITECTURE.md#L383):

| ID      | Requirement / Decision                              | WP-2C Implementation Traceability                                                                                                              |
| ------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `D-011` | Multiple Gemini models                              | `createModelRegistry()` binds `FAST`, `ADVANCED`, and `FALLBACK` descriptors cleanly (1, 2, or 3 IDs).                                         |
| `D-012` | Automatic complexity-based selection                | `selectModelRoleForComplexity()` deterministically routes `FAST` vs `ADVANCED` using `DEFAULT_COMPLEXITY_THRESHOLDS`.                          |
| `D-013` | Automatic Gemini fallback                           | `evaluateFallbackEligibility()` & `executeWithModelFallback()` transition `FAST`/`ADVANCED` → `FALLBACK` on eligible transient/quota failures. |
| `D-014` | Notify user when fallback occurs                    | Emits sanitized `ModelFallbackNotification` (`{ previousModel, backupModel, reason }`) to `onFallback` and return metadata.                    |
| `D-015` | Avoid blind retries for mutating ops                | `evaluateFallbackEligibility()` explicitly blocks fallback when `isMutatingOperation === true`.                                                |
| `D-041` | Exact Gemini model IDs pending verification         | `getModelCatalogSummary()` separates `verifiedModels` (`[]`), `candidateModels`, and `disallowedModels`; fails closed by default.              |
| `D-053` | Free-Tier-only, 3 logical roles, zero paid upgrades | Reuses `WP-2B` `assertValidGoogleProviderConfig()` & `createGoogleAiStudioProvider()`; zero paid models permitted.                             |

---

## 2. Files Created & Modified

### Created

- [src/agent/model.ts](file:///d:/Planora/src/agent/model.ts) — Model catalog summary, complexity role selector, fallback eligibility evaluator, `createModelRegistry()` factory, and `executeWithModelFallback()` bounded execution wrapper.
- [tests/agent/model.test.ts](file:///d:/Planora/tests/agent/model.test.ts) — Deterministic offline unit/agent tests (`MockProviderV4`, `MockLanguageModelV4`, mocked `APICallError`/`LoadAPIKeyError`).
- [docs/reports/Planora_WP-2C_Model_Registry_Factory_Report.md](file:///d:/Planora/docs/reports/Planora_WP-2C_Model_Registry_Factory_Report.md) — This completion report.

### Modified

- **None** outside the 3 new `WP-2C` files above (zero changes to `WP-2A`/`WP-2B` files, `src/db/`, `drizzle/`, `src/repositories/`, `src/services/`, `src/app/`, `package.json`, or `.env*`).

---

## 3. Registry & Factory Implementation Details

- **`getModelCatalogSummary()`:** Exposes read-only views of `VERIFIED_FREE_TIER_MODELS` (currently `[]`), `CANDIDATE_FREE_TIER_MODELS`, and `DISALLOWED_PAID_OR_DEPRECATED_MODELS` without mutating or conflating candidates with verified models.
- **`createModelRegistry(options)`:**
  - Validates `AI_PROVIDER === 'google'`, non-empty `GEMINI_API_KEY`, and Free-Tier eligibility for all three roles (`FAST`, `ADVANCED`, `FALLBACK`) via `assertValidGoogleProviderConfig()` / `createGoogleAiStudioProvider()` from [src/agent/provider.ts](file:///d:/Planora/src/agent/provider.ts).
  - Supports injecting `providerOverride` (`Pick<ProviderV4, 'languageModel'>`, such as `MockProviderV4`) for offline testing while still running full Free-Tier config validation.
  - Exposes `getModel(role)` and `hasDistinctFallback()` (supporting shared 1-ID configs cleanly without assuming 3 distinct IDs are required).

---

## 4. Complexity-Selection Rules & Thresholds

`selectModelRoleForComplexity({ promptText, messageCount })` evaluates four deterministic criteria (`DEFAULT_COMPLEXITY_THRESHOLDS`):

| Criterion                              | Threshold                        | Resulting Role | Reason Token             |
| -------------------------------------- | -------------------------------- | -------------- | ------------------------ |
| Prompt length (`trimmedPrompt.length`) | `> 280` chars                    | `ADVANCED`     | `prompt_length`          |
| Multi-turn depth (`messageCount`)      | `> 4` messages                   | `ADVANCED`     | `multi_turn_depth`       |
| Multi-line structure (non-empty lines) | `>= 4` lines                     | `ADVANCED`     | `multi_line_structure`   |
| Analytical / planning intent keywords  | Matches `COMPLEX_INTENT_PATTERN` | `ADVANCED`     | `complex_intent_keyword` |
| Otherwise                              | Within all fast thresholds       | `FAST`         | `default_fast`           |

- `ARCHITECTURE.md` §7 explicitly documents `DEFAULT_COMPLEXITY_THRESHOLDS` (`> 280` trimmed prompt chars, `> 4` messages, `>= 4` non-empty lines, analytical/planning intent pattern) as Phase 2 implementation choices realizing `SRS.md` §5.2 (`D-012`).

`FALLBACK` is never selected as a primary role.

---

## 5. Fallback Behavior & Hop Limits

- **Maximum Hops (`MAX_FALLBACK_HOPS = 1`):** `executeWithModelFallback()` performs **at most 1** fallback transition from the selected primary role (`FAST` or `ADVANCED`) to `FALLBACK`. There is zero recursion and zero multi-hop chaining.
- **Eligibility Guards (`evaluateFallbackEligibility()`):**
  - Blocks fallback if `attemptIndex >= MAX_FALLBACK_HOPS` (`max_hops_reached`).
  - Blocks fallback if stream output has already been emitted (`stream_already_started`).
  - Blocks fallback for mutating operations (`mutating_operation_blocked`, `D-015`).
  - Blocks fallback on non-retryable errors such as missing/invalid API keys or invalid model requests (`non_retryable_error`).
  - Blocks redundant fallback if `FALLBACK` shares the exact same `modelId` as the failed primary (`no_distinct_fallback_model`).
- **Notification Metadata (`D-014`):** Emits `{ previousModel, backupModel, reason }` where `reason` maps strictly to `'rate_limit' | 'provider_unavailable' | 'timeout'`.
- **Exhausted Fallback:** If `FALLBACK` also fails, logs sanitized error metadata and throws a friendly `ModelUnavailableError` (`503`) with zero paid upgrades.

---

## 6. D-041 Status & Model Eligibility Evidence

- `D-041` remains **UNRESOLVED** (`VERIFIED_FREE_TIER_MODELS = []`).
- Fail-closed behavior from `WP-2B` is preserved verbatim: configuring any unverified candidate (e.g., `gemini-3.8-flash`) or paid-only model (`gemini-4-carbon`, `gemini-4-neon`, etc.) without verified Free-Tier evidence throws `ModelUnavailableError` before any network call can happen.
- No live Gemini API calls were executed during `WP-2C`.

---

## 7. Tests & Exact Results

All commands executed after the final `WP-2C` edit:

- **`npm.cmd run lint` (`eslint .`):** **PASS** (`0` errors, `0` warnings; layer boundaries verified on `src/agent/model.ts`).
- **`npm.cmd run typecheck` (`tsc --noEmit`):** **PASS** (`0` errors).
- **`npm.cmd run test` (`vitest run --project unit --project ui --project agent --passWithNoTests`):** **PASS** (`21` test files passed, `110` tests passed in `13.69s`):
  - `tests/agent/model.test.ts`: **7/7 passed** (`182ms`) — catalog separation & fail-closed default, 1-ID & 3-ID `MockProviderV4` registry resolution, all `selectModelRoleForComplexity` boundary conditions (`280`/`281` chars, `4`/`5` messages, `3`/`4` lines, intent keywords), `evaluateFallbackEligibility` guards (`MAX_FALLBACK_HOPS = 1`, `stream_already_started`, `mutating_operation_blocked`, `non_retryable_error`, `no_distinct_fallback_model`), `executeWithModelFallback` 1-hop recovery with `D-014` metadata, 2-call max cap when both fail, 1-call cap on non-retryable auth error, shared-ID config, mid-stream `hasEmittedOutput` block, `isMutatingOperation` block, and zero secret leakage in logs.
  - `tests/agent/provider.test.ts` (`WP-2B` regression): **6/6 passed** (`221ms`).
  - `tests/unit/env-errors.test.ts` (`WP-2B` regression): **8/8 passed** (`96ms`).
  - Remaining `18` `unit` & `ui` regression suites: **89/89 passed**.
- **Live Gemini verification:** Not run (zero live API calls authorized/needed in `WP-2C`).

---

## 8. Security & Zero-Paid-Call Verification

- `.env` and `.env.local` were **never** read, printed, modified, or exposed.
- `executeWithModelFallback()` logs sanitized messages via `sanitizeProviderErrorMessage()`; `tests/agent/model.test.ts` asserts `console.warn` / `console.error` never include `GEMINI_API_KEY` or `?key=` URL secrets.
- Zero paid-model configurations, zero automatic paid upgrades, and zero network/live Gemini API calls occurred.

---

## 9. Known Limitations & Technical Debt

- `D-041` (`VERIFIED_FREE_TIER_MODELS`) remains `[]` until Google AI Studio Free-Tier eligibility is verified for concrete model IDs (`WP-2J` live check / PO verification).
- `src/agent/**` remains excluded in `vitest.config.mts` coverage config until `WP-2J` (`PHASES.md` line 108).
- `WP-2D` through `WP-2J` remain unstarted.

---

## 10. Git Status & Diff Scope

- **Staged / Committed / Pushed:** `0` staged files, `0` commits, `0` pushes.
- **`WP-2C` Files Added:** `src/agent/model.ts`, `tests/agent/model.test.ts`, `docs/reports/Planora_WP-2C_Model_Registry_Factory_Report.md`.
- **Previously Modified Working-Tree Files (`WP-2A` + `WP-2B` preserved):** `.env.example`, `README.md`, `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/PHASES.md`, `docs/SRS.md`, `docs/TECHNICAL_DEBT.md`, `package-lock.json`, `package.json`, `src/lib/env.ts`, `tests/unit/env-errors.test.ts`, `src/agent/provider.ts`, `tests/agent/provider.test.ts`, plus earlier `docs/reports/*`.

---

## 11. Verdict

**`PASS WITH OPEN ITEMS`** — `WP-2C` model registry, complexity selector, bounded 1-hop fallback wrapper, `D-014` notification metadata, complexity-threshold documentation in `ARCHITECTURE.md` §7, and deterministic offline tests (`7/7` in `model.test.ts`, `110/110` total) all passed cleanly; `D-041` live Google AI Studio Free-Tier verification remains open pending authorized validation. Proceeding to `WP-2D` under Master Execution Directive.
