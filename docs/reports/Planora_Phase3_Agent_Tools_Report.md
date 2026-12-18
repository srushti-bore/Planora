# Planora — Phase 3 Agent & Tools Implementation Report

**Phase:** Phase 3 — Agent & Tools (`FR-AGENT-002`–`007`, `FR-TOOL-001`–`003`, `FR-SAFE-006`)  
**Date:** `2026-12-18`  
**Status:** **IMPLEMENTATION & OFFLINE/DB VERIFICATION COMPLETE — SUBMITTED FOR PRODUCT OWNER ACCEPTANCE** (`D-041` remains OPEN / fail-closed)

---

## 1. Executive Summary & Phase Boundaries

Phase 3 implements the typed AI tool execution layer (`src/agent/tools/*`), standardized tool envelopes (`src/agent/result.ts`), server-injected `AgentContext` (`src/agent/context.ts`), tool-enabled prompt (`src/agent/prompts.ts`), bounded multi-step agent loop (`src/agent/run-agent.ts`), and terminal step-tracer CLI (`scripts/agent-cli.ts` via `npm run agent:cli`).

Strict scope and governance rules preserved:

- **Phase 2 preserved untouched:** `/chat-test`, `src/agent/run-chat.ts`, and `POST /api/chat` continue operating without tools; Phase 4 split UI, Phase 5 conversation persistence, Phase 6 `pending_actions` / `tool_call_logs`, Phase 7 Voice, and Phase 8 auth/deploy were **not** started.
- **Zero unapproved npm dependencies added:** `scripts/tsconfig-loader.mjs` uses Node `v24.19.0` built-in synchronous `registerHooks` + native TS execution rather than adding `tsx`.
- **`D-041` fail-closed preserved:** `VERIFIED_FREE_TIER_MODELS` in `src/agent/provider.ts` remains `[]`; live Gemini API calls stay disabled with zero paid upgrades.
- **Zero `.env`/`.env.local` reads or modifications; zero Git commits, staging, or pushes.**

---

## 2. Files Created & Modified

### Created

- `src/agent/result.ts` — Standardized `{ ok: true, data } | { ok: false, error }` envelope helpers (`ok`, `fail`, `mapToolError`, `executeToolWithSchema` with server-side `userId` injection guard).
- `src/agent/context.ts` — Immutable `createAgentContext()` resolving server `userId`, `APP_TIMEZONE` validation, and `now` timestamp.
- `src/agent/tools/create-task.ts` — `createTask` (`taskService.create`)
- `src/agent/tools/get-all-tasks.ts` — `getAllTasks` (`taskService.list`)
- `src/agent/tools/get-task-by-id.ts` — `getTaskById` (`taskService.getById`)
- `src/agent/tools/update-task.ts` — `updateTask` (`taskService.update`, including reopen via `completed: false`)
- `src/agent/tools/delete-task.ts` — `deleteTask` (verifies ownership via `taskService.getById` and returns `confirmation_required` WITHOUT deleting; full flow deferred to Phase 6)
- `src/agent/tools/complete-task.ts` — `completeTask` (`taskService.completeOccurrence`)
- `src/agent/tools/get-pending-tasks.ts` — `getPendingTasks` (`taskService.getPending`)
- `src/agent/tools/index.ts` — `buildTaskTools(ctx)`, `AGENT_TOOL_NAMES`, `MUTATING_AGENT_TOOL_NAMES`.
- `src/agent/run-agent.ts` — Bounded `generateText` agent loop (`stopWhen: stepCountIs(MAX_AGENT_STEPS)`), complexity role routing, `D-015` mutating-step fallback guard, ₹25 monthly budget preflight/finalization, and step-trace assembly.
- `scripts/tsconfig-loader.mjs` — Zero-dependency Node 24 ESM hook resolving `@/*` path aliases cleanly for CLI execution.
- `scripts/agent-cli.ts` — Interactive CLI runner printing every step (`text`, `toolName`, `input`, `result`, `Final Answer`), supporting `--mock` offline trace and fail-closed `D-041` guard in live mode.
- `tests/unit/agent-result-context.test.ts` — Unit tests for envelopes, error sanitization, `userId` injection block, `AgentContext`, and `buildAgentSystemPrompt`.
- `tests/agent/tools.test.ts` — Direct `execute` tests across all 7 tools, Zod invalid-input tests, `deleteTask` non-deletion assertion, schema inspection confirming zero `userId` exposure, and static check verifying zero `repositories`/`db` imports in `src/agent/tools/`.
- `tests/agent/run-agent.test.ts` — Mocked-model (`MockLanguageModelV4`) tests for single tool call, two sequential tool calls (`getAllTasks` → `completeTask`), parallel tool calls, tool failure honesty, `MAX_AGENT_STEPS` termination, ₹25 budget preflight block, and `D-015` non-mutating fallback guard.
- `tests/integration/agent-cli.test.ts` — Real PostgreSQL (`planora_test`) child-process CLI integration verifying `"add task buy milk tomorrow 5pm"` creation, `"complete the milk task"` sequential find + completion, and fail-closed `D-041` exit without `--mock`.

