# Planora — Phase 7 Targeted Remediation Report

**Phase:** Phase 7 — Voice Assistance (`WP-7A`–`WP-7E`)  
**Source Audit:** [Planora_Phase7_Independent_Acceptance_Audit.md](Planora_Phase7_Independent_Acceptance_Audit.md) _(preserved unmodified)_  
**Remediated Findings:** `FIND-7-01` (HIGH), `FIND-7-02` (MEDIUM), `FIND-7-03` (LOW)  
**Date:** 2026-12-19  
**Status:** **REMEDIATION COMPLETE — READY FOR FRESH INDEPENDENT ACCEPTANCE AUDIT**  
**PO Acceptance Status:** Pending (not self-accepted; Phase 8 not started)  
**Open Dependency:** `D-041` remains **OPEN & FAIL-CLOSED** (`VERIFIED_FREE_TIER_MODELS = []`)

---

## 1. Authorized Findings, Root Causes & Implemented Fixes

### `FIND-7-01` (HIGH) — Push-to-Talk Quick-Click / Mobile-Tap Self-Cancellation

- **Affected Files:** [src/components/chat/VoiceButton.tsx](../../src/components/chat/VoiceButton.tsx), [tests/ui/VoiceButton.test.tsx](../../tests/ui/VoiceButton.test.tsx)
- **Root Cause:** In `push-to-talk` mode, `handlePointerDown` started recognition immediately (`isMicActive = true`). On a quick mouse click or mobile tap (`< 250ms`), `handlePointerUp` left `handledByPointerUpRef = false`, so the trailing synthetic `click` hit `handleClick`, saw `isMicActive === true`, and immediately called `stopListening()` within the same tap/click sequence. Additionally, `VoiceButton.tsx` pointer handlers (`lines 132–148, 154–155` pre-fix) had `0%` test coverage.
- **Fix:** Replaced the ad-hoc `pointerDownAtRef` / `handledByPointerUpRef` flags with an explicit pointer/click state machine (`pointerDownStateRef: { startedSession, downAt } | null` and time-bounded `suppressClickUntilRef` window):
  - `handlePointerDown` ignores non-primary mouse buttons (`button !== 0`) and duplicate active starts, invokes `startListening()`, records `{ startedSession: true, downAt }`, and calls `setPointerCapture` defensively.
  - `handlePointerUp` releases pointer capture safely, suppresses only the immediate trailing synthetic click (`Date.now() + 100`), keeps the mic active on quick taps (`< 250ms`) so a second explicit tap stops it cleanly, and calls `stopListening()` on long-hold release (`>= 250ms`).
  - `handlePointerInterrupted` handles both `onPointerCancel` and `onLostPointerCapture` (aborting short interrupted taps `< 250ms`, stopping long holds `>= 250ms`).
  - `handleClick` consumes the trailing synthetic click within the suppression window; keyboard activation (no `pointerDown`) and `Continuous Listening` toggle cleanly; `Escape` abort and unmount cleanup remain intact.
- **Tests Added:** Expanded [VoiceButton.test.tsx](../../tests/ui/VoiceButton.test.tsx) (`3 -> 4` tests) with full fake-timer pointer/DOM coverage of:
  1. `pointerDown` → `pointerUp` (`< 250ms`) → trailing `click` (does NOT self-cancel)
  2. Duplicate `pointerDown` while active (ignored)
  3. Second explicit tap to stop cleanly
  4. Long hold `pointerDown` → `pointerUp` (`>= 250ms`) → trailing `click` (stops on release, no duplicate start)
  5. `pointerCancel` interruption before `250ms` (aborts cleanly)
  6. `lostPointerCapture` during long hold `>= 250ms` (stops gracefully)
  7. Keyboard activation (`click` without `pointerDown`) toggle start/stop
  8. Active Stop remaining enabled when `disabled` becomes `true` mid-session (`FIND-7-02`)
  9. Existing unmount cleanup, `Escape` abort, and unsupported-browser fallback tests preserved

### `FIND-7-02` (MEDIUM) — Continuous Auto-Send Race & Active Stop Control

- **Affected Files:** [src/components/chat/ChatPanel.tsx](../../src/components/chat/ChatPanel.tsx), [src/components/chat/VoiceButton.tsx](../../src/components/chat/VoiceButton.tsx), [tests/ui/Phase7VoiceUi.test.tsx](../../tests/ui/Phase7VoiceUi.test.tsx), [tests/ui/VoiceButton.test.tsx](../../tests/ui/VoiceButton.test.tsx)
- **Root Causes:**
  1. In `ChatPanel.tsx`, `submitPrompt` checked `isStreaming`, which remains `false` while `await createConversation()` is in flight before `sendMessage()` sets `status = 'submitted'`. Rapid final speech segments in Continuous `autoSend` mode could spawn duplicate conversations/submissions.
  2. In `VoiceButton.tsx`, the primary button used `disabled={!isSupported || disabled}`, disabling `"Stop listening"` if `isStreaming` or `isBudgetBlocked` flipped `true` while listening.
