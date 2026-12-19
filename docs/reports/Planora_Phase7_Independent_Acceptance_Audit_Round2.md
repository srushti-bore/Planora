# Planora — Phase 7 Independent Acceptance Audit (Round 2)

**Phase:** Phase 7 — Voice Assistance (`WP-7A` through `WP-7E`)  
**Audit Date:** 2026-12-19  
**Audit Mode:** Independent, Read-Only Verification (Round 2 following Targeted Remediation)  
**Technical Audit Verdict:** **`PASS WITH OPEN ITEMS`**  
**Product Owner Acceptance Status:** **PENDING** (Awaiting formal Product Owner decision; Round 3 not required)

---

## 1. Executive Summary

Round 2 independently re-audited Planora Phase 7 (`WP-7A`–`WP-7E`) after the targeted remediation of `FIND-7-01` (HIGH), `FIND-7-02` (MEDIUM), and `FIND-7-03` (LOW) from [Planora_Phase7_Independent_Acceptance_Audit.md](Planora_Phase7_Independent_Acceptance_Audit.md).

- **`FIND-7-01` (Push-to-Talk quick-tap self-cancellation) — RESOLVED:** Verified in [VoiceButton.tsx](../../src/components/chat/VoiceButton.tsx#L141-L225) and [VoiceButton.test.tsx](../../tests/ui/VoiceButton.test.tsx#L205-L340) that quick taps (`< 250ms`) suppress the trailing synthetic `click` event (`suppressClickUntilRef`), keep recognition active, support long holds (`>= 250ms`), stop cleanly on a second explicit tap, handle `PointerCancel`/`LostPointerCapture` without misfiring, preserve keyboard activation, and clean up on unmount.
- **`FIND-7-02` (Continuous Auto-Send race & disabled Stop control) — RESOLVED:** Verified in [ChatPanel.tsx](../../src/components/chat/ChatPanel.tsx#L348-L410) and [VoiceButton.tsx](../../src/components/chat/VoiceButton.tsx#L268) that `isSubmittingRef` synchronously guards `submitPrompt` and `handleVoiceTranscript` during pending `createConversation()` calls, releases on success/error, and keeps the Stop button enabled whenever `isMicActive` is true. One non-blocking LOW edge case (`FIND-7-07`) was noted when a second voice chunk arrives during an in-flight `createConversation()`.
- **`FIND-7-03` (Assistant Listen/Stop touch target) — RESOLVED (Code & JSDOM):** Verified in [ChatPanel.tsx](../../src/components/chat/ChatPanel.tsx#L654) and [Phase7VoiceUi.test.tsx](../../tests/ui/Phase7VoiceUi.test.tsx#L194-L202) that both `Listen` and `Stop` buttons apply `min-h-[44px] min-w-[44px]` on mobile viewports (`sm:min-h-[32px]` on desktop) while preserving `aria-pressed` and keyboard focus styling. Live browser pixel measurement on a persisted assistant reply remains **NOT VERIFIED** under the zero-`POST /api/chat` / `D-041` audit constraint (`0` stored conversations in `planora_dev`).
- **Verification Gate:** Fresh Round 2 runs of Prettier, ESLint (`0` errors), TypeScript (`0` errors), `npm.cmd run test:coverage` (**`59/59` files, `280/280` tests, `87.71%` line coverage**, `[EVALS] 32/32`, `[VOICE_EVALS] 22/22`), and `npm.cmd run build` (`19/19` routes) all exited with code `0`.

Because no HIGH/CRITICAL defects or failing verification gates remain, **Round 3 is skipped** and Phase 7 is recommended for Product Owner acceptance **with documented open items**.

---

## 2. Audit Methodology & Scope

1. **Read-Only Code & Test Inspection:** Directly inspected [VoiceButton.tsx](../../src/components/chat/VoiceButton.tsx), [ChatPanel.tsx](../../src/components/chat/ChatPanel.tsx), [SettingsView.tsx](../../src/components/tasks/SettingsView.tsx), [voice-preferences.ts](../../src/lib/voice/voice-preferences.ts), [provider.ts](../../src/agent/provider.ts), [VoiceButton.test.tsx](../../tests/ui/VoiceButton.test.tsx), and [Phase7VoiceUi.test.tsx](../../tests/ui/Phase7VoiceUi.test.tsx), alongside Round 1, Remediation, Implementation, and Safety reports.
2. **Fresh Non-Destructive Execution:** Executed Prettier check, ESLint, `tsc --noEmit`, targeted UI tests, full `npm.cmd run test:coverage` (including `planora_test` PostgreSQL integration suites), and `npm.cmd run build` (`next build`).
3. **Strict Exclusions Honored:** Zero `.env` / `.env.local` reads, zero live Gemini or paid API calls, `VERIFIED_FREE_TIER_MODELS = []` preserved (`D-041`), zero dependency changes, zero Git staging/commits/pushes, and zero Phase 8 work.

---

## 3. Repository Baseline (Round 2 Start)

- **Branch:** `main`
- **HEAD:** `cd1ee34` (`feat(phase5): implement conversation persistence, history window, and sidebar UI`)
- **Working Tree:** Uncommitted Phase 6 (PO-accepted) and Phase 7 changes (`19` modified tracked files; `34` untracked files/directories prior to Round 2 report creation). No Phase 8 files present.

---

## 4. `FIND-7-01` Verification — Push-to-Talk Interaction State Machine

Inspected [VoiceButton.tsx](../../src/components/chat/VoiceButton.tsx#L141-L225) and [VoiceButton.test.tsx](../../tests/ui/VoiceButton.test.tsx#L205-L340):

| Scenario                               | Verified Implementation Behavior                                                                                                                                                                                                                                                               | Test Evidence                                                                                      |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Quick tap (`< 250ms`)                  | `handlePointerDown` sets `pointerDownStateRef` and starts listening; `handlePointerUp` clears `pointerDownStateRef`, sets `suppressClickUntilRef = Date.now() + 100`, and keeps mic active; trailing `handleClick` within `100ms` clears `suppressClickUntilRef` and returns without stopping. | `VoiceButton.test.tsx` (`pointerDown` → `pointerUp` after `80ms` → `click` keeps listening active) |
| Long hold (`>= 250ms`)                 | `handlePointerUp` computes `elapsed >= 250`, sets `suppressClickUntilRef = Date.now() + 100`, and calls `stopListening()`; trailing `click` is suppressed.                                                                                                                                     | `VoiceButton.test.tsx` (`pointerDown` → `300ms` → `pointerUp` → `click` stops cleanly once)        |
| Second explicit tap                    | `handlePointerDown` sees `isMicActive \|\| controllerRef.current?.isActive()` and returns early; `handlePointerUp` returns early; `handleClick` sees `suppressClickUntilRef === 0` and calls `stopListening()`.                                                                                | `VoiceButton.test.tsx` (second `pointerDown` → `pointerUp` → `click` stops listening)              |
| Keyboard activation                    | Fires `onClick` with `suppressClickUntilRef === 0`, toggling start/stop cleanly. `Escape` key aborts active session.                                                                                                                                                                           | `VoiceButton.test.tsx` (`Enter` key / `click` start + stop; `Escape` abort)                        |
| `PointerCancel` / `LostPointerCapture` | `handlePointerUp` clears `pointerDownStateRef = null` _before_ `releasePointerCapture()`, preventing synchronous misfire. Unexpected `pointercancel` / `lostpointercapture` calls `handlePointerInterrupted()` (`abort` `< 250ms`, `stop` `>= 250ms`).                                         | `VoiceButton.test.tsx` (both `pointerCancel` and `lostPointerCapture` verified)                    |
| Duplicate events & unmount             | Duplicate `pointerDown` while `pointerDownStateRef` or `isActive()` is set is ignored; unmount disposes controller cleanly.                                                                                                                                                                    | `VoiceButton.test.tsx` (duplicate `pointerDown` + `unmount()` cleanup verified)                    |
| Continuous Listening                   | `listeningMode !== 'push-to-talk'` bypasses pointer handlers completely and toggles via `handleClick`.                                                                                                                                                                                         | `VoiceButton.test.tsx` & `Phase7VoiceUi.test.tsx`                                                  |

**Status:** **RESOLVED.** (See `FIND-7-08` INFO note on the `100ms` fixed suppression window.)

---

## 5. `FIND-7-02` Verification — Auto-Send Race & Active Stop Control

Inspected [ChatPanel.tsx](../../src/components/chat/ChatPanel.tsx#L348-L410), [VoiceButton.tsx](../../src/components/chat/VoiceButton.tsx#L268), and [Phase7VoiceUi.test.tsx](../../tests/ui/Phase7VoiceUi.test.tsx#L409-L534):

- **Synchronous In-Flight Guard (`isSubmittingRef`):** Both `submitPrompt` (`ChatPanel.tsx:348`) and `handleVoiceTranscript` (`ChatPanel.tsx:396`) check `if (isSubmittingRef.current) return;` synchronously before awaiting `createConversation()` or calling `sendMessage()`.
- **Guard Release & Retry:** `submitPrompt` wraps `createConversation()` + `sendMessage()` in `try { ... } finally { isSubmittingRef.current = false; }`, restoring `draft` on `createConversation()` failure so the user can retry immediately and subsequent messages are never blocked.
- **Active Stop While Disabled:** `VoiceButton.tsx:268` sets `disabled={!isSupported || (!isMicActive && disabled)}`, allowing a user to stop an active mic session even if `disabled` flips `true` (e.g., streaming starts or ₹25 budget ceiling is reached) while blocking new sessions when idle and disabled.
- **Tests:** `Phase7VoiceUi.test.tsx` (`FIND-7-02` test) explicitly verifies `createConversation()` failure + draft preservation, rapid second final transcript arriving while `createConversation()` is pending (`createCalls === 2`, `sendMessage` called once), and follow-up submission after completion. `VoiceButton.test.tsx` verifies active Stop stays enabled when `disabled` becomes `true`.

**Status:** **RESOLVED.** (See `FIND-7-07` LOW follow-up note.)

---

## 6. `FIND-7-03` Verification — Assistant Listen/Stop Touch Target

Inspected [ChatPanel.tsx](../../src/components/chat/ChatPanel.tsx#L654) and [Phase7VoiceUi.test.tsx](../../tests/ui/Phase7VoiceUi.test.tsx#L194-L202):

- **Implementation:** The assistant reply audio toggle button uses `inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-[var(--radius-pill)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] px-3 py-1 text-xs font-medium text-[var(--text-color)] transition-colors hover:bg-[var(--card-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--scene-accent)] sm:min-h-[32px]`.
- **Verification Scope:** JSDOM assertions confirm `min-h-[44px]` and `min-w-[44px]` on both `Listen to assistant reply` and `Stop speaking assistant reply`. Visual pixel measurement in a live browser on an actual persisted assistant message remains **NOT VERIFIED** because `planora_dev` had `0` conversations and live `POST /api/chat` execution is prohibited under `D-041`.

**Status:** **RESOLVED (Code & JSDOM; live pixel measurement NOT VERIFIED under `D-041`).**

---

## 7. Round 2 Automated Verification & Regression Results

All commands below were freshly executed after remediation on `2026-12-19`:

| Check               | Command                                                                                                                                                        | Result   | Exact Evidence                                                                                                                                                                                                                                                                                                                           |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Formatting          | `npx.cmd prettier --check src/components/chat/VoiceButton.tsx src/components/chat/ChatPanel.tsx tests/ui/VoiceButton.test.tsx tests/ui/Phase7VoiceUi.test.tsx` | **PASS** | Exit code `0`; all 4 matched files formatted                                                                                                                                                                                                                                                                                             |
| Lint                | `npm.cmd run lint`                                                                                                                                             | **PASS** | Exit code `0`; `0` errors, `0` warnings                                                                                                                                                                                                                                                                                                  |
| TypeScript          | `npm.cmd run typecheck`                                                                                                                                        | **PASS** | Exit code `0`; `tsc --noEmit` clean                                                                                                                                                                                                                                                                                                      |
| Targeted UI         | `npx.cmd vitest run tests/ui/VoiceButton.test.tsx tests/ui/ChatPanel.test.tsx tests/ui/Phase7VoiceUi.test.tsx`                                                 | **PASS** | `3/3` files, `13/13` tests (`4` + `5` + `4`)                                                                                                                                                                                                                                                                                             |
| Full Coverage Suite | `npm.cmd run test:coverage`                                                                                                                                    | **PASS** | **`59/59` files, `280/280` tests**; `All files`: **`87.71%` lines**, `87.54%` statements, `85.67%` functions, `77.49%` branches; `lib/voice/`: `87.06%` lines; `VoiceButton.tsx`: `91.08%` lines / `100%` functions; `ChatPanel.tsx`: `86.34%` lines / `80.09%` branches; `SettingsView.tsx`: `91.3%` lines; `agent/tools`: `100%` lines |
| Agent Evals         | Included in `test:coverage`                                                                                                                                    | **PASS** | `[EVALS] 32/32 passed (100.0%)`                                                                                                                                                                                                                                                                                                          |
| Voice Evals         | Included in `test:coverage`                                                                                                                                    | **PASS** | `[VOICE_EVALS] 22/22 passed (100.0%)`                                                                                                                                                                                                                                                                                                    |
| Production Build    | `npm.cmd run build`                                                                                                                                            | **PASS** | Exit code `0`; `19/19` static/dynamic routes compiled                                                                                                                                                                                                                                                                                    |

_(Note: Prior Remediation Chrome DevTools check on `http://localhost:3100` also reported `37/37` HTTP `200` requests, `0` console/hydration errors, `0` `POST /api/chat` calls across `1440px`/`1024px`/`768px`/`360px` viewports and Light/Dark/System themes.)_

---

## 8. Security & Architecture Regression Check

- **D-041 Fail-Closed Preserved:** [provider.ts](../../src/agent/provider.ts#L52) still defines `export const VERIFIED_FREE_TIER_MODELS: readonly string[] = [];`. Zero live Gemini or paid API calls were executed.
- **Voice Guardrails Preserved:** [voice-preferences.ts](../../src/lib/voice/voice-preferences.ts#L20-L25) enforces frozen defaults `language: 'en-IN'`, `listeningMode: 'push-to-talk'`, `autoSend: false`, `autoSpeak: false`. No automatic microphone activation exists on mount.
- **Phase 6 Confirmation & Budget Integrity:** All voice-initiated mutations route through `/api/chat` -> `deleteTask` -> `pending_actions` (`POST /api/confirmations/:id/confirm`), and ₹20 warning / ₹25 hard budget block enforcement remains intact (`VoiceButton` disabled when `isBudgetBlocked` and idle).
- **Secrets:** Zero `.env` or `.env.local` files were accessed, printed, or modified.

---

## 9. Existing Open Findings Reassessment (`FIND-7-04` – `FIND-7-06`)

| ID          | Severity | Description                                                                                                                                                                             | Round 2 Status                                  |
| ----------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| `FIND-7-04` | **LOW**  | Pre-existing `1024px` `Theme Mode` 3-column card narrowing in [SettingsView.tsx](../../src/components/tasks/SettingsView.tsx#L87) (`Active` pill flush at right edge of `System` card). | **OPEN — Non-blocking**                         |
| `FIND-7-05` | **INFO** | `D-041` (`VERIFIED_FREE_TIER_MODELS = []`) remains fail-closed; live Gemini voice-to-agent round-trips are unverified by design.                                                        | **OPEN — Approved Constraint**                  |
| `FIND-7-06` | **INFO** | Real hardware microphone acoustic accuracy (`en-IN` / `hi-IN` / Hinglish) and physical speaker audio audibility are not measurable in headless/mocked harnesses.                        | **NOT VERIFIED — External Hardware Limitation** |

---

## 10. New Non-Blocking Observations (`FIND-7-07` – `FIND-7-08`)

| ID          | Severity | File & Line                                                            | Description                                                                                                                                                                                                                                                                                                                                                                                                                   | Blocking?                                                   |
| ----------- | -------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `FIND-7-07` | **LOW**  | [ChatPanel.tsx](../../src/components/chat/ChatPanel.tsx#L378-L379)     | After `await createConversation()` resolves inside `submitPrompt()`, `draftRef.current = ''; setDraft('');` clears the entire composer draft. If a second final voice transcript chunk arrives in `handleVoiceTranscript` _while_ `createConversation()` is still pending, it is safely prevented from triggering a duplicate `sendMessage`, but the newly appended chunk text is cleared when the first submission finishes. | **No** (Non-blocking; prevents duplicate send/conversation) |
| `FIND-7-08` | **INFO** | [VoiceButton.tsx](../../src/components/chat/VoiceButton.tsx#L159-L176) | `suppressClickUntilRef` uses a fixed `100ms` window between `pointerup` and synthetic `click`. Modern mobile/desktop viewports (`width=device-width`) fire `click` immediately (`< 100ms`), though an extreme main-thread stall exceeding `100ms` between `pointerup` and `click` could expire the suppression window.                                                                                                        | **No** (Informational hardening note)                       |

---

## 11. Requirements Traceability (`WP-7A`–`WP-7E`)

| Work Package | Scope                                                                                                                  | Verification Evidence                                                                                         | Status                                                          |
| ------------ | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `WP-7A`      | Voice types, frozen safe preferences (`autoSend=false`, `autoSpeak=false`), `useSyncExternalStore`, storage resilience | `voice-types.test.ts` (`2/2`), `voice-preferences.test.ts` (`7/7`), `voice-preferences.hook.test.tsx` (`1/1`) | **PASS**                                                        |
| `WP-7B`      | Web Speech STT controller, secure-context/permission checks, `VoiceButton`, `FIND-7-01` pointer/click state machine    | `speech-recognition.test.ts` (`6/6`), `VoiceButton.test.tsx` (`4/4`)                                          | **PASS**                                                        |
| `WP-7C`      | Browser TTS synthesis, async `voiceschanged`, locale/explicit URI selection, `useSpeechPlayback`                       | `speech-synthesis.test.ts` (`4/4`), `speech-synthesis.hook.test.tsx` (`2/2`)                                  | **PASS**                                                        |
| `WP-7D`      | `ChatPanel` & `SettingsView` integration, `FIND-7-02` submission guard & Stop control, `FIND-7-03` 44px touch target   | `Phase7VoiceUi.test.tsx` (`4/4`), `ChatPanel.test.tsx` (`5/5`), `SettingsView` coverage `91.3%`               | **PASS** _(Live 44px pixel check `NOT VERIFIED` under `D-041`)_ |
| `WP-7E`      | Deterministic voice evals, regression suite, `README.md` compatibility docs, build                                     | `voice-evals.test.ts` (`22/22`), `agent-evals.test.ts` (`32/32`), `test:coverage` (`280/280`), `next build`   | **PASS**                                                        |

---

## 12. Final Round 2 Verdict

**Verdict: `PASS WITH OPEN ITEMS`**

All three Round 1 blocking/actionable findings (`FIND-7-01`, `FIND-7-02`, `FIND-7-03`) are resolved in source and verified by fresh Round 2 automated checks (`59/59` files, `280/280` tests, `87.71%` line coverage, `next build` PASS). Remaining open items (`FIND-7-04`–`FIND-7-08`) are non-blocking and explicitly documented.

---

## 13. Recommended Next Action

1. Skip Round 3 (not required under Part 3.1 because Round 2 passed with zero blocking defects).
2. Present [Planora_Phase7_Final_Acceptance_Package.md](Planora_Phase7_Final_Acceptance_Package.md) and submit Phase 7 to the Product Owner for formal acceptance decision (**A / B / C**).
