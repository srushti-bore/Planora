# Planora — Phase 5 Implementation & Verification Report

## Conversation Persistence & History Sidebar

**Date:** 2026-12-18  
**Phase:** Phase 5 — Conversation Persistence (`FR-CONV-001`–`007`, `FR-CHAT-005`)  
**Predecessor Commit:** `1912cae` (`main`, Phase 4 PO Accepted with Open Items)  
**Status:** IMPLEMENTED & VERIFIED OFFLINE/POSTGRESQL/BUILD — LIVE BROWSER DEVTOOLS CHECK BLOCKED (`list_pages` TIMEOUT) — `D-041` REMAINS OPEN

---

## 1. Executive Summary

Phase 5 adds durable PostgreSQL conversation persistence, user-scoped ownership enforcement, bounded database history restoration, multi-turn follow-up tool context (`"add task call mom"` → `"make it high priority"`), and an accessible `ConversationSidebar` inside `ChatPanel`:

- **Schema & Migrations (`src/db/schema.ts`, `drizzle/0006_ambiguous_franklin_storm.sql`):** Added `conversation_role` enum (`'user' | 'assistant'`), `conversations`, and `messages` (JSONB `parts` storing text, step boundaries, and tool calls/results with `ON DELETE CASCADE` FK and `(user_id, updated_at DESC)` / `(conversation_id, created_at)` indexes). Applied cleanly to `planora_test` first, then `planora_dev`.
- **Service, Repository & REST APIs:** Implemented `conversationRepository`, `conversationService`, Zod schemas (`conversation.schema.ts`, optional `conversationId` in `chatRequestSchema`), and `/api/conversations` (`GET`, `POST`) + `/api/conversations/[id]` (`GET`, `PATCH`, `DELETE`).
- **Persisted Streaming Chat (`src/agent/run-chat.ts`):** When `conversationId` is supplied, verifies ownership (`404 NOT_FOUND` on missing/cross-user IDs before touching budget or model calls), loads recent persisted history capped to `MAX_HISTORY_MESSAGES`, persists incoming user messages + auto-derived first-prompt titles once stream execution starts, and persists finalized assistant `parts` in `createUIMessageStream` `onEnd`.
- **UI & Reload Restoration (`ConversationSidebar.tsx`, `conversation-client.ts`, `ChatPanel.tsx`):** Supports creating `+ New chat`, listing/switching persisted conversations, restoring active conversation after reload via `localStorage` + `GET /api/conversations/:id`, inline renaming, and confirmation-gated deletion (`ConfirmDialog`, `FR-CONV-007`), without triggering spurious task refetches on historical mutating tool results.
- **Provider Gate (`D-041`):** Preserved fail-closed `VERIFIED_FREE_TIER_MODELS = []` in `src/agent/provider.ts`. Zero paid calls or live Gemini requests were made.

---

## 2. Requirements Traceability Matrix

| Requirement                                         | Implementation                                                                                               | Verification Evidence                                                                                                                              | Status                                  |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `FR-CONV-001` Multiple conversations                | `conversations` table, `conversationService.list/create`, `ConversationSidebar.tsx`                          | `tests/integration/conversations-api.test.ts`, `tests/ui/ConversationSidebar.test.tsx`                                                             | PASS                                    |
| `FR-CONV-002` Create, list, load, rename, delete    | `/api/conversations`, `/api/conversations/[id]`, `ConversationSidebar.tsx`                                   | `tests/integration/conversations-api.test.ts`, `tests/ui/ConversationSidebar.test.tsx`                                                             | PASS                                    |
| `FR-CONV-003` Persist user/assistant/tool parts     | `messages.parts` JSONB, `run-chat.ts` user save + `onEnd` assistant save                                     | `tests/integration/conversations-api.test.ts` (`tool-createTask` parts persisted & restored)                                                       | PASS                                    |
| `FR-CONV-004` Follow-up context across turns        | `run-chat.ts` (`loadContextWindow` + `convertToModelMessages(..., { tools })`)                               | `tests/integration/conversations-api.test.ts` (`"add task call mom"` -> `"make it high priority"` updates PostgreSQL row to `HIGH`)                | PASS (mocked model)                     |
| `FR-CONV-005` Conversation & tenant isolation       | `user_id` filters in `conversationRepository`, `INNER JOIN` on `listMessages`, pre-budget `404` in `runChat` | `tests/integration/conversations-api.test.ts` (Conv A isolated from Conv B; `'other-tenant-user'` gets `404` on GET/PATCH/DELETE/`POST /api/chat`) | PASS                                    |
| `FR-CONV-006` Bounded `MAX_HISTORY_MESSAGES`        | `conversationService.loadContextWindow` + `applyChatHistoryWindow`                                           | `tests/unit/conversation.service.test.ts`, `tests/integration/conversations-api.test.ts` (`MAX_HISTORY_MESSAGES=3`)                                | PASS                                    |
| `FR-CONV-007` Cascade delete + UI confirmation      | FK `ON DELETE CASCADE` + `ConfirmDialog` in `ConversationSidebar.tsx`                                        | `tests/integration/conversations-api.test.ts` (0 orphan rows), `tests/ui/ConversationSidebar.test.tsx`                                             | PASS                                    |
| `FR-CHAT-005` Conversation sidebar & reload history | `ConversationSidebar.tsx`, `ChatPanel.tsx` (`localStorage` + `useSWR` restore)                               | `tests/ui/ConversationSidebar.test.tsx`                                                                                                            | PASS (DOM/mocked; live browser blocked) |

