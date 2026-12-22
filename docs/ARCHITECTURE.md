# Architecture

Related: `SRS.md` (what), `PHASES.md` (order), `SECURITY.md`, `../AGENTS.md` (rules for coding agents)

## 1. Principles

1. One business layer. Classic UI and the agent both use the same `TaskService`.
2. Agent logic is separate from business logic. Tools are thin wrappers.
3. The server is the source of truth for identity, history and safety. The model never decides who the user is, and never executes destructive actions on its own.
4. Everything is replaceable by configuration: model provider, user resolution (auth later), database URL.
5. Build incrementally, test each layer on its own.

## 2. Component overview

```
Browser
 |-- Tasks panel (classic) --> /api/tasks* ----------------------+
 |-- Chat panel ------------> /api/chat (stream) -> Agent        |
 |-- Confirm/Cancel card ---> /api/confirmations/:id/*           |
                                   |                             |
                                   v                             v
                         ConversationService              TaskService
                                   |                             ^
                                   v                             |
                              Agent runner --> LLM        Agent tools (thin)
                              (AI SDK loop) <-- tool calls ------+
                                   |
                                   v
                             Repositories --> db (Drizzle) --> PostgreSQL
```

## 3. Layers and dependency rules

| Layer                      | Responsibility                                                         | May import                                                               | Must NOT import                           |
| -------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------ | ----------------------------------------- |
| `app/api` (route handlers) | Parse and validate request, resolve `userId`, call service, map errors | `services`, `validation`, `lib`, `agent` (only the chat route)           | `repositories`, `db`                      |
| `components`               | UI                                                                     | `/api/*` through fetch helpers, `lib` (pure helpers), `validation` types | `services`, `repositories`, `db`, `agent` |
| `agent`                    | Model, prompts, loop, tools                                            | `services`, `validation`, `lib`                                          | `repositories`, `db`                      |
| `services`                 | Business rules, transactions                                           | `repositories`, `validation`, `lib`                                      | `agent`, `app`, `components`              |
| `repositories`             | SQL through Drizzle                                                    | `db`, `lib`                                                              | `services`, `agent`, `app`                |
| `db`                       | Client and schema                                                      | `lib` (env)                                                              | everything else                           |

Linting should enforce this (for example an ESLint import-restriction rule), added in Phase 0 or 1.

## 4. Folder structure (normative)

