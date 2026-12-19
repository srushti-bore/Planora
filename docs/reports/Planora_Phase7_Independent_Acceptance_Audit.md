# Planora — Phase 7 Independent Product Owner Acceptance Audit

**Project:** Planora  
**Phase Audited:** Phase 7 — Voice Assistance (`WP-7A` through `WP-7E`)  
**Audit Type:** Independent, Read-Only Technical & Security Acceptance Audit  
**Audit Date:** 2026-12-19  
**Audit Verdict:** **FAIL** _(Blocking defect `FIND-7-01` in Push-to-Talk pointer/click lifecycle + uncovered pointer handlers; `D-041` preserved fail-closed)_

> [!IMPORTANT]
> **Governance Statement:** This is an independent technical audit report, not Product Owner acceptance. Zero source, test, configuration, dependency, database, `.env*`, or Git changes were made during this audit. Only this audit report was created.

---

## 1. Executive Summary

Independent code inspection, static checks, full test/coverage execution (`59/59` files, `278/278` tests, `87.35%` line coverage), production build verification, and security review confirm that Planora's Phase 7 architecture is cleanly structured, completely browser-native (`₹0` speech cost), strictly respectful of `D-041` (`VERIFIED_FREE_TIER_MODELS = []`), and properly guarded by default (`autoSend: false`, `autoSpeak: false`, explicit mic activation, Phase 6 `pending_actions` confirmation preserved).

However, **Phase 7 is recommended as `FAIL` for Product Owner acceptance** due to one **HIGH-severity blocking defect (`FIND-7-01`)** identified through independent line-by-line inspection and V8 coverage analysis of [src/components/chat/VoiceButton.tsx](../../src/components/chat/VoiceButton.tsx):

- **Push-to-Talk Quick-Click / Mobile-Tap Self-Cancellation (`FIND-7-01`, lines 131–162):** A standard quick pointer click or touchscreen tap (`< 250ms`) on the default `"Speak"` button fires `onPointerDown` (starting recognition and flipping `isMicActive` to `true`), then `onPointerUp` (`elapsed < 250ms`, so `handledByPointerUpRef` remains `false`), and then trailing `onClick` (`handleClick`), which sees `isMicActive === true` and **immediately calls `stopListening()`** in the same click sequence. Moreover, V8 coverage shows lines **`132–148`** and **`154–155`** (`handlePointerDown`, `handlePointerUp`, `handledByPointerUpRef` guard) have **0% test execution coverage** (`VoiceButton.tsx` total lines `76.05%`), because all component tests used synthetic `fireEvent.click()` without pointer events, and Chrome DevTools properly avoided clicking `"Speak"` under the no-mic audit rule.

---

## 2. Audit Scope & Methodology

- **Mode:** Strictly read-only inspection and non-destructive CLI verification (`prettier --check`, `npm run lint`, `npm run typecheck`, `npm run test:coverage`, `npm run build`, `git status`).
- **Artifacts Inspected:**
  - Governance & Specs: `docs/SRS.md` (§4.8, §6.2, §12, §15 `D-031`–`D-037`, `D-041`, `D-044`), `docs/PHASES.md`, `docs/REPO_MEMORY.md`, `docs/PLANORA_PHASE7_IMPLEMENTATION_PLAN.md`, `docs/acceptance/PLANORA_PHASE6_PO_ACCEPTANCE.md`, `README.md`, `eslint.config.mjs`.
  - Phase 7 Implementation & Tests: `src/lib/voice/{types,voice-preferences,speech-recognition,speech-synthesis,use-speech-playback}.ts`, `src/components/chat/VoiceButton.tsx`, `src/components/chat/ChatPanel.tsx`, `src/components/tasks/SettingsView.tsx`, `src/components/tasks/PlanoraWorkspace.tsx`, `src/agent/provider.ts`, `src/services/usage.service.ts`, plus all 9 Phase 7 unit/UI/eval test suites (`tests/unit/voice-*.test.ts`, `tests/unit/speech-*.test.ts`, `tests/ui/*voice*.test.tsx`, `tests/ui/VoiceButton.test.tsx`, `tests/ui/Phase7VoiceUi.test.tsx`, `tests/evals/voice-evals.test.ts`).

---

## 3. Repository Baseline & Git Status

