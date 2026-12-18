# PLANORA — PHASE 4

## Product Owner Acceptance & Closure Record

**Project:** Planora  
**Phase:** Phase 4 — Integrated Tasks + Chat UI (`FR-UI-008`, `FR-CHAT-001`–`003`, `FR-CHAT-006`, `FR-AGENT-009`)  
**Acceptance Date:** 2026-12-18  
**Decision Authority:** Product Owner  
**Independent Audit Verdict:** `PASS WITH OPEN ITEMS`  
**Formal PO Decision:** **ACCEPTED WITH OPEN ITEMS**

---

## 1. Formal Product Owner Decision

The Product Owner formally accepts **Phase 4 — Integrated Tasks + Chat UI** with open items, based on the submitted implementation report ([Planora_Phase4_Chat_Panel_Report.md](../reports/Planora_Phase4_Chat_Panel_Report.md)) and the independent read-only Product Owner acceptance audit.

Phase 4 deliverables are authorized for Git commit and push, and **Phase 5 — Conversation Persistence** is formally authorized to begin under the same safety and provider constraints.

---

## 2. Accepted Phase 4 Scope & Verification Evidence

### Implemented Capabilities

- Desktop side-by-side split layout (`TasksPanel` left, sticky `ChatPanel` right at `>= lg`) and responsive mobile/tablet two-tab switcher (`Tasks` / `AI Chat` at `< lg`) in [PlanoraWorkspace.tsx](../../src/components/tasks/PlanoraWorkspace.tsx).
- Streaming `@ai-sdk/react` `useChat` interface in [ChatPanel.tsx](../../src/components/chat/ChatPanel.tsx) with English/Hinglish/Hindi starter prompts, `Stop`, sanitized error banners + `Retry` (`regenerate()`), fallback banner, ₹20 budget warning / ₹25 hard block, and XSS-safe text rendering.
- Tool invocation cards in [ToolCallCard.tsx](../../src/components/chat/ToolCallCard.tsx) displaying tool name, arguments, status (`Running...`, `Done`, `Confirmation required`, `Failed`), readable summaries, and collapsible JSON details.
- Tool-enabled streaming chat pipeline in [run-chat.ts](../../src/agent/run-chat.ts) binding the seven validated Phase 3 task tools (`createTask`, `getAllTasks`, `getTaskById`, `updateTask`, `deleteTask`, `completeTask`, `getPendingTasks`), `buildAgentSystemPrompt()`, `stepCountIs(maxSteps)`, `D-015` mutating-tool fallback protection, `totalUsage` aggregation, and deduplicated `onMutatingToolSuccess` automatic task revalidation (`revalidateAll`).

### Verification Summary

| Verification                                    | Result                                                                                                                                                                                                                                      |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Formatting (`prettier --check`)                 | PASS (`12/12` changed/added Phase 4 files)                                                                                                                                                                                                  |
| ESLint + Architecture Layer Boundaries          | PASS (`0` errors / `0` warnings)                                                                                                                                                                                                            |
| TypeScript (`tsc --noEmit`)                     | PASS (`0` errors)                                                                                                                                                                                                                           |
| Offline Automated Suite (`npm run test`)        | PASS (`30/30` test files, `154/154` tests)                                                                                                                                                                                                  |
| Full Suite + Coverage (`npm run test:coverage`) | PASS (**`44/44` test files, `202/202` tests**; **All files `87.62%` line coverage**, `agent/` `91.98%`, `run-chat.ts` `91.07%`, `agent/tools/` `100%`, `components/chat/` `83.19%`, `ChatPanel.tsx` `86.66%`, `components/tasks/` `81.25%`) |
| Production Build (`npm run build`)              | PASS (Turbopack compiled & generated all routes cleanly)                                                                                                                                                                                    |
| Browser Verification (`http://localhost:3100/`) | Verified `1440x900` (Light & `[data-theme=dark]`), `1024x800`, `768x900`, `360x800` with `0` console/hydration errors and `36/36` HTTP `200` GET requests (no live `POST /api/chat` calls)                                                  |