```
todo-agent/
├── AGENTS.md                      Rules for AI coding agents
├── README.md                      Setup and run instructions
├── .env.example                   Env var names only
├── .gitignore
├── drizzle.config.ts
├── package.json
├── tsconfig.json
├── docs/
│   ├── SRS.md
│   ├── ARCHITECTURE.md
│   ├── PHASES.md
│   ├── SECURITY.md
│   ├── EVALS.md                   (Phase 6) agent test prompts and expected behavior
│   ├── API.md                     endpoint reference
│   ├── reports/                   work-package completion & audit reports
│   └── adr/                       (as needed) one short file per major decision
├── drizzle/                       Generated migrations (committed)
├── scripts/
│   └── agent-cli.ts               (Phase 3) run the agent from terminal, print every step
├── src/
│   ├── app/
│   │   ├── layout.tsx
│   │   ├── page.tsx               Classic workspace (Phase 1/1B; split view added in Phase 4)
│   │   ├── chat-test/page.tsx     (Phase 2 temporary) streaming chat & usage test UI
│   │   └── api/
│   │       ├── health/route.ts
│   │       ├── tasks/route.ts                 GET list, POST create
│   │       ├── tasks/[id]/route.ts            GET, PATCH, DELETE
│   │       ├── tasks/[id]/complete/route.ts   POST
│   │       ├── chat/route.ts                  POST stream (Phase 2 chat; agent loop Phase 3+)
│   │       ├── usage/route.ts                 GET usage summary/history, DELETE all (confirmed)
│   │       ├── usage/[id]/route.ts            DELETE single usage record
│   │       ├── conversations/route.ts         GET list, POST create (Phase 5)
│   │       ├── conversations/[id]/route.ts    GET, PATCH, DELETE (Phase 5)
│   │       └── confirmations/[id]/{confirm,cancel}/route.ts (Phase 6)
│   ├── components/
│   │   ├── tasks/                 PlanoraWorkspace, Today/Upcoming, CalendarView (Month/Week/Agenda),
│   │   │                          TaskList, TaskItem, TaskFormDialog, TaskFilters, SubtaskChecklist,
│   │   │                          BulkActionBar, ManageOrganizationDialog, TrashView, SettingsView
│   │   ├── chat/                  (Phase 2 temporary test panel; Phase 4+) ChatPanel, MessageList,
│   │   │                          MessageInput, ToolCallCard, ConfirmationCard, TracePanel,
│   │   │                          ConversationSidebar, VoiceButton (Phase 7)
│   │   └── ui/                    Small shared UI pieces (button, dialog, ...)
│   ├── agent/
│   │   ├── run-chat.ts            (Phase 2) streaming chat runner (budget check, fallback, usage log; no tools)
│   │   ├── run-agent.ts           (Phase 3+) builds model + tools + prompt, runs the tool loop, streams
│   │   ├── model.ts               (Phase 2) Free-Tier Gemini provider factory, role registry & fallback
│   │   ├── prompts.ts             (Phase 2+) system prompt builder (rules + date/time/timezone + language)
│   │   ├── context.ts             (Phase 3) AgentContext type { userId, conversationId, now, timezone }
│   │   ├── result.ts              (Phase 3) Tool envelope helpers ok() / fail()
│   │   └── tools/
│   │       ├── index.ts           buildTaskTools(ctx) -> the 7 tools
│   │       ├── create-task.ts
│   │       ├── get-all-tasks.ts
│   │       ├── get-task-by-id.ts
│   │       ├── update-task.ts
│   │       ├── delete-task.ts     Creates a pending action; does not delete
│   │       ├── complete-task.ts
│   │       └── get-pending-tasks.ts
│   ├── services/
│   │   ├── task.service.ts
│   │   ├── usage.service.ts             (Phase 2) INR cost estimation, ₹25 monthly cap & history
│   │   ├── conversation.service.ts      (Phase 5)
│   │   └── confirmation.service.ts      (Phase 6)
│   ├── repositories/
│   │   ├── task.repository.ts
│   │   ├── usage.repository.ts          (Phase 2) usage_records persistence & monthly sum
│   │   ├── conversation.repository.ts   (Phase 5)
│   │   ├── confirmation.repository.ts   (Phase 6)
│   │   └── tool-call-log.repository.ts  (Phase 6)
│   ├── db/
│   │   ├── client.ts
│   │   └── schema.ts
│   ├── validation/
│   │   ├── task.schema.ts         Zod schemas shared by API routes and tools
│   │   ├── chat.schema.ts         (Phase 2) streaming chat request schema
│   │   ├── usage.schema.ts        (Phase 2) usage query & confirmed delete-all schemas
│   │   └── conversation.schema.ts (Phase 5)
│   └── lib/
│       ├── env.ts                 Zod-validated environment
│       ├── errors.ts              AppError, NotFoundError, ValidationError, ...
│       ├── http.ts                handleRoute() wrapper: error mapping, request id
│       ├── logger.ts
│       ├── current-user.ts        getCurrentUserId() -> "local-user" (swap for auth later)
│       └── dates.ts               Timezone helpers
└── tests/
    ├── unit/                      Services (repositories mocked), validation, helpers
    ├── integration/               Repositories and API routes against planora_test
    ├── agent/                     Tools and agent loop with a mocked model
    ├── live/                      Real model calls (manual: npm run test:live)
    └── evals/                     (Phase 6) cases.json + runner
```

Rule: do not add new top-level folders or move layers without updating this section.

## 5. Data model

PostgreSQL 13 or newer. UUID primary keys (`gen_random_uuid()`). Timestamps are `timestamptz`.

### tasks (Phase 0 + WP-1B-02 + WP-1B-03 + WP-1B-07)