- **Branch / HEAD:** `main` at `cd1ee34` (`feat(phase5): implement conversation persistence, history window, and sidebar UI`)
- **Working Tree:** Pre-existing uncommitted Phase 6 work (`pending_actions`, `tool_call_logs`, `/api/confirmations*`, `/api/traces`, `ConfirmationCard`, `TracePanel`, `agent-evals`, Phase 6 PO acceptance record, Phase 7 plan) plus Phase 7 deliverables (`19` modified tracked files, `33` untracked entries including this new audit report).
- **Phase 7 File Boundary:** Phase 7 changes are isolated to `src/lib/voice/*`, `src/components/chat/VoiceButton.tsx`, voice hooks in `src/components/chat/ChatPanel.tsx`, `Voice Assistant` controls in `src/components/tasks/SettingsView.tsx`, `tests/unit/{voice-types,voice-preferences,speech-recognition,speech-synthesis}.test.ts`, `tests/ui/{voice-preferences.hook,VoiceButton,speech-synthesis.hook,Phase7VoiceUi}.test.tsx`, `tests/evals/voice-evals.test.ts`, `README.md`, `docs/PHASES.md`, `docs/REPO_MEMORY.md`, and `docs/reports/Planora_*_Report.md`. Phase 6 backend/DB schemas (`0007_red_vampiro.sql`), APIs, and `src/agent/provider.ts` (`VERIFIED_FREE_TIER_MODELS = []`) were preserved intact.

---

## 4. Work Package Audit Findings (`WP-7A`–`WP-7E`)

### `WP-7A` — Voice Foundation (`src/lib/voice/types.ts`, `voice-preferences.ts`)

- **PASS:** Supports `en-IN` and `hi-IN`, `push-to-talk` and `continuous`, and enforces `DEFAULT_VOICE_PREFERENCES` (`language: 'en-IN'`, `listeningMode: 'push-to-talk'`, `autoSend: false`, `autoSpeak: false`) frozen cleanly.
- **PASS:** `sanitizeVoicePreferences` and `parseStoredVoicePreferences` safely reject corrupt JSON, array/primitive payloads, unsupported locales (`en-US`, `fr-FR`), unknown modes, and non-boolean strings/numbers without coercion.
- **PASS:** Cached `(cachedRawValue, cachedSnapshot)` guarantees referential stability for React 19 `useSyncExternalStore`; `getServerVoicePreferencesSnapshot` guarantees SSR safety; `subscribeVoicePreferences` handles cross-tab `StorageEvent`; throwing `localStorage` access degrades gracefully; zero mic, Web Speech, AI, or `/api/*` coupling exists (`voice-types.test.ts` `2/2`, `voice-preferences.test.ts` `7/7`, `voice-preferences.hook.test.tsx` `1/1`).

### `WP-7B` — Speech-to-Text (`src/lib/voice/speech-recognition.ts`, `src/components/chat/VoiceButton.tsx`)

- **PASS (Adapter `speech-recognition.ts`):** Detects `SpeechRecognition` / `webkitSpeechRecognition` and `isSecureContext`; `queryMicrophonePermission` never calls `getUserMedia`; `createSpeechRecognitionController` rejects duplicate `start()` calls when active, cleans up `onstart`/`onresult`/`onerror`/`onend` listeners on end/dispose, maps browser errors cleanly (`not-allowed`/`service-not-allowed` -> `PERMISSION_DENIED`, `audio-capture` -> `NO_MICROPHONE`, `no-speech` -> `NO_SPEECH`, `network` -> `NETWORK_UNAVAILABLE`, `aborted` -> `RECOGNITION_ABORTED`), recovers cleanly from errors without remaining stuck in active state (`receivedError = true`), and degrades cleanly on unsupported browsers.
- **FAIL (`VoiceButton.tsx` — `FIND-7-01` & `FIND-7-02`):**
  1. `FIND-7-01` (**HIGH**): `handlePointerDown` (`lines 131–138`) starts listening immediately on pointer press in `push-to-talk` mode, transitioning `recState` to `'requesting_permission'` (`isMicActive = true`). On a normal click/tap (`< 250ms`), `handlePointerUp` (`lines 140–150`) does nothing, and trailing `handleClick` (`lines 152–162`) sees `isMicActive === true && !handledByPointerUpRef.current` and immediately calls `stopListening()`. Neither `VoiceButton.test.tsx` nor `Phase7VoiceUi.test.tsx` exercised `pointerDown`/`pointerUp`, leaving lines `132–148` and `154–155` at `0%` V8 coverage.
  2. `FIND-7-02` (**LOW/MEDIUM**): Primary mic button uses `disabled={!isSupported || disabled}` (`line 205`), which disables the `"Stop listening"` button if `disabled` (`isStreaming` or `isBudgetBlocked`) flips `true` mid-session (though sibling `"Cancel"` at `line 251` remains clickable).

