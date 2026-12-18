# Planora — WP-2I Reliability & Security Testing Report

**Work Package:** WP-2I — Reliability & Security Testing  
**Status:** IMPLEMENTATION COMPLETE — VERIFIED FOR ACCEPTANCE GATE  
**Date:** 2026-12-18

---

## 1. Original WP-2I Scope & Traceability

Per the approved Phase 2 directive (`docs/PHASES.md` §4, `docs/SECURITY.md`, `docs/SRS.md` §§5.2–5.5 & 6, `docs/PROCESS.md` §§3–4):

| Category                               | Scope / Gate                                                                                                                                                                                                                                                                        | Verification Artifact                                                             |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Offline Fault Injection & Security     | Missing/invalid credentials, timeouts, 429 rate limits, Free-Tier quota exhaustion, 1-hop fallback exhaustion, mid-stream error isolation, client cancel/abort, usage DB finalize failure resilience, invalid payloads, prompt-injection framing, secret redaction, XSS text safety | `tests/agent/reliability-security.test.ts`, `tests/ui/ChatTestWorkspace.test.tsx` |
| Mid-stream Sanitization Hardening      | Ensure `stream-part` error chunks emitted by `replayedTextStream` are redacted, logged server-side (`ai_stream_error`), and sanitized before entering `toUIMessageStream`                                                                                                           | `src/agent/run-chat.ts`                                                           |
| Concurrent Budget & Abort DB Integrity | 10-way concurrent `runChat` calls against `planora_test` (`<= ₹25` ceiling enforced via advisory lock); `ABORTED` status persisted cleanly; Classic Mode `/` remains operational when blocked                                                                                       | `tests/integration/budget-concurrency.test.ts`                                    |
| Live Gemini Smoke Guard (`test:live`)  | Strictly separated manual live test enforcing `D-041` (`VERIFIED_FREE_TIER_MODELS`) fail-closed gate and zero paid API calls                                                                                                                                                        | `tests/live/gemini-smoke.test.ts`                                                 |
| Coverage Gate (`>= 80%` lines)         | Include `src/agent/**` and `src/components/chat/**` in V8 coverage reporting and satisfy global `lines: 80` gate                                                                                                                                                                    | `vitest.config.mts`, `npm.cmd run test:coverage`                                  |
| Production Build & Browser Audit       | Verify Next.js production build and Chrome DevTools audit across `360px`, `768px`, `1024px`, `1440px` in Light and Dark themes on `/chat-test` and `/`                                                                                                                              | `npm.cmd run build`, Chrome DevTools audit                                        |

---

## 2. Files Created and Modified