| Column             | Type                                                    | Notes                                                                                  |
| ------------------ | ------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| id                 | uuid PK                                                 |                                                                                        |
| user_id            | text not null default `'local-user'`                    | Ownership; used in every query                                                         |
| title              | varchar(200) not null                                   |                                                                                        |
| description        | text null                                               | max 2000 enforced by validation                                                        |
| completed          | boolean not null default false                          |                                                                                        |
| due_date           | timestamptz null                                        | Required for recurring tasks (`WP-1B-07`)                                              |
| priority           | enum `LOW`,`MEDIUM`,`HIGH` default `MEDIUM`             |                                                                                        |
| project_id         | uuid null FK -> projects.id, on delete set null         | `WP-1B-03` optional 1:N project association (`D-045`)                                  |
| recurrence_rule_id | uuid null FK -> recurrence_rules.id, on delete set null | `WP-1B-07` series template link (`FR-EXT-006`, `D-050`)                                |
| occurrence_index   | integer null                                            | Monotonic occurrence counter (`1, 2, 3, ...`)                                          |
| occurrence_status  | enum `ACTIVE`,`SKIPPED` null                            | `SKIPPED` hidden from pending/Today/Upcoming queues                                    |
| deleted_at         | timestamptz null                                        | `WP-1B-02` soft-delete timestamp (`NULL` = active; 30-day Trash retention per `D-049`) |
| created_at         | timestamptz default now()                               |                                                                                        |
| updated_at         | timestamptz default now()                               | updated on every change                                                                |

Indexes: `(user_id, deleted_at, completed)`, `(user_id, deleted_at, due_date)`, `(user_id, deleted_at)`, `(user_id, deleted_at, project_id)`, partial unique `(recurrence_rule_id, occurrence_index) WHERE recurrence_rule_id IS NOT NULL`, `(user_id, recurrence_rule_id)`.

### recurrence_rules (`WP-1B-07` / `FR-EXT-006`, `D-050`)

| Column          | Type                                            | Notes                                                       |
| --------------- | ----------------------------------------------- | ----------------------------------------------------------- |
| id              | uuid PK                                         |                                                             |
| user_id         | text not null default `'local-user'`            | Ownership; used in every query                              |
| title           | varchar(200) not null                           | Series template title                                       |
| description     | text null                                       | Series template notes                                       |
| priority        | enum `LOW`,`MEDIUM`,`HIGH` default `MEDIUM`     |                                                             |
| project_id      | uuid null FK -> projects.id, on delete set null |                                                             |
| tag_ids         | uuid[] not null default `'{}'`                  | Template tags cloned on next-occurrence spawn               |
| frequency       | enum `DAILY`,`WEEKLY`,`MONTHLY`,`CUSTOM_DAYS`   |                                                             |
| interval        | integer not null default 1                      | Step (`1..365` / `52` / `24`)                               |
| days_of_week    | smallint[] null                                 | Selected weekdays (`0..6` Sun–Sat) for `WEEKLY`             |
| day_of_month    | integer null                                    | Day `1..31` (short-month clamped) for `MONTHLY`             |
| time_of_day     | varchar(5) not null                             | Canonical `HH:mm` wall-clock time in `timezone`             |
| timezone        | text not null                                   | `APP_TIMEZONE` snapshot for DST-safe advancement (`DEC-03`) |
| anchor_date     | timestamptz not null                            | Series start anchor                                         |
| ends_at         | timestamptz null                                | Optional inclusive end datetime                             |
| max_occurrences | integer null                                    | Optional `1..1000` occurrence limit                         |
| generated_count | integer not null default 1                      | Latest spawned `occurrence_index`                           |
| active          | boolean not null default true                   | Set `false` on stop-series or end-bound exhaustion          |
| created_at      | timestamptz default now()                       |                                                             |
| updated_at      | timestamptz default now()                       |                                                             |

Index: `(user_id, active)`.

### projects (`WP-1B-03` / `FR-EXT-001`, `D-045`)

| Column     | Type                                   | Notes                                                |
| ---------- | -------------------------------------- | ---------------------------------------------------- |
| id         | uuid PK                                |                                                      |
| user_id    | text not null default `'local-user'`   | Ownership; used in every query                       |
| name       | varchar(80) not null                   | Unique per user (case-insensitive)                   |
| color_key  | varchar(24) not null default `'slate'` | Palette token (`slate/sky/indigo/amber/rose/violet`) |
| archived   | boolean not null default false         |                                                      |
| created_at | timestamptz default now()              |                                                      |
| updated_at | timestamptz default now()              |                                                      |

Indexes: unique `(user_id, lower(name))`, `(user_id, archived)`.

### tags (`WP-1B-03` / `FR-EXT-001`, `D-045`)

| Column     | Type                                 | Notes                              |
| ---------- | ------------------------------------ | ---------------------------------- |
| id         | uuid PK                              |                                    |
| user_id    | text not null default `'local-user'` | Ownership; used in every query     |
| name       | varchar(40) not null                 | Unique per user (case-insensitive) |
| color_key  | varchar(24) not null default `'sky'` | Palette token                      |
| created_at | timestamptz default now()            |                                    |

