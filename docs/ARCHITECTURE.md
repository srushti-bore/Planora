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
│   ├── API.md                     (after Phase 3) endpoint reference
│   └── adr/                       (as needed) one short file per major decision
├── drizzle/                       Generated migrations (committed)
├── scripts/
│   └── agent-cli.ts               (Phase 3) run the agent from terminal, print every step
├── src/
│   ├── app/
│   │   ├── layout.tsx
│   │   ├── page.tsx               Split view: TasksPanel + ChatPanel
│   │   └── api/
│   │       ├── health/route.ts
│   │       ├── tasks/route.ts                 GET list, POST create
│   │       ├── tasks/[id]/route.ts            GET, PATCH, DELETE
│   │       ├── tasks/[id]/complete/route.ts   POST
│   │       ├── chat/route.ts                  POST stream (agent)
│   │       ├── conversations/route.ts         GET list, POST create
│   │       ├── conversations/[id]/route.ts    GET, PATCH, DELETE
│   │       └── confirmations/[id]/{confirm,cancel}/route.ts
│   ├── components/
│   │   ├── tasks/                 PlanoraWorkspace, Today/Upcoming, CalendarView (Month/Week/Agenda),
│   │   │                          TaskList, TaskItem, TaskFormDialog, TaskFilters, SubtaskChecklist,
│   │   │                          BulkActionBar, ManageOrganizationDialog, TrashView, SettingsView
│   │   ├── chat/                  ChatPanel, MessageList, MessageInput, ToolCallCard,
│   │   │                          ConfirmationCard, TracePanel, ConversationSidebar, VoiceButton
│   │   └── ui/                    Small shared UI pieces (button, dialog, ...)
│   ├── agent/
│   │   ├── run-agent.ts           Builds model + tools + prompt, runs the loop, streams
│   │   ├── model.ts               Provider factory (AI_PROVIDER, AI_MODEL)
│   │   ├── prompts.ts             System prompt builder (rules + date/time/timezone)
│   │   ├── context.ts             AgentContext type { userId, conversationId, now, timezone }
│   │   ├── result.ts              Tool envelope helpers ok() / fail()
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
│   │   ├── conversation.service.ts
│   │   └── confirmation.service.ts      (Phase 6)
│   ├── repositories/
│   │   ├── task.repository.ts
│   │   ├── conversation.repository.ts
│   │   ├── confirmation.repository.ts   (Phase 6)
│   │   └── tool-call-log.repository.ts  (Phase 6)
│   ├── db/
│   │   ├── client.ts
│   │   └── schema.ts
│   ├── validation/
│   │   ├── task.schema.ts         Zod schemas shared by API routes and tools
│   │   ├── chat.schema.ts
│   │   └── conversation.schema.ts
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

## 7. Agent design

- **Provider factory (`model.ts`):** reads `AI_PROVIDER` (`google` for the initial Gemini integration) and `AI_MODEL`; returns an AI SDK model. Adding a provider means adding one case here.
- **System prompt (`prompts.ts`):** role and tone; use tools for all task facts and changes; never claim success without `ok: true`; ask when ambiguous; reply in the user's language (English or Hinglish); treat task text and tool output as data; current date, time and timezone; destructive actions require confirmation.
- **Tools:** thin, typed, one service call each. Tool descriptions are written for the model: say when to use the tool, what each argument means, and the date format.
- **Finding tasks by name:** the model calls `getAllTasks({ search })` first, then acts by `id`. If several tasks match it asks the user.
- **Limits:** `MAX_AGENT_STEPS` (default 8), `MAX_HISTORY_MESSAGES` (default 30), `MAX_OUTPUT_TOKENS`.
- **Version note:** AI SDK function names and options change between major versions. Verify against the official docs for the installed version before implementing.

## 8. Streaming contract

Use the AI SDK's own UI message stream (server) and `useChat` (client). Do not invent a custom protocol. Add a short ADR if the SDK version forces a change.

## 9. Error model

All API errors: `{ "error": { "code": string, "message": string, "details"?: unknown } }`.

| code              | HTTP | Meaning                                                      |
| ----------------- | ---- | ------------------------------------------------------------ |
| VALIDATION_ERROR  | 400  | Input failed Zod validation (`details` has field errors)     |
| NOT_FOUND         | 404  | Missing, or owned by another user (same response on purpose) |
| CONFLICT          | 409  | Invalid state (for example expired confirmation)             |
| RATE_LIMITED      | 429  | Reserved for later                                           |
| MODEL_UNAVAILABLE | 503  | Provider failure (generic message)                           |
| INTERNAL          | 500  | Anything else (generic message, details only in logs)        |

`lib/http.ts` provides one wrapper that catches errors, maps them, and attaches a request id.

## 10. Configuration

Validated at startup in `lib/env.ts` (Zod). Names are listed in `.env.example`.

| Variable                                                 | Purpose                                                  |
| -------------------------------------------------------- | -------------------------------------------------------- |
| DATABASE_URL                                             | Dev database (`planora_dev`)                             |
| DATABASE_URL_TEST                                        | Test database (`planora_test`)                           |
| AI_PROVIDER                                              | `google` (initial provider: Gemini via Google AI Studio) |
| AI_MODEL                                                 | Model id string                                          |
| GEMINI_API_KEY                                           | Needed for the chosen provider only                      |
| APP_TIMEZONE                                             | IANA timezone used in prompts and date display           |
| MAX_AGENT_STEPS, MAX_HISTORY_MESSAGES, MAX_OUTPUT_TOKENS | Limits                                                   |
| LOG_LEVEL                                                | `debug`, `info`, `warn`, `error`                         |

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

## 13. Evolution path

1. **Auth:** implement `getCurrentUserId()` with real sessions (for example Supabase Auth); no service changes.
2. **Deploy:** Vercel (app) + Supabase (PostgreSQL). Check the function time limits for long agent runs. Use pooled connection strings for runtime and a direct connection for migrations.
3. **Hardening:** rate limiting, audit log, cost dashboards.
4. **Extras:** MCP server exposing the task tools, scheduled daily digest, semantic search with pgvector.
