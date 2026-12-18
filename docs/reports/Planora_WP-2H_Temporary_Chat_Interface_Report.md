# Planora — WP-2H Temporary Chat Interface Report

**Work Package:** WP-2H — Temporary Chat Interface  
**Status:** IMPLEMENTATION COMPLETE — VERIFIED FOR ACCEPTANCE GATE  
**Date:** 2026-12-18

---

## 1. Original WP-2H Scope & Requirement Traceability

Per the approved Phase 2 plan (`docs/PHASES.md` §4, `docs/ARCHITECTURE.md` §§4 & 6.5, `docs/SRS.md` §§5.3–5.5 & 6):

| Requirement / Decision                           | Description                                                                                          | Verification / Implementation                                                   |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Temporary test UI route                          | Dedicated `/chat-test` page; Classic Mode `/` untouched                                              | `src/app/chat-test/page.tsx`, `src/app/page.tsx` untouched                      |
| AI SDK React hook                                | Use `@ai-sdk/react` `useChat` with `DefaultChatTransport` (`api: '/api/chat'`)                       | `src/components/chat/ChatTestWorkspace.tsx`                                     |
| Streaming & controls                             | Message list, composer, Send/Stop loading state, Error + Retry                                       | `ChatTestWorkspace.tsx`, `tests/ui/ChatTestWorkspace.test.tsx`                  |
| Fallback notification (D-014)                    | Display `data-model-fallback` notification banner (`previousModel`, `backupModel`, `reason`)         | `ChatTestWorkspace.tsx` `onData` handler                                        |
| Monthly ₹25 budget UX (D-018–D-020, D-055–D-056) | Display ₹20 (`80%`) warning banner and ₹25 (`100%`) hard-blocked state disabling send                | `ChatTestWorkspace.tsx`, `usage-client.ts`                                      |
| Usage history & deletion (D-024–D-025)           | Usage history table, per-row delete, Delete-All requiring `ConfirmDialog` (`{ confirm: true }`)      | `ChatTestWorkspace.tsx`, `ConfirmDialog.tsx`, `usage-client.ts`                 |
| Security & XSS safety (NFR-SEC, T9)              | Safe JSX text rendering of message parts; zero `dangerouslySetInnerHTML`                             | `ChatTestWorkspace.tsx`, XSS assertion in `tests/ui/ChatTestWorkspace.test.tsx` |
| Theme & Accessibility                            | CSS variable styling matching Light/Dark themes and `AtmosphericScene`; keyboard-accessible controls | `ChatTestWorkspace.tsx`                                                         |

---

## 2. Files Created and Modified