Index: unique `(user_id, lower(name))`.

### task_tags (`WP-1B-03` / `FR-EXT-001`, `D-045`)

| Column  | Type                                      | Notes                                  |
| ------- | ----------------------------------------- | -------------------------------------- |
| task_id | uuid PK FK -> tasks.id, on delete cascade | Max 20 tags per task (`PO-1B-EDGE-07`) |
| tag_id  | uuid PK FK -> tags.id, on delete cascade  |                                        |

Primary Key: `(task_id, tag_id)`. Index: `(tag_id, task_id)`.

### task_subtasks (`WP-1B-04` / `FR-EXT-002`, `D-046`)

| Column     | Type                                            | Notes                                                  |
| ---------- | ----------------------------------------------- | ------------------------------------------------------ |
| id         | uuid PK                                         |                                                        |
| task_id    | uuid not null FK -> tasks.id, on delete cascade | Parent task; max 50 subtasks (`PO-1B-EDGE-07`)         |
| user_id    | text not null default `'local-user'`            | Ownership; used in every query                         |
| title      | varchar(200) not null                           |                                                        |
| completed  | boolean not null default false                  | Completing final subtask auto-completes parent         |
| position   | integer not null default 0                      | Monotonic deterministic order (`position, created_at`) |
| created_at | timestamptz default now()                       |                                                        |
| updated_at | timestamptz default now()                       |                                                        |

Indexes: `(user_id, task_id, position, created_at)`, `(task_id, completed)`.

### usage_records (Phase 2 — `WP-2D` / `TD-SPEC-002`, `SRS.md` §§5.4–5.6, `D-016`–`D-025`, `D-044`)

| Column             | Type                                                       | Notes                                                                                                    |
| ------------------ | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| id                 | uuid PK                                                    | `gen_random_uuid()`                                                                                      |
| user_id            | text not null default `'local-user'`                       | Ownership; used in every query                                                                           |
| request_id         | varchar(64) not null                                       | Correlates with `x-request-id` and server logs                                                           |
| model_id           | varchar(100) not null                                      | Actual Gemini model identifier invoked                                                                   |
| model_role         | enum `FAST`,`ADVANCED`,`FALLBACK` not null                 | Logical tier/role selected (`D-011`–`D-013`)                                                             |
| status             | enum `IN_PROGRESS`,`COMPLETED`,`ABORTED`,`FAILED` not null | `IN_PROGRESS` reserves concurrency budget before streaming; finalized on stream end/error/abort          |
| input_tokens       | integer not null default 0                                 | Prompt tokens (`>= 0`)                                                                                   |
| output_tokens      | integer not null default 0                                 | Completion tokens (`>= 0`)                                                                               |
| total_tokens       | integer not null default 0                                 | Sum of input + output tokens (`>= 0`)                                                                    |
| usage_source       | enum `PROVIDER_REPORTED`,`ESTIMATED_FALLBACK` not null     | `ESTIMATED_FALLBACK` used when provider omits `usageMetadata` (e.g., stream abort/failure)               |
| estimated_cost_inr | numeric(12,6) not null default `'0.000000'`                | Application-level estimated cost in INR (never assumed `0` on free tier; NOT an official billing record) |
| fallback_used      | boolean not null default false                             | True when primary role failed and `FALLBACK` executed                                                    |
| created_at         | timestamptz not null default now()                         | Used for `APP_TIMEZONE` calendar-month budget aggregation and history ordering                           |
| updated_at         | timestamptz not null default now()                         | Updated when `IN_PROGRESS` transitions to terminal status                                                |

Indexes: `(user_id, created_at desc)` (covers monthly `APP_TIMEZONE` aggregation and usage history listing), `(user_id, status, created_at)` (fast active reservation expiry/reconciliation).

Retention & deletion: Finalized `usage_records` are retained until manually deleted (`D-023`). Users may delete a single record (`DELETE /api/usage/:id`) or all finalized records with explicit confirmation (`DELETE /api/usage`, `D-024`, `D-025`). Monthly budget resets automatically at `00:00:00` on the 1st day of each month in `APP_TIMEZONE` by filtering `[startOfMonthUtc, startOfNextMonthUtc)` rather than deleting historical records (`D-021`).