### `WP-7C` — Text-to-Speech (`src/lib/voice/speech-synthesis.ts`, `use-speech-playback.ts`)

- **PASS:** Detects `window.speechSynthesis` and `SpeechSynthesisUtterance`; handles async `voiceschanged` (and legacy `onvoiceschanged`) via `useSyncExternalStore`; supports script-aware locale inference (`inferSpeechLocale` detecting Devanagari `[\u0900-\u097F]` -> `hi-IN`) and fallback order (explicit `preferredVoiceURI` -> exact BCP-47 -> base language -> OS default); sanitizes markdown/code fences (`sanitizeTextForSpeech`); cancels prior speech before starting new speech to prevent duplicate/overlapping audio; filters benign `'interrupted'`/`'canceled'` errors; disposes cleanly on unmount (`speech-synthesis.test.ts` `4/4`, `speech-synthesis.hook.test.tsx` `2/2`).

### `WP-7D` — Chat & Settings Integration (`ChatPanel.tsx`, `SettingsView.tsx`)

- **PASS:** Integrates `VoiceButton` cleanly into `ChatPanel` composer, inserts transcripts via `appendTranscriptToDraft` without deleting manual text, keeps `autoSend: false` and `autoSpeak: false` by default, exposes `en-IN` / `hi-IN`, `Push-to-Talk` / `Continuous Listening`, `Auto-send`, `Auto-speak`, `Playback Voice`, and `Reset voice defaults` in `SettingsView`, cancels TTS on mic start (`onBeforeStartListening`), `Send`, `Stop`, and conversation switch/create, and routes everything through existing `/api/chat` -> `pending_actions` confirmation + `tool_call_logs`.
- **FINDINGS:**
  - `FIND-7-02` (**MEDIUM** race note): `ChatPanel.tsx:347–378` `submitPrompt` guards entry with `isStreaming`, which remains `false` during `await createConversation()` before `sendMessage()` updates `status` to `'submitted'`; rapid final segments when `autoSend: true` in Continuous Listening before a `conversationId` exists can create duplicate initial conversations/requests cleanly preventable via an in-flight ref lock.
  - `FIND-7-03` (**LOW**): Assistant message `Listen` / `Stop audio` button in `ChatPanel.tsx:642` uses `min-h-[28px]` (smaller than `44px` mobile touch target convention).

### `WP-7E` — Evaluations, Verification & Documentation

- **PASS (`voice-evals.test.ts` `22/22`, `agent-evals.test.ts` `32/32`):** Reproducible `100.0%` offline pass rates, accurately scoped and disclaimed as deterministic Web Speech / `MockLanguageModelV4` evaluations rather than acoustic hardware measurements (`Planora_Phase7_Safety_and_Evaluation_Report.md`). One caveat: `VEVAL-07..22` exercise exported helper functions directly rather than DOM pointer interactions, which allowed `FIND-7-01` in `VoiceButton.tsx` to slip past the eval suite.
- **PASS (`README.md`, `PHASES.md`, reports):** Browser matrix, manual Hinglish accuracy caveats, `D-041` status, and unverified hardware limitations are transparently documented without false PO acceptance claims.

---

## 5. Requirements Traceability Matrix