| File                                           | Action   | Purpose                                                                                                                                                                                                        |
| ---------------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vitest.config.mts`                            | Modified | Removed Phase 1B `src/agent/**` and `src/components/chat/**` exclusions so all Phase 2 runtime code is measured by V8 coverage (`lines: 80` gate)                                                              |
| `src/agent/run-chat.ts`                        | Modified | Sanitized and logged `stream-part` `{ type: 'error' }` chunks in `replayedTextStream` (`ai_stream_error`) before passing to `toUIMessageStream`                                                                |
| `tests/agent/reliability-security.test.ts`     | Created  | 6 offline reliability & security tests covering fault injection, fallback exhaustion, mid-stream failure isolation, DB finalization errors, secret redaction, malformed payloads, and untrusted prompt framing |
| `tests/integration/budget-concurrency.test.ts` | Created  | 2 PostgreSQL (`planora_test`) integration tests verifying 10-way concurrent `runChat` ₹25 ceiling enforcement + Classic Mode continuity and mid-stream `ABORTED` usage persistence                             |
| `tests/live/gemini-smoke.test.ts`              | Created  | Manual Free-Tier-only live Gemini smoke test (`npm.cmd run test:live`) failing closed when `D-041` verified models or credentials are absent                                                                   |

---

## 3. Verification Summary by Layer

### 3.1 Static Checks & Production Build

| Check            | Command                        | Outcome | Details                                                                                                                                           |
| ---------------- | ------------------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prettier         | `npx.cmd prettier --write ...` | PASS    | Formatted modified config, agent, and test files                                                                                                  |
| ESLint           | `npm.cmd run lint`             | PASS    | 0 errors, 0 warnings (`eslint .`)                                                                                                                 |
| TypeScript       | `npm.cmd run typecheck`        | PASS    | `tsc --noEmit` exited with code 0                                                                                                                 |
| Production Build | `npm.cmd run build`            | PASS    | Built Next.js 16.5.2 production bundle cleanly outside sandbox (`BypassSandbox: true`, 12s) after sandbox NTFS junction limitation (`os error 5`) |

### 3.2 Offline Mocked & Database Integration Verification + V8 Coverage

Executed `npm.cmd run test:coverage` (`vitest run --project unit --project ui --project agent --project integration --no-file-parallelism --passWithNoTests --coverage`):

- **Result:** **39/39 test files passed, 179/179 tests passed** (`0` failures, `0` skipped).
- **Coverage Summary (from Vitest V8 output):**
  - **All files:** `87.74%` Stmts | `78.28%` Branch | `83.71%` Funcs | **`87.76%` Lines** (`>= 80%` threshold **PASSED**)
  - **`src/agent/`:** `93.15%` Stmts | `84.00%` Branch | `88.88%` Funcs | **`93.46%` Lines** (`chat-contract.ts` `100%`, `model.ts` `96.25%`, `prompts.ts` `100%`, `provider.ts` `93.75%`, `run-chat.ts` `90.38%`)
  - **`src/components/chat/`:** `82.97%` Stmts | `73.52%` Branch | `82.60%` Funcs | **`82.97%` Lines** (`ChatTestWorkspace.tsx` `88.05%`, `usage-client.ts` `70.37%`)
  - **`src/services/usage.service.ts`:** **`98.78%` Lines**
  - **`src/validation/chat.schema.ts`:** **`97.05%` Lines**
  - **`src/validation/usage.schema.ts`:** **`100%` Lines**
  - **`src/app/api/chat/route.ts`:** **`100%` Lines**
  - **`src/app/api/usage/route.ts`:** **`90.9%` Lines**
  - **`src/app/api/usage/[id]/route.ts`:** **`100%` Lines**

### 3.3 Live Gemini Free-Tier Guard Verification (`npm.cmd run test:live`)

- **Command:** `npm.cmd run test:live` (`vitest run --project live`)
- **Result:** **1/1 file passed, 1/1 test passed** (`28ms`).
- **Behavior Verified:** With `D-041` (`VERIFIED_FREE_TIER_MODELS = []`) unresolved, `assertValidGoogleProviderConfig` threw sanitized `ModelUnavailableError` (`ai_model_role_invalid`, `EMPTY_MODEL_ID`), failing closed before any external Gemini HTTP call could be attempted.
- **Honest Disclosure:** No live Gemini API generation request was executed because `D-041` (`VERIFIED_FREE_TIER_MODELS`) remains intentionally empty pending documented Google AI Studio Free-Tier quota verification.

### 3.4 Chrome DevTools Browser Audit (`http://localhost:3000`)

Executed via the Chrome DevTools browser auditor against production `npm.cmd run start` across `/chat-test` and `/` (with Settings -> Appearance restored to `System` afterward and zero `planora_dev` mutations):

- **Console & Hydration Errors:** **0 errors, 0 warnings** on both `/chat-test` and `/`.
- **Route Network Requests:**
  - `/chat-test`: 14/14 requests returned `200 OK` (including `GET /chat-test` and `GET /api/usage`).
  - `/`: 15/15 requests returned `200 OK` (including `GET /`, `/api/tasks`, `/api/tasks/today`, `/api/projects`, `/api/tags`).
- **Responsive Viewports Verified (full-page screenshots & accessibility snapshots):**
  - `360x800`, `768x1024`, `1024x768`, and `1440x900` rendered cleanly on both `/chat-test` and `/` with zero horizontal overflow (`evaluate_script` was unavailable by MCP deny rule; overflow/visibility were verified visually across full-page screenshots and accessibility trees).
- **Light & Dark Theme Verification:**
  - Verified both `prefers-color-scheme` emulation and Classic Mode Settings -> Appearance (`Dark`) switch; `/chat-test` inherited Dark/Light CSS tokens cleanly while preserving the `AtmosphericScene` sky banner.

---

## 4. Security & Reliability Findings

1. **Stream-part error sanitization hardened (`src/agent/run-chat.ts`):** Fault-injection testing uncovered that stream-part `{ type: 'error', error }` events forwarded directly through `replayedTextStream` bypassed `createUIMessageStream`'s `onError` callback. Added explicit server logging (`ai_stream_error` with `sanitizeProviderErrorMessage`) and replacement with sanitized `formatStreamErrorMessage(value.error)` inside `replayedTextStream.pull`.
2. **Concurrent ₹25 ceiling held under 10-way parallel `runChat` race:** PostgreSQL advisory lock (`pg_advisory_xact_lock`) allowed only `1` active stream into `MockLanguageModelV4.doStream` while rejecting `9` concurrent callers with `BudgetExceededError` before model invocation.
3. **Zero secret exposure:** `?key=...`, `&api_key=...`, `Bearer ...`, and `AIza...` patterns are stripped across error logging, provider mapping, HTTP `429`/`503` responses, and stream errors.

---

## 5. Known Limitations & Remaining Technical Debt

- `D-041` (`VERIFIED_FREE_TIER_MODELS = []`) remains fail-closed until verified Free-Tier model IDs are configured with Google AI Studio Free-Tier evidence; consequently, live end-to-end streaming against Google's servers has not been run.
- `app/chat-test/page.tsx` shows `0%` unit coverage in V8 because Next.js RSC page wrappers are rendered via runtime (`next start` + Chrome DevTools audit verified it returns `200 OK` with zero hydration errors); overall project coverage (`87.76%`) and `components/chat` (`82.97%`) still comfortably exceed `80%`.

---

## 6. Verdict

**PASS WITH OPEN ITEMS** — All WP-2I offline reliability/security fault-injection tests, 10-way PostgreSQL concurrency tests, `>= 80%` V8 coverage gate (`87.76%` overall, `93.46%` `agent/`, `82.97%` `components/chat/`), `next build`, and multi-viewport Light/Dark Chrome DevTools browser audits passed (`179/179` offline+integration + `1/1` live guard). Live Google AI Studio generation remains intentionally gated by unresolved `D-041` (`VERIFIED_FREE_TIER_MODELS = []`). Proceeding to **WP-2J — Final Integration & Acceptance Audit**.