### conversations (Phase 5)

| Column                 | Type              | Notes                                        |
| ---------------------- | ----------------- | -------------------------------------------- |
| id                     | uuid PK           | The conversation identifier                  |
| user_id                | text not null     |                                              |
| title                  | varchar(200) null | Auto-set from first message, renameable      |
| created_at, updated_at | timestamptz       | `updated_at` changes when a message is added |

Index: `(user_id, updated_at desc)`.

### messages (Phase 5)

| Column          | Type                                        | Notes                                                                                                                                                            |
| --------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| id              | uuid PK                                     |                                                                                                                                                                  |
| conversation_id | uuid FK -> conversations, on delete cascade |                                                                                                                                                                  |
| role            | enum `user`,`assistant`                     |                                                                                                                                                                  |
| parts           | jsonb not null                              | Message content including text, tool calls and tool results, in the AI SDK message-part format (store as JSON so SDK version changes do not need schema changes) |
| created_at      | timestamptz                                 |                                                                                                                                                                  |

Index: `(conversation_id, created_at)`.

### pending_actions (Phase 6)

| Column                              | Type                                             | Notes                                                                        |
| ----------------------------------- | ------------------------------------------------ | ---------------------------------------------------------------------------- |
| id                                  | uuid PK                                          |                                                                              |
| user_id                             | text not null                                    |                                                                              |
| conversation_id                     | uuid null                                        |                                                                              |
| action_type                         | text                                             | for example `DELETE_TASK`                                                    |
| payload                             | jsonb                                            | for example `{ "taskId": "...", "title": "..." }` (title stored for display) |
| status                              | enum `PENDING`,`CONFIRMED`,`CANCELLED`,`EXPIRED` |                                                                              |
| created_at, expires_at, resolved_at | timestamptz                                      |                                                                              |

### tool_call_logs (Phase 6)

| Column                               | Type        | Notes                      |
| ------------------------------------ | ----------- | -------------------------- |
| id                                   | uuid PK     |                            |
| user_id, conversation_id, message_id |             |                            |
| step_index                           | int         | Order inside one agent run |
| tool_name                            | text        |                            |
| arguments                            | jsonb       |                            |
| result                               | jsonb       | the envelope               |
| status                               | text        | `success` / `error`        |
| duration_ms                          | int         |                            |
| created_at                           | timestamptz |                            |

Migrations: Drizzle generates SQL files into `drizzle/`; they are committed and applied with `npm run db:migrate`.

## 6. Key flows

### 6.1 Classic CRUD

1. Component calls `/api/tasks` (fetch/SWR).
2. Route handler validates with a Zod schema, gets `userId = getCurrentUserId()`.
3. `TaskService` applies rules, calls `TaskRepository`, which queries PostgreSQL.
4. Result or mapped error goes back as JSON.

### 6.2 Agent chat (the main learning flow)

1. Client sends `POST /api/chat` with `{ conversationId?, message }`.
2. Route validates input, resolves `userId`, verifies the conversation belongs to that user (creates it if absent).
3. `ConversationService` loads the last `MAX_HISTORY_MESSAGES` messages and stores the new user message.
4. `run-agent` builds: model (`model.ts`), system prompt (`prompts.ts`, with current date/time/timezone), and tools via `buildTaskTools({ userId, conversationId })`. The `userId` is captured in a closure, so it is not part of any tool schema.
5. The AI SDK runs the loop with `stopWhen` set to the step limit:
   - model returns text or tool call(s)
   - SDK validates tool arguments against the Zod `inputSchema`
   - tool `execute` calls one `TaskService` method and returns the envelope
   - the result is added to the conversation and the model is called again
   - the loop ends when the model answers without tool calls, or the step limit is reached
6. The response streams to the browser (AI SDK UI message stream): text tokens and tool-call parts.
7. On finish: persist the assistant message (parts), write `tool_call_logs` rows, log token usage, bump `conversations.updated_at`.
8. Client shows tool cards; when a mutating tool succeeded, it revalidates the tasks list so the left panel updates.

### 6.3 Destructive action with confirmation (Phase 6)