- **Fixes:**
  1. Added synchronous `isSubmittingRef` guard in `ChatPanel.tsx` checked at the top of `submitPrompt` and `handleVoiceTranscript`, set synchronously before `await createConversation()`, and always released in `finally` (on success, error, or early return). Preserves `draftRef.current` on `createConversation()` failure for retry, clears `draftRef.current` and `draft` only right before `sendMessage()`, and permits legitimate follow-up messages after completion.
  2. Updated `VoiceButton.tsx` primary button to `disabled={!isSupported || (!isMicActive && disabled)}` so active Stop remains clickable while blocking any new recognition session when disabled.
- **Tests Added:**
  - Added regression test in [Phase7VoiceUi.test.tsx](../../tests/ui/Phase7VoiceUi.test.tsx) (`3 -> 4` tests) covering `createConversation()` failure (guard release + draft preserved), delayed retry with rapid second final chunk arriving mid-create (no duplicate conversation/send), single `sendMessage`, and subsequent manual message after completion.
  - Added mid-listening `disabled={true}` assertion in [VoiceButton.test.tsx](../../tests/ui/VoiceButton.test.tsx) confirming Stop stays enabled while listening and disables once `onend` returns to idle.

### `FIND-7-03` (LOW) — Assistant Message Listen/Stop Touch Target

- **Affected Files:** [src/components/chat/ChatPanel.tsx](../../src/components/chat/ChatPanel.tsx), [tests/ui/Phase7VoiceUi.test.tsx](../../tests/ui/Phase7VoiceUi.test.tsx)
- **Root Cause:** Per-message `"Listen"` / `"Stop audio"` pill used `min-h-[28px]`, below the project's `44px` mobile touch-target requirement.
- **Fix:** Updated button classes in `ChatPanel.tsx` to `min-h-[44px] min-w-[44px] ... px-3 py-1 ... sm:min-h-[32px]` preserving visual pill styling, keyboard focus rings, `aria-pressed`, and `aria-label` semantics.
- **Tests Added:** Asserted `min-h-[44px]` and `min-w-[44px]` classes on both `"Listen to assistant reply"` and `"Stop speaking assistant reply"` states in [Phase7VoiceUi.test.tsx](../../tests/ui/Phase7VoiceUi.test.tsx).

---

## 2. Files Modified & Created

### Modified (Strictly Scoped to `FIND-7-01`–`03`)

- [src/components/chat/VoiceButton.tsx](../../src/components/chat/VoiceButton.tsx)
- [src/components/chat/ChatPanel.tsx](../../src/components/chat/ChatPanel.tsx)
- [tests/ui/VoiceButton.test.tsx](../../tests/ui/VoiceButton.test.tsx)
- [tests/ui/Phase7VoiceUi.test.tsx](../../tests/ui/Phase7VoiceUi.test.tsx)

### Created

- `docs/reports/Planora_Phase7_Remediation_Report.md` _(this report)_

Pre-existing Phase 6 changes, Phase 7 implementation/safety/audit reports (including `Planora_Phase7_Independent_Acceptance_Audit.md`), `src/agent/provider.ts` (`VERIFIED_FREE_TIER_MODELS = []`), database schemas/migrations, and `.env*` files were untouched.

---

## 3. Before / After Coverage Comparison (`npm.cmd run test:coverage`)

| Scope                          | Pre-Remediation (Audit) | Post-Remediation | Delta         |
| ------------------------------ | ----------------------- | ---------------- | ------------- |
| Test files passed              | `59 / 59`               | **`59 / 59`**    | `0`           |
| Total tests passed             | `278 / 278`             | **`280 / 280`**  | `+2`          |
| `All files` — Lines            | `87.35%`                | **`87.71%`**     | `+0.36%`      |
| `All files` — Statements       | `87.18%`                | **`87.54%`**     | `+0.36%`      |
| `All files` — Functions        | `85.41%`                | **`85.67%`**     | `+0.26%`      |
| `All files` — Branches         | `77.12%`                | **`77.54%`**     | `+0.42%`      |
| `components/chat` — Lines      | `79.52%`                | **`82.87%`**     | `+3.35%`      |
| `VoiceButton.tsx` — Lines      | `76.05%`                | **`91.08%`**     | **`+15.03%`** |
| `VoiceButton.tsx` — Statements | `76.05%`                | **`91.08%`**     | **`+15.03%`** |
| `VoiceButton.tsx` — Functions  | `90.47%`                | **`100.00%`**    | **`+9.53%`**  |
| `VoiceButton.tsx` — Branches   | `78.40%`                | **`87.39%`**     | **`+8.99%`**  |
| `ChatPanel.tsx` — Lines        | `85.00%`                | **`86.34%`**     | **`+1.34%`**  |
| `ChatPanel.tsx` — Branches     | `78.39%`                | **`80.09%`**     | **`+1.70%`**  |
| `SettingsView.tsx` — Lines     | `91.30%`                | **`91.30%`**     | `0`           |
| `lib/voice` — Lines            | `87.06%`                | **`87.06%`**     | `0`           |

