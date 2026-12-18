# Planora — Phase 4 Implementation & Verification Report

## Chat Panel & Natural-Language CRUD

**Date:** 2026-12-18  
**Phase:** Phase 4 — Chat Panel & Natural-Language CRUD (`FR-UI-008`, `FR-CHAT-001`–`003`, `006`, `FR-AGENT-009`)  
**Status:** IMPLEMENTED & VERIFIED OFFLINE/UI/BROWSER — SUBMITTED FOR PRODUCT OWNER REVIEW (`D-041` REMAINS OPEN)  
**Predecessor Commit:** `e515c5b` (`main`, Phase 3 PO Accepted with Open Items)  
**Working Tree:** Uncommitted Phase 4 changes (per governance rules; no commits or pushes made)

---

## 1. Executive Summary

Phase 4 connects the validated seven-tool Phase 3 task execution engine to the streaming `POST /api/chat` backend and integrates a responsive `ChatPanel` directly alongside the existing `/` Classic Tasks workspace:

- **Streaming Tool Loop (`src/agent/run-chat.ts`):** Attached server-injected `AgentContext`, all seven Phase 3 task tools (`buildTaskTools(context)`), tool-enabled `buildAgentSystemPrompt()`, `stopWhen: stepCountIs(maxSteps)`, `D-015` mutating-tool fallback guard (`hasEmittedOutput: () => mutatingToolExecuted`), multi-step `streamResult.totalUsage` accounting, and `toUIMessageStream({ stream, tools })` while preserving ₹25 budget reservation/finalization and `data-model-fallback` / `data-budget-warning` stream chunks.
- **Task Chat UI (`ChatPanel.tsx` & `ToolCallCard.tsx`):** Built reusable streaming chat and tool-call cards using `@ai-sdk/react` `useChat` and AI SDK `isToolUIPart`/`getToolName` helpers. Supports English, Hinglish, and Hindi starter prompts and replies, Stop/Retry controls, sanitized error/fallback/budget banners, safe JSX text rendering (no `dangerouslySetInnerHTML`), `deleteTask` `confirmation_required` state display, and deduplicated `onMutatingToolSuccess` automatic task revalidation (`revalidateAll`).
- **Split & Mobile Tab Workspace (`PlanoraWorkspace.tsx`):** Integrated desktop side-by-side split (`TasksPanel` left + sticky `ChatPanel` right at `>= lg`, `1024px–1440px`) and mobile/tablet two-tab switcher (`Tasks` / `AI Chat` at `< lg`, `360px–768px`), preserving the Atmospheric Hero, all Classic views, Light/Dark themes, and `/chat-test`.
- **Provider Gate (`D-041`):** Preserved fail-closed `VERIFIED_FREE_TIER_MODELS = []` in `src/agent/provider.ts`. Zero paid calls and zero live Gemini requests were made.

---

## 2. Requirements Traceability Matrix

| Requirement / Checklist Item                                                                           | Implementation                                                                                               | Verification Evidence                                                                                                                   | Status                                              |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `FR-UI-008` Desktop split (`TasksPanel` + `ChatPanel`) & mobile two-tab switcher (`Tasks` / `AI Chat`) | `src/components/tasks/PlanoraWorkspace.tsx`                                                                  | `tests/ui/PlanoraWorkspace.test.tsx`, Chrome DevTools audit (`1440px`, `1024px`, `768px`, `360px`)                                      | PASS                                                |
| `FR-CHAT-001`–`003`, `006` `useChat` streaming, Stop, Retry, safe error & XSS-safe rendering           | `src/components/chat/ChatPanel.tsx`, `src/agent/run-chat.ts`                                                 | `tests/ui/ChatPanel.test.tsx` (`5/5`), `tests/agent/run-chat.test.ts` (`7/7`)                                                           | PASS (mocked model)                                 |
| `ToolCallCard` per tool invocation (name, arguments, status, result summary)                           | `src/components/chat/ToolCallCard.tsx`, `src/validation/chat.schema.ts`                                      | `tests/ui/ChatPanel.test.tsx` (`Running`, `Done`, `Confirmation required`, `Failed`)                                                    | PASS                                                |
| Auto-refresh left `TasksPanel` after successful mutating tool call                                     | `ChatPanel.tsx` (`onFinish` + `useEffect` dedupe via `toolCallId`), `PlanoraWorkspace.tsx` (`revalidateAll`) | `tests/ui/ChatPanel.test.tsx`, `tests/ui/PlanoraWorkspace.test.tsx` (real `createUIMessageStream` -> `Milk lana` appears automatically) | PASS                                                |
| `FR-AGENT-009` Hinglish & Hindi check ("kal 5 baje milk lana add kar")                                 | `buildAgentSystemPrompt()`, `ChatPanel.tsx` starter chips, `runChat()` tool stream                           | `tests/agent/run-chat.test.ts`, `tests/ui/ChatPanel.test.tsx`, `tests/ui/PlanoraWorkspace.test.tsx`                                     | PASS (mocked model; live Gemini blocked by `D-041`) |
| `D-015` No fallback after mutating tool step / output starts                                           | `src/agent/run-chat.ts` (`MUTATING_AGENT_TOOL_NAMES` + `hasEmittedOutput`)                                   | `tests/agent/run-chat.test.ts` (mutating step 1 -> transient step 2 error -> `backupCalls === 0`)                                       | PASS                                                |