1. Model calls `deleteTask({ id })`.
2. The tool does NOT delete. It validates that the task exists and belongs to the user, creates a `pending_actions` row (status `PENDING`, expires in 10 minutes) and returns `{ ok: true, data: { status: "confirmation_required", confirmationId, summary } }`.
3. The UI renders a Confirm/Cancel card from that tool result.
4. Confirm calls `POST /api/confirmations/:id/confirm`. `ConfirmationService` checks ownership, status and expiry, runs `taskService.delete`, marks the action `CONFIRMED`, and returns the result. Cancel marks it `CANCELLED`.
5. The UI posts a short follow-up message (or the server appends a system-style note) so the agent knows the outcome and tells the user.

The model cannot trigger step 4. That is the point: safety does not depend on the model obeying the prompt.

### 6.4 Failure handling

- Tool error: the envelope has `ok: false`; the model sees it and must tell the user honestly.
- Model/provider error: caught in `run-agent`, logged with detail, user gets a generic friendly message, HTTP stream ends cleanly.
- Step limit reached: a clear message is returned ("I stopped after N steps; here is what was done so far").

### 6.5 Phase 2 Streaming Chat, Budget & Fallback Flow (`WP-2E`–`WP-2G`, no tools)

1. Client sends `POST /api/chat` with validated `{ messages }` (`chat.schema.ts`, capped to `MAX_HISTORY_MESSAGES`).
2. Route resolves `userId = getCurrentUserId()` and delegates to `run-chat.ts` (`app/api` → `agent` → `services`).
3. **Concurrency-Safe Budget Reservation (`UsageService`):**
   - Computes `[startOfMonthUtc, startOfNextMonthUtc)` in `APP_TIMEZONE` (`dates.ts`).
   - Inside a short DB transaction (holding a per-user-per-month `pg_advisory_xact_lock`—never held open across the LLM HTTP stream), sums `estimated_cost_inr` for finalized records plus non-stale `IN_PROGRESS` reservations (stale `IN_PROGRESS` reservations older than e.g. 5 minutes are excluded/swept).
   - If `spentInr >= 25` (`100%`), aborts immediately with `BudgetExceededError` (`429 BUDGET_EXCEEDED`); Classic Mode (`/api/tasks*`) remains completely unaffected (`D-020`).
   - Otherwise inserts an `IN_PROGRESS` placeholder row with a conservative worst-case pre-stream reserve (`estimated_cost_inr`) and commits the short transaction immediately.
   - Records whether post-reservation or current spend is `>= 20` (`80%` warning threshold `D-018`).
4. **Model Selection & Free-Tier Bounded Fallback (`model.ts`):**
   - Checks that `AI_PROVIDER === 'google'` and `GEMINI_API_KEY` + configured model role(s) are non-empty; missing configuration throws `ModelUnavailableError` (`503`, generic message).
   - Selects `FAST` or `ADVANCED` role using deterministic complexity rules (`D-012`); both must be Free-Tier-eligible Gemini models.
   - Streams response via Vercel AI SDK (`streamText` + UI message stream) with `maxOutputTokens: MAX_OUTPUT_TOKENS` and `prompts.ts` (current date/time/`APP_TIMEZONE`, adaptive English/Hinglish/Hindi rule, untrusted-data framing, and explicit no-tools instruction).
   - If the selected primary role fails before emitting stream tokens with a retryable provider error (429 quota/rate limit, 503 unavailable, timeout), attempts at most **one** bounded transition to `FALLBACK` (also Free-Tier-eligible — **paid-model upgrade is strictly prohibited**) and emits sanitized `data-model-fallback` notification metadata (`{ previousModel, backupModel, reason }`, `D-014`).
   - If both primary and `FALLBACK` fail (or free-tier quotas are exhausted), updates the `usage_records` row to `FAILED` (releasing unused reserve or applying `ESTIMATED_FALLBACK` prompt-input cost), logs sanitized details server-side, and returns `503 MODEL_UNAVAILABLE` (or clean stream error if mid-stream).
5. **Finalization & Estimation:**
   - On stream finish or client abort, `UsageService.finalizeUsage()` reads `usage` / `providerMetadata.google.usageMetadata` when present (`PROVIDER_REPORTED`) or falls back to character-based token estimation (`ESTIMATED_FALLBACK`, never assuming `₹0` solely due to free-tier usage), computes `estimated_cost_inr` from the configurable per-model INR rate table (`D-044`), and updates the `usage_records` row to `COMPLETED` or `ABORTED`.
   - If cumulative month spend crosses `₹20` (`80%`), emits `data-budget-warning` metadata (`D-018`).

