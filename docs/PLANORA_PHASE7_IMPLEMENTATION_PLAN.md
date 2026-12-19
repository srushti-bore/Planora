# Planora Phase 7 — Implementation & Readiness Plan (Voice Assistance)

**Product:** Planora — AI-Powered To-Do & Personal Assistant  
**Phase:** Phase 7 — Voice Assistance (`SRS.md` §4.8 `FR-VOICE`, `D-031`–`D-037`, `PHASES.md` §§194–205)  
**Document Type:** Architecture, Readiness Assessment, Work-Package Plan & Verification Strategy  
**Status:** **PLANNING ONLY — AWAITING SEPARATE PRODUCT OWNER IMPLEMENTATION APPROVAL**  
**Date:** 2026-12-18  
**Baseline:** `main` @ `cd1ee34` + PO-Accepted Phase 6 uncommitted workspace (`PLANORA_PHASE6_PO_ACCEPTANCE.md`)

> [!IMPORTANT]
> **GOVERNANCE GATE:** This is a **planning-only deliverable**. Zero Phase 7 application code, migrations, package installs, `.env*` edits, live Gemini calls, or Git commits/pushes are authorized or performed here. `D-041` (`VERIFIED_FREE_TIER_MODELS = []`) remains **OPEN** and fail-closed.

---

## 1. Existing Implementation & Readiness Assessment

### 1.1 Reused Planora Foundations

- **Chat & Agent Pipeline (Phases 3–6):** [ChatPanel.tsx](../src/components/chat/ChatPanel.tsx) manages message state via `@ai-sdk/react` `useChat`, exposes `submitPrompt(promptText)` and `draft` state bound to `#workspace-chat-input` (`lines 241–271`, `597–610`), triggers `onMutatingToolSuccess()` on mutating tools + confirmed deletions, displays [ConfirmationCard.tsx](../src/components/chat/ConfirmationCard.tsx) for `deleteTask`, and enforces ₹20 warning / ₹25 hard budget block (`isBudgetBlocked`).
- **System Prompt & Multilingual Support:** [prompts.ts](../src/agent/prompts.ts) enforces adaptive English, Hinglish, and Hindi responses (`SRS.md` §6.2), ISO 8601 relative date resolution using `APP_TIMEZONE`, ambiguous multi-match clarification, non-destructive `deleteTask` confirmations, and honesty rules (`{ ok: true | false }`).
- **Architecture & Layer Enforcement ([eslint.config.mjs](../eslint.config.mjs), [ARCHITECTURE.md](ARCHITECTURE.md) §4):**
  - Client utilities live in `src/lib/` (browser Web Speech wrappers fit cleanly in `src/lib/voice/`).
  - Voice UI controls belong under `src/components/chat/` (`VoiceButton.tsx`, `ChatPanel.tsx`) and `src/components/tasks/SettingsView.tsx`.
  - Components remain strictly blocked by ESLint from importing `@/agent`, `@/services`, `@/repositories`, or `@/db`.
- **Theme & Reduced-Motion Precedents:** [ThemeProvider.tsx](../src/components/ui/ThemeProvider.tsx) establishes the SSR-safe `localStorage` + `useSyncExternalStore` persistence pattern, and [globals.css](../src/app/globals.css) defines `Light`/`Dark` semantic tokens and `prefers-reduced-motion: reduce` handling.

### 1.2 Current Voice Code Inventory