---

## 3. Files Created & Modified

### Created

- `drizzle/0006_ambiguous_franklin_storm.sql` + `drizzle/meta/0006_snapshot.json` (plus updated `drizzle/meta/_journal.json`)
- `src/validation/conversation.schema.ts`
- `src/repositories/conversation.repository.ts`
- `src/services/conversation.service.ts`
- `src/app/api/conversations/route.ts`
- `src/app/api/conversations/[id]/route.ts`
- `src/components/chat/conversation-client.ts`
- `src/components/chat/ConversationSidebar.tsx`
- `tests/unit/conversation.service.test.ts`
- `tests/integration/conversations-api.test.ts`
- `tests/ui/ConversationSidebar.test.tsx`
- `docs/reports/Planora_Phase5_Conversation_Persistence_Report.md`

### Modified

- `src/db/schema.ts` — Added `conversationRoleEnum`, `conversations`, and `messages`.
- `src/validation/chat.schema.ts` — Added optional `conversationId` UUID field to `chatRequestSchema`.
- `src/agent/run-chat.ts` — Integrated ownership verification, persisted history loading (`MAX_HISTORY_MESSAGES`), user turn saving, and `onEnd` assistant turn saving.
- `src/components/chat/ChatPanel.tsx` — Integrated `ConversationSidebar`, automatic active conversation creation/restoration, `localStorage` persistence, and deduplicated mutating-tool scanning (also resolving Phase 4 `FIND-4-06`).
- `docs/API.md`, `docs/PHASES.md`, `docs/REPO_MEMORY.md` — Updated contracts, checklist, and Phase 5 repository memory.

---

## 4. Verification Results

| Check                                        | Command                                                               | Outcome                    | Notes                                                                                                                                                                                                                                                                                    |
| -------------------------------------------- | --------------------------------------------------------------------- | -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Migrations (`planora_test` -> `planora_dev`) | `DRIZZLE_TARGET=test npx drizzle-kit migrate` -> `npm run db:migrate` | PASS                       | Applied `0006_ambiguous_franklin_storm.sql` cleanly                                                                                                                                                                                                                                      |
| ESLint                                       | `npm.cmd run lint`                                                    | PASS                       | `0` errors / `0` warnings (`react-hooks/*` & layer rules clean)                                                                                                                                                                                                                          |
| TypeScript                                   | `npm.cmd run typecheck`                                               | PASS                       | `tsc --noEmit` `0` errors                                                                                                                                                                                                                                                                |
| Full Test Suite + Coverage                   | `npm.cmd run test:coverage`                                           | PASS                       | **`47/47` test files, `208/208` tests passed**; **All files `87.65%` lines** (`agent/` `93.17%`, `run-chat.ts` `94.65%`, `services/` `96.24%`, `conversation.service.ts` `96.42%`, `conversation.repository.ts` `90.62%`, `components/chat/` `81.49%`, `app/api/conversations` `92.85%`) |
| Production Build                             | `npm.cmd run build` (`BypassSandbox: true`)                           | PASS                       | Compiled & built cleanly (`19s`), including `/api/conversations` and `/api/conversations/[id]`                                                                                                                                                                                           |
| Live Browser Pass (`http://localhost:3100/`) | Chrome DevTools subagent (`list_pages`)                               | **BLOCKED / NOT VERIFIED** | DevTools MCP `list_pages` timed out after 60s awaiting Chrome's `"Allow remote debugging?"` approval dialog; temporary server stopped cleanly                                                                                                                                            |

---

## 5. Security, Provider Governance & Open Limitations

- **`D-041` (OPEN):** `VERIFIED_FREE_TIER_MODELS = []` remains unchanged and fail-closed in `src/agent/provider.ts`. Live Gemini generation and real multilingual follow-up accuracy remain unverified.
- **Data Isolation:** Cross-user access returns `404 NOT_FOUND` on all `/api/conversations/:id` routes and `POST /api/chat` before budget reservation or model execution; child `messages` rows are cascade-deleted.
- **No Phase 6–8 Scope Creep:** No `pending_actions`, no voice STT/TTS, and no auth/RLS changes introduced.
- **Honest Verification Gap:** Interactive Chrome verification of `ConversationSidebar` (Create/Rename/Reload/Confirm-Delete) is **NOT VERIFIED** in a live browser due to the DevTools remote-debugging prompt timeout (`context deadline exceeded`). Backend integration, cascade delete, follow-up context, and UI DOM behavior are all verified via automated tests.