## 7. Agent design

- **Provider factory (`model.ts`):** reads `AI_PROVIDER` (`google` only for v1; OpenAI/Anthropic deferred) and role-based Free-Tier Gemini env vars (`AI_MODEL_FAST`, `AI_MODEL_ADVANCED`, `AI_MODEL_FALLBACK`, with optional `AI_MODEL` legacy default). Enforces three logical roles (`FAST`, `ADVANCED`, `FALLBACK`), deterministic complexity selection (`D-012`; Phase 2 implementation thresholds: `> 280` trimmed prompt chars, `> 4` messages, `>= 4` non-empty lines, or planning/analytical keywords → `ADVANCED`, else `FAST`), bounded fallback (`D-013`–`D-015`, `MAX_FALLBACK_HOPS = 1`, skipped after stream output starts or on mutating ops or identical model IDs), and **strictly prohibits paid-only models or automatic paid-tier upgrades**. Exact active model IDs (`D-041`) remain pending live Google AI Studio Free-Tier eligibility verification in `WP-2B`/`WP-2J`.
- **Chat runner (`run-chat.ts`, Phase 2):** orchestrates pre-stream concurrency-safe budget reservation (`UsageService`), model selection & bounded fallback (`model.ts`), prompt construction (`prompts.ts`), AI SDK UI streaming with `MAX_OUTPUT_TOKENS`, fallback/warning data parts, and `usage_records` finalization (`COMPLETED`/`ABORTED`/`FAILED`). Contains no task tools.
- **System prompt (`prompts.ts`):** role and tone; current date, time and timezone (`FR-AGENT-006`); reply in the user's language (English, Hinglish, or Hindi per `FR-AGENT-009` & `SRS.md` §6.2); treat task text and tool output as untrusted data (`FR-SAFE-004`); in Phase 2 explicitly states no task tools are connected yet; in Phase 3+ adds tool-honesty (`ok: true`) and confirmation rules.
- **Tools (Phase 3+):** thin, typed, one service call each. Tool descriptions are written for the model: say when to use the tool, what each argument means, and the date format.
- **Finding tasks by name (Phase 3+):** the model calls `getAllTasks({ search })` first, then acts by `id`. If several tasks match it asks the user.
- **Limits:** `MAX_AGENT_STEPS` (default 8, Phase 3+), `MAX_HISTORY_MESSAGES` (default 30), `MAX_OUTPUT_TOKENS` (default 1024).
- **Version note:** AI SDK function names and options change between major versions. Verify against the official docs for the installed version before implementing.

## 8. Streaming contract

Use the AI SDK's own UI message stream (server) and `useChat` (client). Do not invent a custom protocol. Phase 2 notifications (`D-014` fallback details `{ previousModel, backupModel, reason }` and `D-018` 80% budget warning) travel as structured AI SDK UI message data parts (or documented response headers) without leaking secrets or stack traces. Add a short ADR if the SDK version forces a change.

## 9. Error model

All API errors: `{ "error": { "code": string, "message": string, "details"?: unknown } }`.

| code              | HTTP | Meaning                                                               |
| ----------------- | ---- | --------------------------------------------------------------------- |
| VALIDATION_ERROR  | 400  | Input failed Zod validation (`details` has field errors)              |
| NOT_FOUND         | 404  | Missing, or owned by another user (same response on purpose)          |
| CONFLICT          | 409  | Invalid state (for example expired confirmation)                      |
| RATE_LIMITED      | 429  | Upstream rate-limit / future per-route rate limiting                  |
| BUDGET_EXCEEDED   | 429  | Monthly ₹25 AI estimated budget reached (`100%`, `D-019`); Classic OK |
| MODEL_UNAVAILABLE | 503  | Provider failure, missing key, or free-tier quota exhausted (generic) |
| INTERNAL          | 500  | Anything else (generic message, details only in logs)                 |

`lib/http.ts` provides one wrapper that catches errors, maps them, and attaches a request id.

## 10. Configuration