---

## 3. Files Created & Modified

### Created

- `src/components/chat/ToolCallCard.tsx` — Renders tool invocations (`createTask`, `getAllTasks`, `getTaskById`, `updateTask`, `deleteTask`, `completeTask`, `getPendingTasks`) with status badges (`Running...`, `Done`, `Confirmation required`, `Failed`), readable summary, and collapsible safe JSON argument/result inspection.
- `src/components/chat/ChatPanel.tsx` — Reusable `@ai-sdk/react` `useChat` panel with English/Hinglish/Hindi quick-start chips, composer (`Enter` submit, `Shift+Enter` newline), `Stop` & `Retry`, fallback/₹20/₹25 budget banners, XSS-safe text rendering, and `onMutatingToolSuccess` auto-refresh trigger.
- `tests/ui/ChatPanel.test.tsx` — Component & DOM tests for streaming, Stop/Retry, XSS safety, `ToolCallCard` states, ₹20/₹25 budget alerts, fallback banner, and deduplicated `onMutatingToolSuccess` triggers.
- `docs/reports/Planora_Phase4_Chat_Panel_Report.md` — This report.

### Modified

- `src/validation/chat.schema.ts` — Exported shared `MUTATING_TASK_TOOL_NAMES` and `parseToolOutputEnvelope()` so `agent/` and `components/chat/` share one contract without violating `eslint.config.mjs` layer rules.
- `src/agent/tools/index.ts` — Reused `MUTATING_TASK_TOOL_NAMES` as `MUTATING_AGENT_TOOL_NAMES`.
- `src/agent/run-chat.ts` — Connected `createAgentContext()`, `buildTaskTools(context)`, `buildAgentSystemPrompt()`, `stopWhen: stepCountIs(maxSteps)`, pre/mid-loop mutation fallback guard, `totalUsage` aggregation, and `toUIMessageStream({ stream, tools })`.
- `src/components/tasks/PlanoraWorkspace.tsx` — Added desktop split layout (`TasksPanel` + `ChatPanel`), mobile/tablet `Tasks` / `AI Chat` `role="tablist"` switcher (`< lg`), navigation tab reset, and `onMutatingToolSuccess={revalidateAll}`.
- `tests/agent/run-chat.test.ts` — Added multi-step mocked Hinglish tool-calling test and `D-015` mutating-step fallback block test.
- `tests/ui/PlanoraWorkspace.test.tsx` — Added `/api/usage` & `/api/chat` stream mocks plus Phase 4 split-panel, mobile tab switcher, and Hinglish auto-refresh verification test.
- `docs/PHASES.md` & `docs/REPO_MEMORY.md` — Updated Phase 4 checklist, PO gate status, and repository memory.

---

## 4. Automated Test, Coverage & Build Verification