---

## 4. Verification Results

| Check                                                                 | Result                 | Exact Observed Output                                                                                                                                                                                                                                                        |
| --------------------------------------------------------------------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prettier (`prettier --check` on all 4 modified files)                 | **PASS**               | `All matched files use Prettier code style!`                                                                                                                                                                                                                                 |
| ESLint (`npm.cmd run lint`)                                           | **PASS**               | `0` errors, `0` warnings                                                                                                                                                                                                                                                     |
| TypeScript (`npm.cmd run typecheck`)                                  | **PASS**               | `tsc --noEmit` `0` errors                                                                                                                                                                                                                                                    |
| Targeted UI Suites (`VoiceButton`, `ChatPanel`, `Phase7VoiceUi`)      | **PASS**               | `3/3` files, `13/13` tests passed (`VoiceButton` `4/4`, `ChatPanel` `5/5`, `Phase7VoiceUi` `4/4`)                                                                                                                                                                            |
| Full Coverage Suite (`npm.cmd run test:coverage`)                     | **PASS**               | `59/59` files, **`280/280` tests passed** (`0` failed, `0` skipped); `87.71%` lines                                                                                                                                                                                          |
| Offline Agent Evals (`[EVALS]`)                                       | **PASS (Mocked)**      | `32/32 passed (100.0%), failed: none`                                                                                                                                                                                                                                        |
| Offline Voice Evals (`[VOICE_EVALS]`)                                 | **PASS (Mocked)**      | `22/22 passed (100.0%), failed: none`                                                                                                                                                                                                                                        |
| Production Build (`npm.cmd run build`)                                | **PASS**               | Next.js `16.5.2` Turbopack compiled in `2.1s`, TS `9.1s`, `19/19` static pages                                                                                                                                                                                               |
| Chrome DevTools Responsive Check (`http://localhost:3100`, read-only) | **PASS (No overflow)** | `37/37` HTTP `200`, `0` console/hydration errors, `0` `POST /api/chat` calls; zero horizontal overflow and clean single-row `Speak` / `EN / Hinglish` / `Send` composer fit at `1440×900`, `1024×800`, `768×900`, and `360×800` (temporary server stopped cleanly afterward) |

---

## 5. Remaining Limitations & Unverified Items

- **Live `Listen` Button Visual Measurement:** `GET /api/conversations` returned `[]` on `http://localhost:3100`, so no persisted assistant message existed to measure the `Listen` pill visually in the live browser without violating the zero-`POST /api/chat` (`D-041`) rule. Its `min-h-[44px] min-w-[44px] ... sm:min-h-[32px]` styling is verified in DOM tests (`Phase7VoiceUi.test.tsx`).
- **Browser `evaluate_script`:** Denied by user-configured rule; overflow and fit checks used screenshots and accessibility snapshots rather than JS `scrollWidth`/`getBoundingClientRect()`.
- **Pre-Existing `FIND-7-04` (LOW, Out of Scope):** `1024×800` `Theme Mode` 3-column card narrowing in `SettingsView.tsx` was not modified because only `FIND-7-01`, `FIND-7-02`, and `FIND-7-03` were authorized.
- **Real Hardware Audio & Live Gemini (`FIND-7-05` / `FIND-7-06`):** Real microphone acoustics (`en-IN`/`hi-IN`/Hinglish recognition accuracy), physical speaker audibility, and live Gemini voice-to-agent round-trips remain **NOT VERIFIED** while `D-041` (`VERIFIED_FREE_TIER_MODELS = []`) stays OPEN.

---

## 6. Security, Cost & Git Governance Confirmation

- **Branch / HEAD:** `main` at `cd1ee34` (`feat(phase5): implement conversation persistence, history window, and sidebar UI`)
- **Working Tree:** Pre-existing uncommitted Phase 6 & Phase 7 changes plus the 4 remediated files and this report (`0` staged commits).
- **Confirmations:**
  - `VERIFIED_FREE_TIER_MODELS = []` in [src/agent/provider.ts](../../src/agent/provider.ts#L52) unchanged (`D-041` OPEN & fail-closed).
  - Zero live Gemini calls, zero paid API calls, zero `.env`/`.env.local` reads or edits, and zero Phase 6 confirmation architecture changes.
  - **No `git add`, `git commit`, `git push`, reset, stash, or amend occurred.**
  - Phase 8 was not started; no PO acceptance record was created.