| Requirement / Decision                             | Description                                                           | Audit Status | Notes                                                                                                               |
| -------------------------------------------------- | --------------------------------------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------- |
| `FR-VOICE` Input-1 (`D-033`)                       | Push-to-Talk supported                                                | **FAIL**     | Works for `>= 250ms` hold or keyboard; broken on `< 250ms` mouse click / touch tap (`FIND-7-01`)                    |
| `FR-VOICE` Input-2 (`D-033`)                       | Continuous Listening supported                                        | **PASS**     | Explicit click activation & Stop/Cancel controls verified                                                           |
| `FR-VOICE` Input-3 (`D-034`)                       | Mic access only after explicit permission                             | **PASS**     | Zero mount/load mic or `getUserMedia` calls                                                                         |
| `FR-VOICE` Input-4 (`SRS` §6.2)                    | Configurable `en-IN` and `hi-IN`                                      | **PASS**     | Verified in `VoiceButton`, `SettingsView`, `voice-preferences`                                                      |
| `FR-VOICE` Input-5/6/7 (`D-035`, `D-036`)          | Transcript in input, manual review, `autoSend` default OFF            | **PASS**     | Enforced in code, unit/UI tests, and Chrome Settings check                                                          |
| `FR-VOICE` Output-1..4 (`D-031`, `D-032`, `D-037`) | Optional auto-speak (default OFF), manual Play/Stop, best voice match | **PASS**     | Verified via unit/hook/UI suites & Chrome `Playback Voice` list                                                     |
| `FR-VOICE` Compat                                  | Unsupported browser explanation & text fallback                       | **PASS**     | Verified in `VoiceButton.test.tsx` and `speech-recognition.test.ts`                                                 |
| `FR-SAFE-001`–`005` & Budget                       | `pending_actions` confirmation + ₹20/₹25 cap + `D-041`                | **PASS**     | Verified offline & in `planora_test` PostgreSQL (`confirmations-traces-api.test.ts`)                                |
| `NFR-A11Y-001`                                     | Keyboard, focus, contrast, reduced motion, touch targets              | **PARTIAL**  | Keyboard/`aria-live`/contrast/reduced-motion pass; `ChatPanel.tsx:642` `Listen` button `min-h-[28px]` (`FIND-7-03`) |

---

## 6. Independent Test, Build & Coverage Evidence (Reproduced Directly)

All checks below were executed freshly during this read-only audit with zero code modifications:

| Command                                             | Result            | Exact Observed Output                                                                                                                                                                                                                                                                                                               |
| --------------------------------------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npx.cmd prettier --check <all 22 Phase 7 files>`   | **PASS**          | `All matched files use Prettier code style!`                                                                                                                                                                                                                                                                                        |
| `npm.cmd run lint`                                  | **PASS**          | `0` ESLint errors, `0` warnings                                                                                                                                                                                                                                                                                                     |
| `npm.cmd run typecheck`                             | **PASS**          | `tsc --noEmit` `0` errors                                                                                                                                                                                                                                                                                                           |
| `npm.cmd run test:coverage`                         | **PASS**          | **59/59 test files passed**, **278/278 tests passed** (`0` failed, `0` skipped); Lines **`87.35%`** (`>= 80%`), Statements `87.18%`, Functions `85.41%`, Branches `77.12%`; `lib/voice/` **`87.06%`** lines, `ChatPanel.tsx` `85%`, `SettingsView.tsx` `91.3%`, **`VoiceButton.tsx` `76.05%` lines (uncovered `132–148, 154–155`)** |
| `[VOICE_EVALS]` (`tests/evals/voice-evals.test.ts`) | **PASS (Mocked)** | `22/22 passed (100.0%)`                                                                                                                                                                                                                                                                                                             |
| `[EVALS]` (`tests/evals/agent-evals.test.ts`)       | **PASS (Mocked)** | `32/32 passed (100.0%)`                                                                                                                                                                                                                                                                                                             |
| `npm.cmd run build`                                 | **PASS**          | Next.js `16.5.2` Turbopack compiled in `1474ms`, TypeScript `3.1s`, `19` routes                                                                                                                                                                                                                                                     |

**Note on Reported Chrome DevTools Audit (`55` requests OK, `0` console/hydration errors):** Not re-run during this audit; reviewed directly from prior session artifact evidence and corroborated structurally against `SettingsView.tsx` & `PlanoraWorkspace.tsx`.

---

## 7. Security & Cost Audit

- **`D-041` Fail-Closed:** Confirmed `VERIFIED_FREE_TIER_MODELS = []` in [src/agent/provider.ts](../../src/agent/provider.ts#L52) is untouched. Zero live or paid Gemini calls occurred.
- **₹25 Budget & Disclaimer:** `MODEL_PRICING_USD_PER_1M` and `USAGE_BUDGET_DISCLAIMER` remain intact in [src/services/usage.service.ts](../../src/services/usage.service.ts); `ChatPanel` disables `VoiceButton` and submission when `isBudgetBlocked` (`spentInr >= ₹25`); browser Web Speech incurs `₹0` external API cost.
- **Privacy & Confirmation Gate:** No background listening; `autoSend` and `autoSpeak` default to `false`; spoken `deleteTask` creates a `pending_actions` row and cannot bypass ConfirmationCard click; server-side `userId` isolation and Drizzle queries remain unchanged; zero `.env*` secrets accessed.

---

## 8. Responsive & Accessibility Audit (Including `1024px` Badge Finding)

- **`1440×900`, `768×900`, `360×800`:** `VoiceButton` uses `min-h-[44px] sm:min-h-[36px]`, `flex-wrap`, `aria-pressed`, `Escape` abort, `aria-live="polite"`, and `motion-safe:animate-pulse` (`prefers-reduced-motion` compliant); `SettingsView` Voice Assistant controls use `sm:grid-cols-2`, `>= 44px`/`60px`/`72px` interactive containers, and explicit `fieldset`/`legend`/labels.
- **`1024×800` Theme Card `"Active"` Badge Investigation (`PlanoraWorkspace.tsx:1216`, `SettingsView.tsx:87`):** Confirmed exact layout math: at `1024px`, `PlanoraWorkspace` displays the `228px` sidebar + `64px` padding + `24px` gap + `340px` `ChatPanel`, leaving `368px` outer (`320px` inner) width for `SettingsView`. The pre-existing `Theme Mode` grid uses `md:grid-cols-3`, squeezing each of the 3 theme cards to ~`98.6px` outer (`~66.6px` inner), pushing `"Active"` flush against the `"System"` card's right edge. Phase 7's `Voice Assistant` sections use `sm:grid-cols-2`, leaving ample width (~`154px` per card) without crowding.

---

## 9. Defect Register

| ID            | Severity          | Requirement / Area                                   | Location                                                                                                                                           | Evidence & Impact                                                                                                                                                                                                                                                                                                                                         | Recommended Remediation                                                                                                                                                                                                                                                                            | Blocks Acceptance?       |
| ------------- | ----------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| **FIND-7-01** | **HIGH**          | `FR-VOICE` Input-1 (`D-033` Push-to-Talk)            | [VoiceButton.tsx](../../src/components/chat/VoiceButton.tsx#L131-L162)                                                                             | `pointerdown` starts recognition (`isMicActive = true`), `< 250ms` `pointerup` leaves `handledByPointerUpRef = false`, and trailing `click` sees `isMicActive === true` and immediately calls `stopListening()`. Normal mouse click / touch tap cancels Push-to-Talk in the same click. V8 coverage shows lines `132–148, 154–155` are `0%` covered.      | Track `startedOnPointerDownRef` on `pointerdown` so a `< 250ms` tap ignores the immediately following `click` without calling `stopListening()`, while a second click (or `>= 250ms` hold release) stops cleanly; add `fireEvent.pointerDown` + `pointerUp` + `click` tests for both tap and hold. | **YES**                  |
| **FIND-7-02** | **MEDIUM**        | `FR-VOICE` / Chat Continuous Auto-Send & Active Stop | [ChatPanel.tsx](../../src/components/chat/ChatPanel.tsx#L347-L378), [VoiceButton.tsx](../../src/components/chat/VoiceButton.tsx#L205)              | (1) When `autoSend: true` in Continuous mode and no `activeConversationId` exists, `isStreaming` stays `false` while `await createConversation()` runs, allowing rapid consecutive transcripts to spawn duplicate conversations/submissions. (2) If `disabled` flips `true` mid-listening, `"Stop listening"` disables (only `"Cancel"` remains enabled). | Guard `submitPrompt` with an in-flight `isSubmittingRef`, and disable primary mic button via `!isSupported                                                                                                                                                                                         |                          | (!isMicActive && disabled)`. | No (harden before release) |
| **FIND-7-03** | **LOW**           | `NFR-A11Y-001` Touch Target                          | [ChatPanel.tsx](../../src/components/chat/ChatPanel.tsx#L642)                                                                                      | Per-message `"Listen"` / `"Stop audio"` pill uses `min-h-[28px]`, below `44px` mobile touch target size (`VoiceButton` uses `min-h-[44px] sm:min-h-[36px]`).                                                                                                                                                                                              | Increase to `min-h-[40px] sm:min-h-[28px]` or `min-h-[44px] sm:min-h-[32px]`.                                                                                                                                                                                                                      | No                       |
| **FIND-7-04** | **LOW**           | Pre-existing `1024px` `Theme Mode` Grid              | [SettingsView.tsx](../../src/components/tasks/SettingsView.tsx#L87), [PlanoraWorkspace.tsx](../../src/components/tasks/PlanoraWorkspace.tsx#L1216) | At `1024px` 3-column split, `"Theme Mode"` `md:grid-cols-3` cards narrow to ~`99px` width, crowding `"System"` / `"Active"`. Pre-existing Phase 1/4 layout artifact; Phase 7 `Voice Assistant` (`sm:grid-cols-2`) fits cleanly.                                                                                                                           | Change `Theme Mode` grid to `grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3` or `sm:grid-cols-2 xl:grid-cols-3` in post-7 polish.                                                                                                                                                        | No                       |
| **FIND-7-05** | **INFORMATIONAL** | `D-041` Open Dependency                              | [provider.ts](../../src/agent/provider.ts#L52)                                                                                                     | `VERIFIED_FREE_TIER_MODELS = []` correctly remains empty and fail-closed.                                                                                                                                                                                                                                                                                 | Resolve separately when Product Owner authorizes verified Google AI Studio Free-Tier model IDs.                                                                                                                                                                                                    | No (required constraint) |
| **FIND-7-06** | **INFORMATIONAL** | Real Hardware Audio Verification                     | Chrome/Edge Mic & Speakers                                                                                                                         | Real mic permission prompt, noisy-room `en-IN`/`hi-IN`/Hinglish recognition accuracy, and speaker TTS audibility cannot be verified in automated DevTools harnesses.                                                                                                                                                                                      | Run manual desktop Chrome/Edge + Android Chrome smoke session per `README.md` once `FIND-7-01` is fixed.                                                                                                                                                                                           | Tracked open limitation  |

---

## 10. Explicitly Unverified Capabilities

1. **Deterministic Mocked vs Real Verification:** All `22/22` voice evals and `32/32` agent evals used deterministic Web Speech stubs and `MockLanguageModelV4` — **not** real acoustic audio or live LLM inference.
2. **NOT VERIFIED:** Real microphone hardware capture (`SpeechRecognition` click-and-speak accuracy for English, Hindi, Hinglish).
3. **NOT VERIFIED:** Physical speaker audio playback quality (`window.speechSynthesis` OS voice audibility).
4. **NOT VERIFIED (`D-041` OPEN):** End-to-end live Gemini voice-to-agent round-trips (`autoSend` submission + `autoSpeak` real reply).

---

## 11. Independent Audit Verdict

### Verdict: **C. FAIL**

Core architecture, Web Speech isolation, TTS lifecycle, `SettingsView` persistence, `D-041` fail-closed safety, ₹25 budget guards, and `pending_actions` preservation are well implemented. However, **`FIND-7-01` (HIGH)** breaks standard single-click / mobile-tap Push-to-Talk interaction (`pointerdown` + `< 250ms` `pointerup` + `click` self-cancellation) on the primary `"Speak"` control and left `VoiceButton.tsx` pointer handlers (`lines 132–148, 154–155`) completely uncovered by tests (`76.05%` lines).

---

## 12. Recommended Next Actions (Pending Product Owner Instruction)

1. Upon Product Owner authorization, fix **FIND-7-01** in [VoiceButton.tsx](../../src/components/chat/VoiceButton.tsx) (and optionally **FIND-7-02** / **FIND-7-03**), add `pointerDown -> pointerUp -> click` DOM tests (`< 250ms` tap and `>= 250ms` hold) covering `100%` of Push-to-Talk branches, and re-run `lint`, `typecheck`, `test:coverage`, and `build`.
2. Perform a brief manual Chrome/Edge hardware microphone smoke check on `Speak` (`en-IN` Hinglish + `hi-IN` Hindi) and `"Listen"` playback per `README.md`.
3. Re-submit Phase 7 for Product Owner acceptance review prior to Phase 8 or Git commits.