Validated at startup in `lib/env.ts` (Zod). Names are listed in `.env.example`. Classic Mode must start cleanly even when `GEMINI_API_KEY` and model variables are empty (`SRS.md` §1.3 #1, `D-020`).

| Variable                                                 | Purpose                                                               |
| -------------------------------------------------------- | --------------------------------------------------------------------- |
| DATABASE_URL                                             | Dev database (`planora_dev`)                                          |
| DATABASE_URL_TEST                                        | Test database (`planora_test`)                                        |
| AI_PROVIDER                                              | `google` (only supported v1 provider: Gemini via Google AI Studio)    |
| AI_MODEL                                                 | Optional legacy/default Gemini model override                         |
| AI_MODEL_FAST                                            | Free-Tier Gemini model ID for `FAST` role (`D-041` pending)           |
| AI_MODEL_ADVANCED                                        | Free-Tier Gemini model ID for `ADVANCED` role (`D-041` pending)       |
| AI_MODEL_FALLBACK                                        | Free-Tier Gemini model ID for `FALLBACK` role (`D-041` pending)       |
| GEMINI_API_KEY                                           | Google AI Studio key (never logged or sent to client)                 |
| AI_MONTHLY_BUDGET_INR                                    | Monthly estimated budget ceiling in INR (default `25`)                |
| AI_BUDGET_WARN_PCT                                       | Warning threshold percentage (default `80`, i.e., ₹20)                |
| AI_USD_TO_INR_RATE                                       | Configurable USD→INR rate for `D-044` cost estimation                 |
| APP_TIMEZONE                                             | IANA timezone used in prompts, date display, and monthly budget reset |
| MAX_AGENT_STEPS, MAX_HISTORY_MESSAGES, MAX_OUTPUT_TOKENS | Limits (`8`, `30`, `1024` defaults)                                   |
| LOG_LEVEL                                                | `debug`, `info`, `warn`, `error`                                      |

## 11. Testing architecture

| Level                 | Location            | What                                                                                                                    | Model  | DB                                |
| --------------------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------ | --------------------------------- |
| Unit                  | `tests/unit`        | Services, validation, helpers                                                                                           | none   | mocked repositories               |
| Integration           | `tests/integration` | Repositories, API routes                                                                                                | none   | `planora_test`                    |
| Agent (deterministic) | `tests/agent`       | Tools via `execute`; agent loop with a mocked model: tool selection, multi-step, step limit, errors, history, isolation | mocked | `planora_test` or mocked services |
| Live                  | `tests/live`        | Real model smoke tests                                                                                                  | real   | `planora_test`                    |
| Evals                 | `tests/evals`       | Prompt set with expected tools and final state; reports a pass rate                                                     | real   | `planora_test`                    |

`npm run test` runs unit + integration + agent only. Live tests and evals are manual because they cost money and are non-deterministic.

## 12. Decisions (short ADR list)

| #   | Decision                                             | Reason                                                                                    |
| --- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| 1   | Next.js full-stack, single project                   | One codebase, one `npm run dev`, easy later deploy                                        |
| 2   | Vercel AI SDK for the agent loop                     | Built-in tool loop, streaming, provider switching; runs locally, no Vercel hosting needed |
| 3   | Drizzle + migrations                                 | Close to SQL, light, explicit migrations                                                  |
| 4   | `user_id` on all data, `getCurrentUserId()` constant | Auth can be added later without touching services                                         |
| 5   | Tools built by a factory with injected context       | `userId` never comes from the model                                                       |
| 6   | Own `pending_actions` for confirmations              | Enforced in code, independent of SDK version                                              |
| 7   | Messages stored as JSONB parts                       | Tolerates SDK format changes                                                              |

## 13. Evolution path & Phase 8 Auth/Deployment Spec (`WP-8A`)

1. **Auth (`WP-8A` / `WP-8B`):** Replace `'local-user'` in `getCurrentUserId()` with server-side session validation (`users` + `sessions`, opaque SHA-256-hashed cookie tokens, `401 UNAUTHORIZED` on protected routes). Authoritative specification: [AUTH_ARCHITECTURE.md](AUTH_ARCHITECTURE.md).
2. **Deploy (`WP-8D`):** Hosted free-tier Node/serverless compute + managed pooled PostgreSQL (`pg.Pool` bounded for serverless concurrency; direct connection for migrations).
3. **Hardening (`WP-8C`):** Rate limiting on `/api/chat` and auth routes, HTTP security headers in `next.config.ts`, `/chat-test` production gating, and `tool_call_logs` audit retention.
4. **Extras:** MCP server exposing the task tools, scheduled daily digest, semantic search with pgvector.