---

## 3. Retained Findings & Open Items

| Finding ID    | Severity            | Area / Reference                                                                                                                             | Status & Details                                                                                                                                                                                                                                                                             |
| ------------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **FIND-4-01** | **OPEN DEPENDENCY** | `D-041` / [provider.ts](../../src/agent/provider.ts#L52)                                                                                     | `VERIFIED_FREE_TIER_MODELS = []` remains fail-closed. Live Gemini generation returns HTTP `503` until Free-Tier-eligible model IDs are verified and approved by the Product Owner.                                                                                                           |
| **FIND-4-02** | **NOT VERIFIED**    | `FR-AGENT-009`, `FR-CHAT-001` / [run-chat.ts](../../src/agent/run-chat.ts)                                                                   | All tool-calling, streaming, and Hinglish/Hindi chat flows were verified with deterministic offline mocks (`MockLanguageModelV4` / `createUIMessageStream`). Live Gemini generation and real multilingual model behavior remain unverified while `D-041` is open.                            |
| **FIND-4-03** | **NOT VERIFIED**    | Browser `evaluate_script` & live `Stop`/`Retry`                                                                                              | Chrome DevTools `evaluate_script` was denied by permission settings, so horizontal overflow was verified via computed CSS dimensions and screenshots rather than JS `scrollWidth`; `Stop`/`Retry` flows were verified via mocked component/backend tests rather than a live provider stream. |
| **FIND-4-04** | **LOW**             | [ChatTestWorkspace.tsx](../../src/components/chat/ChatTestWorkspace.tsx#L149), [:254](../../src/components/chat/ChatTestWorkspace.tsx#L254)  | Temporary `/chat-test` diagnostic UI copy still references Phase 2 `"without task tools"` / `"Task tools are not active"`, although `POST /api/chat` now enables the seven Phase 3 tools. `/` main workspace is unaffected.                                                                  |
| **FIND-4-05** | **LOW**             | [PlanoraWorkspace.tsx](../../src/components/tasks/PlanoraWorkspace.tsx#L1193), [ChatPanel.tsx](../../src/components/chat/ChatPanel.tsx#L265) | Mobile switcher tabs (`min-h-[40px]`) and starter prompt chips (`min-h-[36px]`) are slightly shorter than the `min-h-[44px]` mobile nav targets elsewhere in `PlanoraWorkspace.tsx`. No overflow or overlap observed.                                                                        |
| **FIND-4-06** | **LOW**             | [ChatPanel.tsx](../../src/components/chat/ChatPanel.tsx#L57-L119)                                                                            | `onFinish` and `useEffect` duplicate the mutating-tool scan across `message.parts` (safely deduplicated by `seenMutatingToolCallIdsRef`).                                                                                                                                                    |

---

## 4. Provider Governance (`D-041`)

- **`D-041` REMAINS OPEN AND FAIL-CLOSED:** `VERIFIED_FREE_TIER_MODELS = []` must stay empty. No invented model IDs, no paid Gemini calls, no automatic paid upgrades, and no bypass of the ₹25 monthly application budget ceiling (`₹20` warning, `₹25` hard block).
- Offline, mocked-provider, and live browser Classic/split-UI checks do **not** represent live Gemini model verification.

---

## 5. Authorization Record

- **Phase 4:** **ACCEPTED WITH OPEN ITEMS**
- **Phase 5 — Conversation Persistence:** **AUTHORIZED TO START** (preserving Phase 1B, Phase 2, Phase 3, Phase 4, Classic Mode, Hero/Design System, and `D-041`)
- **Git Operations:** **AUTHORIZED** (staging, commit, push for legitimate Planora Phase 4 & Phase 5 changes only; excluding `.env*`, secrets, build/cache outputs)