### Modified

- `src/validation/task.schema.ts` — Extracted shared `updateTaskFieldShape` and `validateUpdateTaskFields` helper to export `updateTaskToolSchema` alongside `updateTaskSchema` (single Zod source of truth).
- `src/agent/prompts.ts` — Added `buildAgentSystemPrompt()` alongside existing `buildPhase2SystemPrompt()`.
- `package.json` — Added `"agent:cli": "node --import ./scripts/tsconfig-loader.mjs scripts/agent-cli.ts"`.
- `docs/PHASES.md`, `docs/REPO_MEMORY.md` — Updated Phase 3 checklist & memory (leaving PO acceptance gate open).

---

## 3. Architecture & Safety Verification

- **Dependency Direction:** `eslint .` enforces zero `repositories`/`db` imports inside `src/agent/**`; `tests/agent/tools.test.ts` statically asserts every tool file imports only `services` and `validation`.
- **Identity Binding (`FR-AGENT-007`, `T2`):** `asSchema(tool.inputSchema).jsonSchema` verified across all 7 tools that `userId` is absent from `properties` and `required`; `executeToolWithSchema` explicitly rejects `{ userId }` payloads with `VALIDATION_ERROR`.
- **Step Limits & Non-Mutating Retry (`FR-AGENT-005`, `D-015`):** `stopWhen: stepCountIs(maxSteps)` enforces `MAX_AGENT_STEPS` (default `8`), and `onStepFinish` marks `mutatingToolExecuted = true` upon `createTask`/`updateTask`/`completeTask` so mid-loop failures cannot trigger duplicate `FALLBACK` execution.

---

## 4. Known Limitations & Remaining PO Decisions

1. **`D-041` Open Item:** `VERIFIED_FREE_TIER_MODELS = []` keeps live `npm run agent:cli` execution disabled fail-closed until Google AI Studio Free-Tier model IDs are verified and approved by the PO.
2. **SRS §4.4 Tool Scope Boundary (`Option A` Implemented):** Exactly the 7 SRS §4.4 task tools (`createTask`–`getPendingTasks`, supporting `projectId`, `tagIds`, `recurrence`, and `completed: false` reopen) are exposed in Phase 3. Dedicated Project/Tag/Subtask creation/management tools (e.g., `"Create a project for my college work"`) require PO authorization to amend `SRS.md` §4.4 (`SECURITY.md` §3 #5) before adding.
3. **`TD-TEST-003` Multi-Worker Contention Note:** Pre-existing `WP-1B-03` `projects-tags-api.test.ts` `tagId` filter exceeded `< 300ms` (`378ms`) during the full V8 coverage pass (monitored in standalone sequential run).

---

## 5. Exact Verification Results

| Check                                 | Command                               | Outcome  | Exact Metrics                                                                                                                                                                                                                                |
| ------------------------------------- | ------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Formatting                            | `npx.cmd prettier --check ...`        | **PASS** | All modified Markdown files formatted                                                                                                                                                                                                        |
| ESLint                                | `npm.cmd run lint`                    | **PASS** | `0` errors, `0` warnings (`eslint .`)                                                                                                                                                                                                        |
| TypeScript                            | `npm.cmd run typecheck`               | **PASS** | `0` errors (`tsc --noEmit`)                                                                                                                                                                                                                  |
| Offline + PostgreSQL Suite & Coverage | `npm.cmd run test:coverage`           | **PASS** | **43/43 test files passed, 194/194 tests passed** (`0` failed, `0` skipped); V8 Coverage: **All files `87.85%` Lines** (`>= 80%` threshold passed), **`src/agent/` `91.8%` Lines**, **`src/agent/tools/` `100%` Lines/Stmts/Branches/Funcs** |
| Agent CLI E2E (`planora_test`)        | `tests/integration/agent-cli.test.ts` | **PASS** | **2/2 passed** (`--mock` `"add task buy milk tomorrow 5pm"` creation + `"complete the milk task"` sequential completion verified in PostgreSQL; live mode without `--mock` fails closed on `D-041`)                                          |
