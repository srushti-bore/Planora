# Planora — WP-2B AI SDK & Provider Foundation Report

**Work Package:** `WP-2B` — AI SDK and Provider Foundation (Phase 2)  
**Date:** `2026-12-18`  
**Baseline Commit:** `b4630cc50bb4b14b43018630a436d197abd02945` (`main` @ `origin/main`, with accepted `WP-2A` docs in working tree)  
**Verdict:** **`PASS WITH OPEN ITEMS`** — AI SDK packages (`ai`, `@ai-sdk/google`, `@ai-sdk/react`) installed, startup env validation & `.env.example` updated, Google AI Studio Free-Tier provider bootstrap & error mapping implemented, and deterministic tests + `lint` + `typecheck` passed (`20` files, `103/103` tests); `D-041` live Google AI Studio Free-Tier model ID verification remains explicitly unresolved until live free-tier verification.

---

## 1. Original WP-2B Scope & Traceability

Per [PHASES.md](file:///d:/Planora/docs/PHASES.md#L100) and [Planora_WP-2A_Architecture_Specification_Closure_Report.md](file:///d:/Planora/docs/reports/Planora_WP-2A_Architecture_Specification_Closure_Report.md#L99):

- **Work Package:** `WP-2B` — AI SDK and provider foundation
- **Requirements & Decisions Covered:** `D-004` (Vercel AI SDK), `D-010` (Gemini via Google AI Studio), `D-052` (Google Gemini sole v1 provider; OpenAI/Anthropic deferred), `D-053` (Free-Tier-only policy; 3 logical roles `FAST`/`ADVANCED`/`FALLBACK`; zero paid calls/upgrades), `FR-AGENT-008` (env-driven model configuration), `AGENTS.md` (stable packages only, check installed SDK docs/types before coding, record exact versions in `README.md`).
- **Explicit Exclusions Preserved:** No `WP-2C` complexity routing/fallback execution (`src/agent/model.ts`), no `WP-2D` `usage_records` schema/migrations, no `WP-2E` ₹25 budget math or `/api/usage*`, no `WP-2F`/`2G` `POST /api/chat` or `prompts.ts`, and no `WP-2H` `/chat-test` UI.

---

## 2. Files Created & Modified

### Created

- [src/agent/provider.ts](file:///d:/Planora/src/agent/provider.ts) — Google AI Studio provider bootstrap (`@ai-sdk/google`), three-role config resolution (`FAST`, `ADVANCED`, `FALLBACK`), Free-Tier eligibility guard (`DISALLOWED_PAID_OR_DEPRECATED_MODELS`, `VERIFIED_FREE_TIER_MODELS`), and sanitized provider/quota error mapping.
- [tests/agent/provider.test.ts](file:///d:/Planora/tests/agent/provider.test.ts) — Deterministic offline unit & mocked-SDK tests (`MockLanguageModelV4` + mocked `fetch`) for provider bootstrap, role resolution, Free-Tier/paid-model guards, quota-exhaustion mapping, and secret redaction.
- [docs/reports/Planora_WP-2B_AI_SDK_Provider_Foundation_Report.md](file:///d:/Planora/docs/reports/Planora_WP-2B_AI_SDK_Provider_Foundation_Report.md) — This completion report.

### Modified

- [package.json](file:///d:/Planora/package.json) & [package-lock.json](file:///d:/Planora/package-lock.json) — Added stable `ai`, `@ai-sdk/google`, `@ai-sdk/react`.
- [src/lib/env.ts](file:///d:/Planora/src/lib/env.ts) — Added trimmed `AI_MODEL`, `AI_MODEL_FAST`, `AI_MODEL_ADVANCED`, `AI_MODEL_FALLBACK`, and `GEMINI_API_KEY` defaults while keeping `AI_PROVIDER: z.enum(['google'])`.
- [.env.example](file:///d:/Planora/.env.example) — Documented `AI_MODEL_FAST`, `AI_MODEL_ADVANCED`, and `AI_MODEL_FALLBACK` variable names (zero secrets).
- [README.md](file:///d:/Planora/README.md) — Recorded installed stable versions for `ai`, `@ai-sdk/google`, and `@ai-sdk/react`.
- [tests/unit/env-errors.test.ts](file:///d:/Planora/tests/unit/env-errors.test.ts) — Added unit tests for role-based Gemini env trimming and rejection of unsupported providers (`openai`, `anthropic`).

---

## 3. Dependencies Added & Justification

| Package          | Installed Version | Justification                                                                                  |
| ---------------- | ----------------- | ---------------------------------------------------------------------------------------------- |
| `ai`             | `^7.1.14`         | Core Vercel AI SDK required by `D-004`, `SRS.md` §2.4, and `PHASES.md` (`WP-2B`)               |
| `@ai-sdk/google` | `^4.0.145`        | Official Google AI Studio / Gemini provider required by `D-010` and `D-052`                    |
| `@ai-sdk/react`  | `^4.0.210`        | Official AI SDK React hooks (`useChat`) required by `PHASES.md` Phase 2 / `ARCHITECTURE.md` §8 |

Installed stable releases only (no beta/canary). Checked installed declarations in `node_modules/@ai-sdk/google/dist/index.d.ts`, `node_modules/ai/dist/index.d.ts`, `node_modules/ai/dist/test/index.d.ts`, and `node_modules/@ai-sdk/react/dist/index.d.ts` before writing code (`AGENTS.md`).

---

## 4. Implementation Details

- **Environment Validation ([src/lib/env.ts](file:///d:/Planora/src/lib/env.ts)):**
  - Enforces `AI_PROVIDER: z.enum(['google']).default('google')` so non-Google providers fail startup validation (`D-052`).
  - Trims and defaults `AI_MODEL`, `AI_MODEL_FAST`, `AI_MODEL_ADVANCED`, `AI_MODEL_FALLBACK`, and `GEMINI_API_KEY` to `''` so Classic Mode (`/`, `/api/tasks*`) starts cleanly with zero AI keys configured (`D-020`).
- **Role Resolution & Free-Tier Guard ([src/agent/provider.ts](file:///d:/Planora/src/agent/provider.ts)):**
  - `resolveModelRoleConfig(env)` resolves `FAST = AI_MODEL_FAST || AI_MODEL`, `ADVANCED = AI_MODEL_ADVANCED || FAST`, and `FALLBACK = AI_MODEL_FALLBACK || FAST`. Sharing one verified Free-Tier model ID across all three roles works without requiring three distinct IDs.
  - `validateFreeTierModelId(modelId, options)` enforces a two-layer safety check:
    1. Always blocks known paid-only or discontinued/non-chat Gemini models (`DISALLOWED_PAID_OR_DEPRECATED_MODELS`, including `gemini-4-carbon`, `gemini-4-neon`, `gemini-4-argon`, `gemini-3.1-pro-preview`, `gemini-3-pro-preview`, `gemini-2.5-pro`, `gemini-2.0-flash`, image/deep-research models).
    2. Requires presence in `VERIFIED_FREE_TIER_MODELS` (currently `[]` until `D-041` live Google AI Studio validation is performed), preventing accidental calls to unverified or paid models.
- **Provider Initialization & Error Mapping ([src/agent/provider.ts](file:///d:/Planora/src/agent/provider.ts)):**
  - `createGoogleAiStudioProvider()` validates `AI_PROVIDER === 'google'`, non-empty `GEMINI_API_KEY`, and Free-Tier eligibility across all three roles before instantiating `createGoogleGenerativeAI({ apiKey, baseURL?, fetch? })`.
  - `mapProviderError(err)` maps `APICallError` (`429` / `RESOURCE_EXHAUSTED` / `quota` / `rate limit`), `LoadAPIKeyError`, `NoSuchModelError`, `RetryError`, and timeouts into sanitized `ModelUnavailableError` (`503`) responses with zero paid upgrades.
  - `sanitizeProviderErrorMessage(message)` strips `?key=...`, `Bearer ...`, and `AIza...` tokens from any upstream strings prior to logging.

---

## 5. Tests & Exact Verification Results

All checks ran **after the final edit** with zero network or Gemini API calls:

- **`npm.cmd run lint` (`eslint .`):** **PASS** (`0` errors, `0` warnings; ESLint layer boundaries verified on `src/agent/provider.ts`).
- **`npm.cmd run typecheck` (`tsc --noEmit`):** **PASS** (`0` errors).
- **`npm.cmd run test` (`vitest run --project unit --project ui --project agent --passWithNoTests`):** **PASS** (`20` test files passed, `103` tests passed in `13.36s`):
  - `tests/agent/provider.test.ts`: **6/6 passed** (`214ms`) — verifies empty `VERIFIED_FREE_TIER_MODELS` default, paid/deprecated & unverified rejection, 1-ID and 3-ID `FAST`/`ADVANCED`/`FALLBACK` resolution, missing-key/secret-free error logging, `@ai-sdk/google` init with mocked `fetch`, `MockLanguageModelV4` offline generation, quota-exhaustion (`429` -> `503 ModelUnavailableError`), auth/timeout/retry mapping, and key redaction.
  - `tests/unit/env-errors.test.ts`: **8/8 passed** (`95ms`) — verifies defaults, role-var trimming, and rejection of `openai`/`anthropic`.
  - All existing `unit` and `ui` regression suites passed (`18` additional files, `89` tests).

---

## 6. Security & Secret-Handling Verification

- `.env` and `.env.local` were **never** read, printed, modified, or exposed.
- `GEMINI_API_KEY` is never logged in `assertValidGoogleProviderConfig()` warnings (`provider.test.ts` explicitly verifies no secret token appears in `console.warn` calls).
- `sanitizeProviderErrorMessage()` redacts inline `?key=`, `Bearer`, and `AIza...` patterns, and `mapErrorToHttp()` strips `MODEL_UNAVAILABLE` details to a generic client message.
- Zero live paid or free Gemini API calls were made.

---

## 7. Free-Tier Eligibility Evidence & Unresolved Model Decisions

- **Installed Catalog Observation:** `@ai-sdk/google@4.0.145` declares language model IDs across paid-only, discontinued, and candidate Free-Tier tiers (`node_modules/@ai-sdk/google/dist/index.d.ts`).
- **Unresolved Decision (`D-041`):** Per `WP-2A` rules, presence in `@ai-sdk/google` type definitions does **not** verify Google AI Studio Free-Tier quota eligibility for this project. `VERIFIED_FREE_TIER_MODELS` intentionally remains `[]` (blocking live calls by default) until the exact model IDs for `FAST`, `ADVANCED`, and `FALLBACK` (1 to 3 IDs from `CANDIDATE_FREE_TIER_MODELS` or updated Google AI Studio listings) are verified against Google AI Studio (`aistudio.google.com/rate-limit`) and an authorized free-tier smoke test.

---

## 8. Known Limitations & Technical Debt

- `VERIFIED_FREE_TIER_MODELS` in `src/agent/provider.ts` is empty until `D-041` is resolved (tests inject `verifiedModels` explicitly to exercise happy-path resolution).
- `src/agent/**` remains excluded in `vitest.config.mts` coverage config until `WP-2J` (`PHASES.md` line 108); direct unit tests in `tests/agent/provider.test.ts` pass independently.
- `WP-2C` (`src/agent/model.ts` complexity routing & bounded fallback) through `WP-2J` remain unstarted.

---

## 9. Git Status & Diff Scope

- **Staged / Committed / Pushed:** `0` staged files, `0` commits, `0` pushes.
- **Uncommitted Working Tree (`WP-2A` + `WP-2B`):**
  - `WP-2A` docs: `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/PHASES.md`, `docs/SRS.md`, `docs/TECHNICAL_DEBT.md`, `docs/reports/Planora_WP-2A_Architecture_Specification_Closure_Report.md`
  - `WP-2B` files: `package.json`, `package-lock.json`, `README.md`, `.env.example`, `src/lib/env.ts`, `src/agent/provider.ts`, `tests/unit/env-errors.test.ts`, `tests/agent/provider.test.ts`, `docs/reports/Planora_WP-2B_AI_SDK_Provider_Foundation_Report.md`
- Zero out-of-scope changes to `src/db/`, `drizzle/`, `src/repositories/`, `src/services/`, `src/app/api/`, or `src/components/`.

---

## 10. Verdict

**`PASS WITH OPEN ITEMS`** — `WP-2B` deliverables and deterministic verification checks passed cleanly; `D-041` (live Google AI Studio Free-Tier model ID verification) remains intentionally open pending authorized free-tier verification (`WP-2C`/`WP-2J`). Awaiting Product Owner review before starting `WP-2C`.