| File                                        | Action   | Purpose                                                                                                                                                                                          |
| ------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/app/chat-test/page.tsx`                | Created  | Dynamic Next.js route rendering `ChatTestWorkspace` with server-resolved `APP_TIMEZONE` and initial atmospheric `TimePeriod`                                                                     |
| `src/components/chat/usage-client.ts`       | Created  | Client helpers for `GET /api/usage`, `DELETE /api/usage/:id`, `DELETE /api/usage` (`{ confirm: true }`), and sanitized error parsing (`parseChatClientError`)                                    |
| `src/components/chat/ChatTestWorkspace.tsx` | Created  | Client UI using `@ai-sdk/react` `useChat<PlanoraChatUIMessage>` + SWR usage state + `AtmosphericScene` + `ConfirmDialog`                                                                         |
| `src/validation/chat.schema.ts`             | Modified | Changed `PlanoraChatDataParts` from `interface extends UIDataTypes` to a strict object `type` so `onData` narrows `data-model-fallback` and `data-budget-warning` payloads cleanly in TypeScript |
| `tests/ui/ChatTestWorkspace.test.tsx`       | Created  | Deterministic mocked DOM/component tests covering streaming, XSS escaping, fallback banner, ₹20 warning, error/retry, ₹25 blocked state, single delete, and confirmed delete-all                 |

Existing Phase 1B `/` workspace (`src/app/page.tsx` and `src/components/tasks/**`) was preserved completely untouched.

---

## 3. Implementation Details

### 3.1 Clean Boundary Enforcement

- ESLint boundary rules prohibit `src/components/**` from importing `@/agent/**`, `@/services/**`, `@/repositories/**`, or `@/db/**`.
- Shared `PlanoraChatDataParts` and `PlanoraChatUIMessage` types reside in `src/validation/chat.schema.ts`, allowing both `src/agent/chat-contract.ts` and `src/components/chat/ChatTestWorkspace.tsx` to share exact compile-time stream part contracts without violating layer boundaries.

### 3.2 Streaming & Transient Stream Event Handling

- `ChatTestWorkspace` initializes `DefaultChatTransport<PlanoraChatUIMessage>({ api: '/api/chat' })` and `useChat<PlanoraChatUIMessage>`.
- `onData` captures transient server-emitted custom stream parts:
  - `data-model-fallback` → sets visible fallback alert banner (`previousModel` → `backupModel`, sanitized `reason`).
  - `data-budget-warning` → shows the 80% estimated budget warning banner immediately even before SWR refreshes.
- `onFinish` and `onError` trigger `mutateUsage()` to keep monthly spend and usage history synchronized.
- Composer provides `Send` (disabled when empty, streaming, or `BLOCKED`), `Stop` (`stop()` during `submitted`/`streaming`), and `Retry` (`regenerate()` on error).

### 3.3 Budget Enforcement & Usage Deletion UX

- Usage metrics come from `GET /api/usage` via SWR (`USAGE_URL = '/api/usage'`).
- Warning banner renders when `summary.status === 'WARNING'` (`₹20` / `80%`) or `streamBudgetWarning` is active.
- Hard-block banner renders when `summary.status === 'BLOCKED'` or `parseChatClientError(error).isBudgetBlocked === true`, disabling message submission while keeping a direct `<Link href="/">` back to Classic Tasks.
- Single-record delete disables only the active row button (`deletingId`) and revalidates SWR.
- Delete-All opens the accessible `ConfirmDialog` (`Delete all` action) and calls `DELETE /api/usage` with `{ confirm: true }`.

### 3.4 XSS & Layout Safety

- Message text parts are extracted via `getMessageTextParts` and rendered strictly as React text nodes inside `<p className="whitespace-pre-wrap break-words">` — no `dangerouslySetInnerHTML`.
- Responsive containers use `overflow-x-hidden`, CSS custom properties from `src/app/globals.css`, and an accessible horizontal scroll wrapper (`overflow-x-auto`) around the usage table.

---

## 4. Tests & Exact Verification Results

Executed via `npx.cmd prettier --write tests/ui/ChatTestWorkspace.test.tsx`, `npm.cmd run lint`, `npm.cmd run typecheck`, and `npm.cmd run test`:

| Check          | Command                               | Outcome | Exact Details                                                                                                                             |
| -------------- | ------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Formatting     | `npx.cmd prettier --write ...`        | PASS    | Formatted all WP-2H files cleanly                                                                                                         |
| ESLint         | `npm.cmd run lint`                    | PASS    | 0 errors, 0 warnings across full repository                                                                                               |
| TypeScript     | `npm.cmd run typecheck`               | PASS    | `tsc --noEmit` exited with code 0                                                                                                         |
| Offline Suite  | `npm.cmd run test`                    | PASS    | **25/25 test files passed, 127/127 tests passed** (unit + ui + agent)                                                                     |
| WP-2H UI Suite | `tests/ui/ChatTestWorkspace.test.tsx` | PASS    | **3/3 tests passed** (`render/send/streaming/XSS`, `fallback/80% warning/retry/100% blocked`, `single delete + ConfirmDialog delete-all`) |

_(Note: Live browser visual verification across `360px`/`768px`/`1024px`/`1440px` and Light/Dark themes is scheduled in WP-2I.)_

---

## 5. Known Limitations & Remaining Work

- WP-2H covers `/chat-test` UI implementation and deterministic mocked component tests; comprehensive failure-injection testing, >=80% line coverage gating, concurrency stress tests, live Free-Tier guardrails, and Chrome DevTools viewport/theme audits are executed next in **WP-2I**.
- `D-041` (`VERIFIED_FREE_TIER_MODELS = []`) remains fail-closed pending verified Free-Tier model eligibility.

---

## 6. Verdict

**PASS** — WP-2H deliverables, architecture boundaries, XSS/confirmation protections, ESLint, TypeScript check, and all 127 offline tests (including 3/3 new WP-2H UI tests) are verified passing. Proceeding next to **WP-2I — Reliability & Security Testing**.
