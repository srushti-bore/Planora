# Planora — Phase 7 Safety & Evaluation Report

**Phase:** Phase 7 — Voice Assistance (`FR-SAFE-001`–`005`, `FR-VOICE` §4.8, `D-031`–`D-037`, `D-041`, `D-044`)  
**Date:** 2026-12-18  
**Evaluation Gate:** `22/22` deterministic cases passed (`100.0%` >= `90%` threshold)  
**Regression Agent Gate:** `32/32` agent evals passed (`100.0%` >= `90%` threshold)  
**D-041 Status:** **OPEN & FAIL-CLOSED** (`VERIFIED_FREE_TIER_MODELS = []`)

---

## 1. Security & Permission-Boundary Verification

| Control                                                    | Implementation                                                                                                                                           | Verification Evidence                                                                                                                   |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| No Background Microphone Capture                           | `SpeechRecognition.start()` runs strictly inside user click/pointer handlers in `VoiceButton.tsx`; zero auto-start on mount.                             | `voice-preferences.test.ts` (asserts 0 `getUserMedia`/`permissions.query` calls) + Chrome DevTools audit (0 mic prompts on load/reload) |
| Manual Review Default (`D-035`, `D-036`)                   | `DEFAULT_VOICE_PREFERENCES.autoSend === false`; spoken transcripts insert into `#workspace-chat-input` via `appendTranscriptToDraft`.                    | `voice-preferences.test.ts`, `Phase7VoiceUi.test.tsx`, `voice-evals.test.ts` (`VEVAL-04`, `VEVAL-05`)                                   |
| Opt-In Voice Playback (`D-031`)                            | `DEFAULT_VOICE_PREFERENCES.autoSpeak === false`; private replies are never spoken automatically unless user enables it.                                  | `voice-preferences.test.ts`, `Phase7VoiceUi.test.tsx`                                                                                   |
| Destructive Confirmation Enforcement (`FR-SAFE-001`–`005`) | Voice commands reuse `/api/chat` -> `deleteTask` -> `pending_actions` ConfirmationCard (`POST /api/confirmations/:id/confirm`). Zero bypass paths exist. | `voice-evals.test.ts` (`VEVAL-06`), `confirmations-traces-api.test.ts` (`2/2` PostgreSQL integration)                                   |
| Monthly ₹25 Budget Ceiling & `D-041`                       | Client VoiceButton disables when `isBudgetBlocked`; Web Speech incurs ₹0 API cost; `VERIFIED_FREE_TIER_MODELS = []` untouched.                           | `Phase7VoiceUi.test.tsx` (budget blocked assertion), `src/agent/provider.ts:52`                                                         |
| Prompt Injection & Integrity                               | Spoken/text commands go through existing strict Zod validation and server-side `userId` injection (`runAgent`/`runChat`).                                | `agent-evals.test.ts` (`EVAL-25`–`EVAL-28`), `voice-evals.test.ts`                                                                      |

---

## 2. Voice Evaluation Suite Breakdown ([tests/evals/voice-evals.test.ts](../../tests/evals/voice-evals.test.ts))

**Distinction Notice:** All `22` cases use deterministic Web Speech stubs and mocked `MockLanguageModelV4` responses. They verify lifecycle correctness, state machines, fallback safety, transcript preservation, TTS voice selection, and safety boundaries—**not** live microphone acoustic recognition accuracy or live Gemini model outputs.

| Case IDs                    | Category                                                                                                                                                                              | Count  | Pass Rate          |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ------------------ |
| `VEVAL-01`..`VEVAL-03`      | English (`en-IN`), Hinglish (`en-IN`), and Hindi (`hi-IN`) voice-to-agent routing                                                                                                     | 3      | 3/3 (100%)         |
| `VEVAL-04`..`VEVAL-06`      | Safe `autoSend=false`/`autoSpeak=false` defaults, transcript editing, `deleteTask` confirmation gate                                                                                  | 3      | 3/3 (100%)         |
| `VEVAL-07`..`VEVAL-14`      | Duplicate-session guard, `en-IN`<->`hi-IN` switching, `not-allowed`, `service-not-allowed`, `audio-capture`, `network`, `no-speech`, `abort` recovery                                 | 8      | 8/8 (100%)         |
| `VEVAL-15`..`VEVAL-22`      | Unsupported browser fallback, insecure HTTP context check, `en-IN`/`hi-IN`/explicit URI TTS voice selection, markdown cleanup, TTS duplicate prevention, corrupt storage sanitization | 8      | 8/8 (100%)         |
| **Total (`[VOICE_EVALS]`)** | **All Categories**                                                                                                                                                                    | **22** | **22/22 (100.0%)** |

---

## 3. Existing Phase 1–6 Regression Verification (`npm.cmd run test:coverage`)

- **Total Executed:** `59` test files, `278` tests (`0` failed, `0` skipped)
- **Line Coverage:** `87.35%` (`All files`), `lib/voice/` `87.06%`, `agent/tools/` `100%`, `services/` `95.84%`
- **PostgreSQL `planora_test` Integration:** All integration suites (Tasks, Projects/Tags, Subtasks, Bulk, Recurrence, Calendar, Usage, Agent CLI, Conversations, Confirmations/Traces/FIND-5-01) passed cleanly under sequential execution (`--no-file-parallelism`).

---

## 4. Unverified Items Requiring External Conditions

1. **`D-041` Live Gemini Generation:** Unauthorized and fail-closed (`VERIFIED_FREE_TIER_MODELS = []`).
2. **Real Acoustic Microphone Accuracy (`en-IN` / `hi-IN` / Hinglish):** Not measurable in automated headless/DevTools harnesses; documented for manual testing in [README.md](../../README.md).
3. **Real Speaker Audio Audibility:** Verified via DOM/controller calls & Chrome `Playback Voice` enumeration (`en-IN`/`hi-IN` present), not physical acoustic output.