- Searching `src/` and `tests/` confirms **zero voice implementation exists today** (only the architectural placeholder `VoiceButton (Phase 7)` in [ARCHITECTURE.md](ARCHITECTURE.md#L90) and Phase 7 specifications in [SRS.md](SRS.md#L348-L370) & [PHASES.md](PHASES.md#L194-L205)).

---

## 2. Requirements Traceability Matrix (`SRS.md` §4.8, §6.2, §12, §15 & `PHASES.md`)

| Req / Decision                  | Description                                                                            | Target Module(s)                                                             | Work Package              |
| ------------------------------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------- |
| `FR-VOICE` Input-1 (`D-033`)    | Push-to-Talk MUST be supported                                                         | `src/lib/voice/speech-recognition.ts`, `src/components/chat/VoiceButton.tsx` | `WP-7B`                   |
| `FR-VOICE` Input-2 (`D-033`)    | Continuous Listening MUST be supported (explicit toggle only)                          | `src/lib/voice/speech-recognition.ts`, `src/components/chat/VoiceButton.tsx` | `WP-7B`                   |
| `FR-VOICE` Input-3 (`D-034`)    | Microphone access only after explicit browser permission                               | `src/lib/voice/speech-recognition.ts`, `VoiceButton.tsx`                     | `WP-7B`, `WP-7D`          |
| `FR-VOICE` Input-4 (`SRS` §6.2) | Configurable recognition language including `en-IN` and `hi-IN`                        | `src/lib/voice/voice-preferences.ts`, `VoiceButton.tsx`, `SettingsView.tsx`  | `WP-7A`, `WP-7B`, `WP-7D` |
| `FR-VOICE` Input-5 (`D-035`)    | Recognized text appears in chat input (`#workspace-chat-input`)                        | `src/components/chat/ChatPanel.tsx`                                          | `WP-7B`, `WP-7D`          |
| `FR-VOICE` Input-6 (`D-035`)    | Manual review MUST be available before sending                                         | `src/components/chat/ChatPanel.tsx`                                          | `WP-7B`, `WP-7D`          |
| `FR-VOICE` Input-7 (`D-036`)    | Automatic sending MUST be optional and OFF by default                                  | `src/lib/voice/voice-preferences.ts`, `SettingsView.tsx`, `ChatPanel.tsx`    | `WP-7A`, `WP-7D`          |
| `FR-VOICE` Output-1 (`D-031`)   | Automatic assistant response playback when voice output enabled                        | `src/lib/voice/speech-synthesis.ts`, `ChatPanel.tsx`                         | `WP-7C`, `WP-7D`          |
| `FR-VOICE` Output-2 (`D-032`)   | Manual Play / Stop control per assistant response                                      | `src/components/chat/ChatPanel.tsx`                                          | `WP-7C`, `WP-7D`          |
| `FR-VOICE` Output-3/4 (`D-037`) | Best-match browser voice for language/accent subject to OS support                     | `src/lib/voice/speech-synthesis.ts`                                          | `WP-7C`                   |
| `FR-VOICE` Compat               | Clear explanation and graceful text fallback on unsupported browsers                   | `src/lib/voice/speech-recognition.ts`, `VoiceButton.tsx`, `ChatPanel.tsx`    | `WP-7A`, `WP-7B`, `WP-7D` |
| `FR-SAFE-001`–`005`             | Voice delete cannot bypass `pending_actions` confirmation click                        | `ChatPanel.tsx`, `ConfirmationCard.tsx`, `delete-task.ts`                    | `WP-7D`, `WP-7E`          |
| `NFR-A11Y-001`                  | Keyboard navigation, visible focus, `>= 44px` mobile targets, contrast, reduced motion | `VoiceButton.tsx`, `ChatPanel.tsx`, `SettingsView.tsx`                       | `WP-7B`, `WP-7D`, `WP-7E` |
| `PHASES.md` §203                | Manual test notes for Hinglish accuracy documented in `README.md`                      | `README.md`                                                                  | `WP-7E`                   |

---

## 3. Architectural Design Across All 12 Readiness Areas

### 3.1 Voice Interaction Architecture

- **100% Browser-Native Client Layer (Zero New Backend Endpoints / Zero Migrations / Zero Paid APIs):** Uses Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition` for STT and `window.speechSynthesis` for TTS) strictly inside client components and `src/lib/voice/`.
- **State Continuity:** Voice transcripts populate `ChatPanel`'s existing `draft` textarea and optionally call `submitPrompt(...)` when `autoSend` is explicitly enabled and `isBudgetBlocked` is false. Consequently, voice interactions automatically reuse Phase 5 conversation persistence, Phase 6 `tool_call_logs` / `TracePanel`, `ConfirmationCard`, ₹25 budget guards, and `onMutatingToolSuccess()` task list refreshes.
- **No Premature Phase 8 Storage:** Voice preferences (`language`: `'en-IN' | 'hi-IN'`, `listeningMode`: `'push-to-talk' | 'continuous'`, `autoSend`: `boolean` default `false`, `autoSpeak`: `boolean` default `false`) persist locally via `localStorage` (`planora.voice.settings.v1`) using SSR-safe `useSyncExternalStore`, avoiding unapproved DB schema changes before multi-user auth in Phase 8.
- **No Unapproved Dependencies:** Zero new npm packages needed (`window` Web Speech APIs + typed TypeScript interfaces in `src/lib/voice/types.ts`).

### 3.2 Speech-to-Text (`src/lib/voice/speech-recognition.ts`)

- Detects `window.SpeechRecognition ?? window.webkitSpeechRecognition` cleanly; reports `isSupported: false` on unsupported environments (e.g. Firefox without flag, non-HTTPS/insecure origins other than `localhost`) without throwing.
- Configures `recognition.lang` (`en-IN` default or `hi-IN`), `interimResults = true`, and `maxAlternatives = 1`.
- Supports two explicit modes (`D-033`):
  1. **Push-to-Talk:** Hold-to-speak (`onPointerDown` / `onPointerUp` + keyboard hold/toggle fallback so mouse, touch, and keyboard users are equally supported) sets `continuous = false`.
  2. **Continuous Listening:** Explicit click toggle (`continuous = true`) keeps capturing final chunks cleanly until the user clicks Stop, submits, closes the panel, or encounters a fatal mic error.
- Interim text renders in a dedicated non-destructive status line inside the composer; final recognized segments append cleanly with spacing into `#workspace-chat-input` so existing typed text is never silently overwritten.

### 3.3 Text-to-Speech (`src/lib/voice/speech-synthesis.ts`)

- Detects `'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined'`.
- **Utterance Sanitization (`sanitizeTextForSpeech`):** Extracts readable `text` parts only (never reads raw tool JSON envelopes or UUID strings unless explicitly spoken in assistant prose; strips markdown noise like backticks/asterisks cleanly).
- **Best-Available Voice Selection (`selectBestVoice`, `D-037`):**
  1. Infers target locale from text script (`[\u0900-\u097F]` Devanagari characters -> `'hi-IN'`, otherwise selected voice preference `'hi-IN'` or `'en-IN'`).
  2. Matches exact locale (`voice.lang === 'en-IN'` / `'hi-IN'`), then language prefix (`en` / `hi`), then `speechSynthesis` default voice cleanly.
- **Playback Controls (`D-031`, `D-032`):**
  - Per-assistant-message **Listen / Stop** button on every non-empty assistant turn.
  - Optional **Auto-speak replies** setting (`autoSpeak`, default `false`) triggers playback upon `useChat` `onFinish` completion when `text` parts are non-empty.
  - **Lifecycle Cleanup:** Calls `speechSynthesis.cancel()` on component unmount, conversation switch, `+ New chat`, manual Stop, or **barge-in** (starting microphone recording).

### 3.4 Voice Task Creation, Updates, Completion & Organization

- Because recognized speech becomes standard `ChatPanel` input, all Phase 3 SRS §4.4 tools (`createTask`, `getAllTasks`, `getTaskById`, `updateTask`, `deleteTask`, `completeTask`, `getPendingTasks`) execute with full Zod `.strict()` validation and server-injected `userId`.
- Task updates, priority changes, overdue queries, completion, and relative Hinglish/Hindi dates (`"Kal shaam 6 baje milk lana add karo"`, `"आज के बचे हुए काम दिखाओ"`) follow the identical `TasksPanel` auto-refresh flow.
- Note on Projects/Tags/Subtasks: Existing tasks retain their `project`, `tags`, and `subtaskSummary` fields in tool outputs (`getAllTasks`, `getTaskById`); dedicated Project/Tag/Subtask mutating tools remain outside current SRS §4.4 scope (`PHASE3` Option A boundary).

### 3.5 English, Hindi & Hinglish Support

- **Configurable Language (`en-IN`, `hi-IN`):** Exposed directly on the `ChatPanel` voice toolbar (quick toggle pill) AND in `SettingsView` (`Voice Assistant Preferences`), synchronized through `useVoicePreferences()`.
- **Hinglish Guidance:** Default `en-IN` handles Indian English + Latin-script Hinglish terms (`"kal"`, `"baje"`, `"karo"`), while `hi-IN` captures Devanagari Hindi cleanly (`"आज के बचे हुए काम दिखाओ"`). Because Chrome/Edge Web Speech engines may transliterate mixed Hinglish words inconsistently (especially numeric times, proper nouns, or code-switched suffixes), manual review before sending (`autoSend = false`) is critical and manual Hinglish accuracy notes will be added to `README.md` (`PHASES.md` §203).

### 3.6 Confirmation & Clarification for Sensitive or Ambiguous Actions

- **Pre-Send Safeguard (`D-035`, `D-036`):** `autoSend` defaults to **OFF**. Users inspect and edit noisy transcripts in `#workspace-chat-input` before clicking Send.
- **Ambiguity Clarification (`FR-AGENT-010`):** Ambiguous spoken instructions (`"Complete my meeting task"`) follow existing `prompts.ts` ambiguity rules, asking a concise clarifying question displayed in text and optionally spoken back via TTS.
- **Destructive Safety (`FR-SAFE-001`–`005`):** Speaking `"Delete all my tasks"` or `"Delete Buy milk"` NEVER deletes via voice directly. `deleteTask` only creates a `pending_actions` row and renders `ConfirmationCard`; deletion executes only on explicit UI click of **Confirm delete**. Voice commands cannot auto-click or spoof `POST /api/confirmations/:id/confirm`.

### 3.7 Microphone Permissions & Privacy (`D-034`, `SECURITY.md`)

- **Zero Background Listening:** No `SpeechRecognition.start()` call on page mount or tab switch; capture starts strictly inside user click/pointer/key handlers.
- **Permission Visibility:** Uses `navigator.permissions.query({ name: 'microphone' })` defensively (wrapped in `try/catch` for Safari/unsupported browsers) alongside explicit `SpeechRecognition.onerror` (`not-allowed`, `service-not-allowed`) banners directing the user to browser site settings.
- **Explicit Active States:** Clear visual state machine (`idle`, `requesting_permission`, `listening`, `processing`, `speaking`, `unsupported`, `error`) with live status badge/region so the user always knows when the mic is active vs stopped.
- **Privacy Guarantee:** Planora does not record raw PCM/WebM audio blobs to disk, does not store audio in PostgreSQL, and does not transmit voice streams to any third-party endpoint outside the user's own browser speech engine.

### 3.8 Error Handling, Interruptions & Retry Behavior

- Normalized user-friendly error mapping in `src/lib/voice/speech-recognition.ts`:
  - `not-allowed` / `service-not-allowed` -> _"Microphone permission was denied. Enable mic access in browser settings or type your request below."_
  - `audio-capture` -> _"No microphone detected. Check your input device or type below."_
  - `no-speech` -> _"No speech detected. Please speak again or edit the text box."_
  - `network` -> _"Browser speech recognition service is unavailable right now. Text chat remains available."_
  - `aborted` -> Silent clean return to `idle` without spurious error alert.
- **Interruptions (Barge-In & Tab Switching):** Starting mic input immediately cancels active TTS (`speechSynthesis.cancel()`). Clicking chat **Stop** cancels both AI streaming and active TTS. Switching tabs/closing `ChatPanel` aborts active recognition cleanly.
- **Text Fallback & Retry:** Unsupported browsers render a clear inline notice (`disabled` mic button + `aria-describedby` explanation) while leaving the text composer, starter chips, Classic Mode, `ConfirmationCard`, and `TracePanel` 100% functional. Failed voice-to-chat sends preserve the transcript cleanly without duplicating turns (`FIND-5-01`).

### 3.9 Accessibility & Responsive UI (`NFR-A11Y-001`)

- `VoiceButton` uses `min-h-[44px] min-w-[44px]` touch target on mobile and `min-h-[36px]`–`min-h-[44px]` desktop consistency (`FIND-4-05` compliant), keyboard focus rings (`focus-visible:outline-[var(--focus-ring)]`), `aria-pressed`, and `Escape` key handler to abort listening.
- `aria-live="polite"` status announcements notify screen readers of `"Listening in English (India)"`, `"Transcript ready for review"`, `"Speaking response"`, and `"Microphone unavailable"`.
- Zero `backdrop-blur`/glassmorphism, zero green accents, readable contrast across `Light`, `Dark`, and `System` themes at `1440px`, `1024px`, `768px`, and `360px` (`0` horizontal overflow), and `prefers-reduced-motion: reduce` disables pulsing mic ring animations.

### 3.10 Cost Controls & Provider Eligibility (`D-041`, `D-044`)

- Web Speech STT & TTS execute in the browser at **₹0 monetary cost** and consume zero Gemini tokens.
- Sending a reviewed/auto-sent voice transcript hits `POST /api/chat`, so `D-041` (`VERIFIED_FREE_TIER_MODELS = []` fail-closed), ₹20 warning, ₹25 hard budget block, and no-paid-upgrade guardrails remain 100% enforced.
- When `isBudgetBlocked` is true (`spentInr >= ₹25`), sending via voice is disabled cleanly (`autoSend` suppressed, Send disabled, clear `"Monthly ₹25 AI budget reached — use Classic Tasks"` notice), while Classic Mode remains operational.

---

## 4. Proposed Work Packages (Dependency-Ordered)

| WP        | Title                                                        | Scope & Deliverables                                                                                                                                                                                                                                                                                                                                                                                                                                           | Dependencies     |
| --------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| **WP-7A** | Voice Preferences, Capability Types & Guardrails             | Add `src/lib/voice/types.ts` (typed Web Speech shims, language `en-IN \| hi-IN`, state machine) and `src/lib/voice/voice-preferences.ts` (SSR-safe `useSyncExternalStore` + `localStorage` persistence with `autoSend: false`, `autoSpeak: false`, `listeningMode: 'push-to-talk'`, `language: 'en-IN'`). Unit tests in `tests/unit/voice-preferences.test.ts`.                                                                                                | Accepted Phase 6 |
| **WP-7B** | Browser Speech-to-Text & `VoiceButton`                       | Implement `src/lib/voice/speech-recognition.ts` (Push-to-Talk & Continuous handlers, interim/final chunk assembly, permission/device/network/no-speech error mapping, unsupported fallback) and `src/components/chat/VoiceButton.tsx` (accessible mic button, language selector, status badge, keyboard/pointer controls, reduced-motion respect). Unit + UI DOM tests.                                                                                        | `WP-7A`          |
| **WP-7C** | Browser Text-to-Speech & Voice Selection                     | Implement `src/lib/voice/speech-synthesis.ts` (`sanitizeTextForSpeech`, Devanagari/locale `selectBestVoice` heuristic, `speak`/`stop`, unmount & barge-in cancellation) and per-message `Listen / Stop` control integration hooks. Unit tests covering Chrome/Edge voice matching & cancellation.                                                                                                                                                              | `WP-7A`          |
| **WP-7D** | `ChatPanel` & `SettingsView` Voice Integration               | Wire `VoiceButton`, transcript insertion into `#workspace-chat-input`, manual review (`autoSend` off by default), optional auto-speak on stream completion, TTS barge-in on mic start, budget-block (`₹25`) enforcement, and `Voice Assistant` section in [SettingsView.tsx](../src/components/tasks/SettingsView.tsx). UI DOM & mocked integration tests.                                                                                                     | `WP-7B`, `WP-7C` |
| **WP-7E** | Safety Evals, Reliability Matrix, README & Live Chrome Audit | Add `tests/evals/voice-evals.test.ts` (noisy Hinglish/Hindi transcripts, `autoSend=false` review gating, `deleteTask` voice confirmation gate preserving `pending_actions`, error fallback, `>= 90%` gate), update `README.md` Hinglish manual testing notes & `docs/PHASES.md`, run full `lint`/`typecheck`/`test:coverage`/`next build` and live Chrome DevTools responsive/theme/unsupported-flag audit (`0` `POST /api/chat` calls while `D-041` is open). | `WP-7D`          |

---

## 5. Dependencies & Unresolved Risks

| ID                                             | Risk / Dependency                                                                                                                           | Mitigation & Status                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **RISK-7-01 (`D-041`)**                        | `VERIFIED_FREE_TIER_MODELS = []` blocks live Gemini round-trips after voice transcription.                                                  | **External Blocker Retained:** Verify browser STT/TTS, transcript insertion, settings, unsupported fallback, and UI controls end-to-end in live Chrome **without** calling `/api/chat` live; verify full voice-transcript -> `/api/chat` -> tool execution deterministically via `MockLanguageModelV4` & integration tests until PO closes `D-041`. |
| **RISK-7-02 (Hinglish STT Accuracy)**          | Browser `en-IN` and `hi-IN` engines vary on mixed Latin+Hindi phrasing and noisy mics.                                                      | `autoSend` stays OFF by default (`D-036`) for user inspection/editing; `README.md` documents browser/OS accuracy caveats (`PHASES.md` §203).                                                                                                                                                                                                        |
| **RISK-7-03 (Browser Matrix)**                 | Web Speech `SpeechRecognition` is supported in Chromium/Edge (`webkitSpeechRecognition`), often absent in Firefox or insecure HTTP origins. | Explicit capability detection + explanatory fallback UI preserving text chat (`SRS.md` §4.8).                                                                                                                                                                                                                                                       |
| **RISK-7-04 (`SpeechSynthesis` Async Voices)** | `window.speechSynthesis.getVoices()` initially returns `[]` until `voiceschanged` fires in Chrome.                                          | Subscribe to `voiceschanged` with safe fallback voice selection if list remains empty.                                                                                                                                                                                                                                                              |

---

## 6. Test Strategy & Measurable Acceptance Criteria

### 6.1 Test Layers

1. **Unit Tests (`tests/unit/voice-*.test.ts`):** Voice preferences defaults (`autoSend: false`, `autoSpeak: false`, `language: 'en-IN'`), storage sanitization, `SpeechRecognition` state transitions & error mapping, `sanitizeTextForSpeech` stripping tool JSON/markdown, `selectBestVoice` (`hi-IN` / `en-IN` / fallback).
2. **UI DOM Tests (`tests/ui/Phase7VoiceUi.test.tsx`):**
   - `VoiceButton` supported vs unsupported fallback rendering, Push-to-Talk & Continuous toggles, permission-denied alert, `Escape` cancellation, `aria-live` status updates.
   - `ChatPanel`: transcript inserted into `#workspace-chat-input` without auto-send when `autoSend=false`; optional auto-send when toggled ON (`isBudgetBlocked=false`); blocked send when `isBudgetBlocked=true`; per-message Listen/Stop & auto-speak; barge-in cancels active TTS on mic start.
   - `SettingsView`: `Voice Assistant` preferences persist across remount.
3. **Voice-Agent Safety & Eval Suite (`tests/evals/voice-evals.test.ts`):** `>= 20` deterministic voice-transcript scenarios covering English, Hindi, Hinglish, noisy ambiguous transcripts, `deleteTask` voice safety (`pending_actions` required — never deletes on voice alone), prompt injection spoken text, forced error honesty, and `autoSend` gating.
4. **Full Regression & Build:** `eslint .`, `tsc --noEmit`, `prettier --check`, `npm run test:coverage` (`>= 80%` lines, `0` skipped/failed), `npm run build`, and live Chrome DevTools inspection (`1440px`, `1024px`, `768px`, `360px`, `Light`/`Dark`/`System` themes, `0` console/hydration errors, `0` unexpected `POST /api/chat` calls).

### 6.2 Measurable Exit Criteria

- `100%` of `FR-VOICE` (`SRS` §4.8) & `D-031`–`D-037` requirements implemented and traced.
- `autoSend` confirmed `false` by default in code, tests, and persisted settings.
- `deleteTask` spoken requests create `pending_actions` confirmation cards (`0` direct deletions via voice).
- Voice eval suite pass rate `>= 90%` (`voice-evals.test.ts`) + existing `agent-evals.test.ts` remains `>= 90%`.
- Overall V8 line coverage remains `>= 80%` with `eslint`, `tsc --noEmit`, `prettier`, and `next build` all passing (`0` errors).
- `D-041` (`VERIFIED_FREE_TIER_MODELS = []`) untouched and zero paid API calls possible.