| Check                           | Command                                     | Outcome | Notes                                                                                                                                                             |
| ------------------------------- | ------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Formatting (code + tests)       | `npx.cmd prettier --check ...`              | PASS    | Matched formatting rules on Phase 4 code/test files (re-checked after final edits below)                                                                          |
| ESLint + Layer Boundaries       | `npm.cmd run lint`                          | PASS    | `0` errors; confirms `components/` never imports `agent\|services\|repositories\|db`                                                                              |
| TypeScript                      | `npm.cmd run typecheck`                     | PASS    | `tsc --noEmit` `0` errors                                                                                                                                         |
| Full Automated Suite + Coverage | `npm.cmd run test:coverage`                 | PASS    | **`44/44` test files, `202/202` tests passed** (`unit`, `ui`, `agent`, `integration`)                                                                             |
| Overall Line Coverage           | `npm.cmd run test:coverage` (v8)            | PASS    | **All files `87.62%` Lines** (`87.63%` Stmts, `77.89%` Branches, `84.2%` Funcs; threshold `80%`)                                                                  |
| Targeted Phase 4 Coverage       | `npm.cmd run test:coverage` (v8)            | PASS    | `agent/`: **`91.98%`** lines (`run-chat.ts` `91.07%`); `components/chat/`: **`83.19%`** lines (`ChatPanel.tsx` `86.66%`); `components/tasks/`: **`81.25%`** lines |
| Production Build                | `npm.cmd run build` (`BypassSandbox: true`) | PASS    | `next build` (Turbopack) compiled & built cleanly in 23s (`/` dynamic, `/api/chat` dynamic)                                                                       |

---

## 5. Browser Verification Evidence (`http://localhost:3100/`)

Executed via the Chrome DevTools browser subagent against the production build (`npx.cmd next start -p 3100`). **Zero `POST /api/chat` requests or live Gemini calls were triggered (`D-041` OPEN).**

| Viewport                    | Layout Verified                                                                                                                                             | Theme(s) Verified                                      | Console / Network Errors                               |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------ |
| `1440x900` Desktop          | Atmospheric Hero + side-by-side split (`TasksPanel` `718.8px` left, `AI Assistant` `390px` right); no mobile switcher tabs; zero horizontal scrollbar       | Light & Dark (`[data-theme=dark]` `#111827`/`#1b2433`) | `0` console/hydration messages; `36/36` GET HTTP `200` |
| `1024x800` Tablet Landscape | Side-by-side split (`TasksPanel` card `352.8px` left, `AI Assistant` `340px` right); clean header wrapping, zero overlap                                    | Light                                                  | `0` errors                                             |
| `768x900` Tablet Portrait   | Two-tab switcher (`Tasks` / `AI Chat`, `40px` height); toggling shows `AI Assistant` (`632px`) or `TasksPanel` exclusively without horizontal overflow      | Light                                                  | `0` errors                                             |
| `360x800` Mobile            | Full-width `360px` container, switcher tabs `156.2px x 40px`, `AI Assistant` (`328px`) with English/Hinglish/Hindi starter chips & composer inside viewport | Light                                                  | `0` errors                                             |

_Tooling note:_ `chrome_devtools/evaluate_script` was denied by user permission rules, so responsive containment, theme variables, and zero overflow were verified via `get_css_styles`, `take_snapshot` accessibility trees, and screenshots.

---

## 6. Security, Provider Governance & Deferred Scope Check

- **`D-041` (OPEN):** `VERIFIED_FREE_TIER_MODELS = []` in `src/agent/provider.ts` remains unchanged and fail-closed. Live Gemini generation and live model tool selection remain unverified until eligible free-tier model IDs are approved by PO.
- **No Secret Exposure:** `.env` and `.env.local` were never read, printed, or modified.
- **No XSS / Unsafe HTML:** `ChatPanel.tsx` and `ToolCallCard.tsx` render all model text and tool payloads as React text nodes with zero `dangerouslySetInnerHTML`.
- **No Phase 5–8 Scope Creep:** No `conversations`/`messages` tables (Phase 5), no `pending_actions` confirm/cancel buttons (`deleteTask` stays `confirmation_required`, Phase 6), no voice STT/TTS (Phase 7), and no auth/RLS changes (Phase 8).

---

## 7. Verdict & Next Gate

**Verdict:** **READY FOR PRODUCT OWNER REVIEW (`D-041` RETAINED OPEN)**  
**Git Actions:** Zero files staged, committed, or pushed. Awaiting explicit Product Owner review and authorization before committing Phase 4 or beginning Phase 5.
