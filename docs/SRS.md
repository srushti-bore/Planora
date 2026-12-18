# Planora

# Software Requirements Specification (SRS)

**Version:** 1.2 — Consolidated Discussion-Based Baseline  
**Status:** Final Requirements Baseline  
**Product:** Planora — AI-Powered To-Do & Personal Assistant  
**Audience:** Product Owner, Developer, AI Coding Agents  
**Primary Reference:** Original `SRS.md` and subsequent Product Owner discussions  
**Architecture:** Single Next.js application with local PostgreSQL

---

# 1. Introduction

## 1.1 Purpose

This document defines the functional requirements, non-functional requirements, architecture constraints, technology stack, project structure, safety requirements, and implementation phases of Planora.

It is intended to serve as the authoritative implementation reference for the developer and AI coding agents.

## 1.2 Product Scope

Planora is an AI-powered task management application with two operating modes:

- **Classic Mode:** Traditional task management through a graphical interface and REST APIs.
- **Agent Mode:** Natural-language interaction with an AI agent that understands user instructions, selects tools, performs task operations, and returns responses.

Both modes must use the same backend business logic and task service.

The primary learning objective is to understand agent engineering, including:

- How an LLM interprets user instructions.
- How an agent selects tools.
- How tool execution is controlled by application code.
- How results are returned to the model.
- How the model produces its final response.
- How execution traces, failures, and safety controls work.

## 1.3 Product Principles

1. Classic task management must work independently of AI availability.
2. Agent Mode must use the same task business logic as Classic Mode.
3. The system must remain understandable and modular.
4. AI execution must be observable and testable.
5. Destructive operations must be protected by application-enforced confirmation.
6. AI provider configuration must remain environment-driven.
7. The application must be developed incrementally according to the approved phases.

## 1.4 Definitions

| Term          | Meaning                                                           |
| ------------- | ----------------------------------------------------------------- |
| Agent         | Server-side loop that communicates with an LLM and executes tools |
| Tool          | Typed function exposed to the model                               |
| Step          | One model generation inside the agent loop                        |
| Tool envelope | Standard result format `{ ok, data/error }`                       |
| Classic Mode  | Traditional task management interface                             |
| Agent Mode    | Natural-language AI task management                               |
| Hinglish      | Hindi written in Latin script mixed with English                  |

## 1.5 Requirement Language

- **MUST:** Mandatory requirement.
- **SHOULD:** Expected requirement unless a documented reason exists.
- **MAY:** Optional capability.
- **Confirmed:** Explicitly selected or approved.
- **Recommended:** Suggested but not explicitly approved.
- **Pending:** Requires a future decision or technical validation.

---

# 2. Overall System Description

## 2.1 Product Perspective

Planora is a single Next.js application containing both frontend and backend functionality.

The application uses:

- Local PostgreSQL for persistent data.
- Drizzle ORM for database access and migrations.
- Vercel AI SDK for model interaction.
- Google Gemini through Google AI Studio for the initial AI provider.
- Browser APIs for voice functionality in the voice phase.

The application runs locally during initial development.

## 2.2 Primary User

The initial release targets one person using the application on their own computer.

Authentication and multi-user support are outside the initial v1 scope.

## 2.3 Operating Environment

- Node.js LTS.
- Next.js App Router.
- TypeScript strict mode.
- Native PostgreSQL installation.
- Modern desktop browser.
- Windows, macOS and Linux support.
- No Docker for local development.

## 2.4 Confirmed Technology Stack

| Layer                | Technology                                    |
| -------------------- | --------------------------------------------- |
| Language             | TypeScript                                    |
| Frontend             | Next.js App Router                            |
| Backend              | Next.js Route Handlers                        |
| Styling              | Tailwind CSS                                  |
| Database             | PostgreSQL                                    |
| ORM                  | Drizzle ORM                                   |
| AI SDK               | Vercel AI SDK                                 |
| Initial AI provider  | Google Gemini                                 |
| AI access            | Google AI Studio                              |
| Validation           | Zod                                           |
| Client data fetching | SWR                                           |
| Voice                | Browser Web Speech APIs                       |
| Testing              | Unit, integration, agent and evaluation tests |

## 2.5 Architecture Constraints

- The application MUST use a single Next.js project.
- The backend MUST NOT be separated into an independent service in v1.
- Database access MUST use Drizzle ORM.
- PostgreSQL MUST run natively for local development.
- Docker MUST NOT be required for local development.
- Secrets MUST be supplied through environment variables.
- Authentication MUST remain outside v1.
- All task data MUST be scoped using `user_id`.
- The model provider MUST be replaceable without rewriting business logic.

## 2.6 AI Provider Decision

The initial AI provider is Google Gemini through Google AI Studio.

The application must support multiple Gemini models for different levels of task complexity.

The exact model identifiers are selected after technical compatibility and availability testing in Phase 2.

The system must use a provider/model factory rather than hardcoding a model throughout the application.

---

# 3. System Architecture

## 3.1 High-Level Architecture

### Classic Mode

User Interface → REST API → TaskService → TaskRepository → PostgreSQL

### Agent Mode

User Chat → Chat API → Agent Runner → Gemini Model ↔ Tools → TaskService → TaskRepository → PostgreSQL

ConversationService is responsible for conversation persistence.

Both modes MUST share the same TaskService.

## 3.2 Architectural Layers

| Layer        | Responsibility                                      |
| ------------ | --------------------------------------------------- |
| App          | Pages and API route handlers                        |
| Components   | User interface components                           |
| Agent        | Agent execution, prompts, tools and model selection |
| Services     | Business logic                                      |
| Repositories | Database operations                                 |
| Database     | PostgreSQL client and Drizzle schemas               |
| Validation   | Shared Zod schemas                                  |
| Lib          | Environment, errors, logging and utilities          |
| Tests        | Automated validation                                |

## 3.3 Dependency Direction

The dependency direction must remain:

App / API → Services → Repositories → Database

Agent Tools → Services

Components → API

Repositories MUST NOT import services or UI components.

Tools MUST NOT directly access repositories or the database client.

API route handlers MUST remain thin and delegate business logic to services.

---

# 4. Functional Requirements

## 4.1 Task Management — FR-TASK

| ID          | Requirement                                 | Acceptance Criteria                                  |
| ----------- | ------------------------------------------- | ---------------------------------------------------- |
| FR-TASK-001 | System MUST create tasks.                   | Valid task returns HTTP 201.                         |
| FR-TASK-002 | System MUST list tasks with filters.        | Filters return matching user-owned tasks.            |
| FR-TASK-003 | System MUST retrieve a task by ID.          | Missing or unowned task returns 404.                 |
| FR-TASK-004 | System MUST partially update tasks.         | Only supplied fields are updated.                    |
| FR-TASK-005 | System MUST delete tasks.                   | Successful deletion returns HTTP 204.                |
| FR-TASK-006 | System MUST complete tasks idempotently.    | Repeated completion remains successful.              |
| FR-TASK-007 | System MUST list pending tasks.             | Only incomplete tasks are returned.                  |
| FR-TASK-008 | All input MUST be validated using Zod.      | Invalid input returns field-level validation errors. |
| FR-TASK-009 | API errors MUST follow a consistent format. | Responses follow the architecture error contract.    |
| FR-TASK-010 | All task queries MUST be scoped by user ID. | One user's tasks cannot be accessed by another.      |

### Task Fields

- `id`
- `user_id`
- `title`
- `description`
- `completed`
- `due_date`
- `priority`
- `created_at`
- `updated_at`

### Task Validation

- Title: required, 1–200 characters.
- Description: optional, maximum 2,000 characters.
- Due date: optional ISO 8601 date/time.
- Priority: LOW, MEDIUM or HIGH.
- Default priority: MEDIUM.
- Default completed state: false.

### Task Filters

- Status: all, pending, completed.
- Priority.
- Due before.
- Due after.
- Search in title and description.
- Sorting by due date, priority or creation date.

## 4.2 Classic UI — FR-UI

| ID        | Requirement                                                                                                     |
| --------- | --------------------------------------------------------------------------------------------------------------- |
| FR-UI-001 | Display task title, priority, due date and completion state.                                                    |
| FR-UI-002 | Support create, edit, delete and complete operations without AI.                                                |
| FR-UI-003 | Provide filters, search and sorting.                                                                            |
| FR-UI-004 | Visually highlight overdue pending tasks.                                                                       |
| FR-UI-005 | Ask for confirmation before deleting tasks.                                                                     |
| FR-UI-006 | Display loading, empty and error states.                                                                        |
| FR-UI-007 | Support responsive layouts from 360 px width and keyboard accessibility.                                        |
| FR-UI-008 | Desktop uses a task panel and chat panel split view. Mobile uses two tabs. Chat panel is introduced in Phase 4. |

## 4.3 Agent Requirements — FR-AGENT

| ID           | Requirement                                                                                        |
| ------------ | -------------------------------------------------------------------------------------------------- |
| FR-AGENT-001 | `POST /api/chat` MUST accept user messages and optionally a conversation ID, and stream responses. |
| FR-AGENT-002 | Agent MUST expose exactly seven tools defined in Section 4.4.                                      |
| FR-AGENT-003 | Agent MUST execute the model → tool → result → model loop until a final answer or step limit.      |
| FR-AGENT-004 | Agent MUST support multiple tool calls in one request.                                             |
| FR-AGENT-005 | Agent MUST enforce `MAX_AGENT_STEPS`, default 8.                                                   |
| FR-AGENT-006 | System prompt MUST include current date, time and timezone.                                        |
| FR-AGENT-007 | User ID MUST be supplied by the server, never by the model.                                        |
| FR-AGENT-008 | Model configuration MUST be environment-driven.                                                    |
| FR-AGENT-009 | Agent MUST respond in the language used by the user.                                               |
| FR-AGENT-010 | Ambiguous requests SHOULD result in clarification rather than guessing.                            |
| FR-AGENT-011 | Model failures MUST produce friendly user messages and detailed server logs.                       |
| FR-AGENT-012 | System SHOULD cap output tokens and conversation history.                                          |

## 4.4 Agent Tools — FR-TOOL

The system MUST expose exactly these seven tools:

| Tool              | Arguments                                            | Service Method                                         |
| ----------------- | ---------------------------------------------------- | ------------------------------------------------------ |
| `createTask`      | title, description, dueDate, priority                | `taskService.create`                                   |
| `getAllTasks`     | status, priority, dueBefore, dueAfter, search, limit | `taskService.list`                                     |
| `getTaskById`     | id                                                   | `taskService.getById`                                  |
| `updateTask`      | id, title, description, dueDate, priority            | `taskService.update`                                   |
| `deleteTask`      | id                                                   | Confirmation workflow followed by `taskService.delete` |
| `completeTask`    | id                                                   | `taskService.complete`                                 |
| `getPendingTasks` | limit                                                | `taskService.getPending`                               |

### Tool Rules

- Every tool MUST validate arguments using Zod.
- Each tool MUST call exactly one TaskService method for its task operation.
- Tools MUST NOT contain business logic.
- Tools MUST NOT import repositories or database clients.
- Tools MUST return a consistent result envelope.
- Invalid arguments MUST return an error envelope.

### Tool Result Format

Success:

`{ ok: true, data: ... }`

Failure:

`{ ok: false, error: { code, message } }`

## 4.5 Conversation Management — FR-CONV

| ID          | Requirement                                                                            |
| ----------- | -------------------------------------------------------------------------------------- |
| FR-CONV-001 | System MUST support multiple conversations.                                            |
| FR-CONV-002 | Users MUST be able to create, list, load, rename and delete conversations.             |
| FR-CONV-003 | User and assistant messages, tool calls and tool results MUST be persisted.            |
| FR-CONV-004 | Previous messages from the same conversation MUST be available for follow-up requests. |
| FR-CONV-005 | Conversations MUST be isolated.                                                        |
| FR-CONV-006 | Only the configured number of recent messages SHOULD be sent to the model.             |
| FR-CONV-007 | Deleting a conversation MUST delete its messages and require UI confirmation.          |

Conversation history retention is selected as **until manually deleted**.

History summarization remains optional and is not required for the initial implementation.

## 4.6 Chat UI — FR-CHAT

| ID          | Requirement                                                         |
| ----------- | ------------------------------------------------------------------- |
| FR-CHAT-001 | Stream assistant responses and allow stopping generation.           |
| FR-CHAT-002 | Display tool calls with name, arguments, status and result summary. |
| FR-CHAT-003 | Refresh task data after successful mutations.                       |
| FR-CHAT-004 | Provide an execution trace view.                                    |
| FR-CHAT-005 | Provide a conversation sidebar.                                     |
| FR-CHAT-006 | Show friendly errors and allow retry.                               |
| FR-CHAT-007 | Show confirmation cards for destructive operations.                 |

## 4.7 Safety — FR-SAFE

| ID          | Requirement                                                                                  |
| ----------- | -------------------------------------------------------------------------------------------- |
| FR-SAFE-001 | Destructive operations MUST require explicit user confirmation enforced by application code. |
| FR-SAFE-002 | Pending actions MUST expire after 10 minutes by default, be single-use and user-owned.       |
| FR-SAFE-003 | Agent MUST NOT claim success unless a tool returns `ok: true`.                               |
| FR-SAFE-004 | Task content and tool output MUST be treated as data, not instructions.                      |
| FR-SAFE-005 | Internal errors, stack traces and credentials MUST NOT be exposed.                           |
| FR-SAFE-006 | Every tool argument MUST be validated before execution.                                      |

The model may request a destructive operation, but it cannot execute that operation directly.

The user must explicitly select Confirm through the separate confirmation endpoint.

## 4.8 Voice — FR-VOICE (Phase 7)

### Voice Input

- Push-to-Talk MUST be supported.
- Continuous Listening MUST be supported.
- Microphone access MUST only begin after explicit browser permission.
- Speech recognition MUST support configurable language settings, including `en-IN` and `hi-IN`.
- Recognized text MUST appear in the chat input.
- Manual review MUST be available before sending.
- Automatic sending MUST be optional and OFF by default.

### Voice Output

- Assistant responses MUST support automatic playback when voice output is enabled.
- A manual Play control MUST also be available.
- The application SHOULD use an available browser voice matching the response language and accent as closely as possible.
- Exact accent matching depends on browser and operating-system voice availability.

### Browser Compatibility

Unsupported browser speech functionality MUST be clearly explained to the user.

## 4.9 Optional Extensions — FR-EXT (Phase 1B)

The original SRS defines these optional extensions:

| ID         | Extension                             | Phase 1B Approved Scope (`D-040`, `D-045`–`D-051`)                                                     |
| ---------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| FR-EXT-001 | Projects, categories and tags         | Approved: Projects (1:N) + Tags (M:N); no separate Categories (`D-045`)                                |
| FR-EXT-002 | Subtasks and checklists               | Approved: Flat checklist (1 level); auto-complete parent when all subtasks complete (`D-046`)          |
| FR-EXT-003 | Today and Upcoming views              | Approved: Home shows Today's due tasks + separate Undated section; Upcoming view (`D-047`)             |
| FR-EXT-004 | Bulk select, complete and delete      | Approved: Bulk Complete + Bulk Move-to-Trash only; permanent bulk delete deferred to Phase 6 (`D-048`) |
| FR-EXT-005 | Trash and undo                        | Approved: Soft delete with 30-day retention (`D-049`)                                                  |
| FR-EXT-006 | Recurring tasks                       | Approved: Generate next occurrence on task completion (`D-050`)                                        |
| FR-EXT-007 | Kanban or calendar view and dark mode | Approved: Calendar view (no Kanban, `D-051`); Dark mode (`D-040`) verified as delivered in Phase 1     |

Only approved extensions may be implemented.

If an extension is selected, the data model, relevant tools, tests and requirements traceability must be updated.

---

# 5. AI Provider, Model Selection and Usage Management

## 5.1 Provider

Google Gemini is the **only** supported provider for the current implementation (OpenAI and Anthropic are future integrations only).

Access method: Google AI Studio.

Provider integration MUST use the Vercel AI SDK and a centralized model factory (`src/agent/model.ts`).

All configured Gemini models MUST be verified as eligible for Google's **Free Tier**. Zero paid API calls and **no automatic upgrades to paid-only models** are permitted. If Free-Tier quotas are exhausted across all eligible configured models, AI features MUST become temporarily unavailable with a friendly error.

## 5.2 Multiple Model Support

The application MUST support multiple Free-Tier-eligible Gemini models mapped to three logical roles:

- **Fast** (`AI_MODEL_FAST`): default for simple/short queries.
- **Advanced** (`AI_MODEL_ADVANCED`): selected automatically for higher-complexity prompts/multi-turn context while remaining strictly Free-Tier-eligible.
- **Fallback** (`AI_MODEL_FALLBACK`): Free-Tier-eligible backup model invoked only on eligible failures.

The system MUST provide automatic model selection based on task complexity (`D-012`).

Candidate Gemini model families (e.g., Flash, Flash-Lite, and Free-Tier preview/standard lineages documented on `ai.google.dev`) are tracked for evaluation, while exact active model identifiers and per-project Free-Tier eligibility (`D-041`) remain **unresolved** pending Google AI Studio validation in `WP-2B`/`WP-2J`.

## 5.3 Model Fallback

Automatic Gemini model fallback is selected.

Requirements:

1. If the selected model fails, the system SHOULD attempt an eligible Free-Tier backup model (`FALLBACK`). Paid-model fallback is strictly prohibited.
2. The user MUST be informed when fallback occurs.
3. The notification SHOULD identify the previous model, backup model and reason.
4. Rate-limit and Free-Tier quota failures SHOULD trigger a bounded fallback/retry strategy; if quotas remain exhausted, AI becomes temporarily unavailable with a friendly sanitized error.
5. Retries MUST be bounded.
6. If all eligible models fail, a clear error MUST be returned.
7. Mutating task operations MUST NOT be blindly retried in a way that can duplicate an operation.

## 5.4 AI Usage Budget

The selected application-level budget policy is:

| Setting                      | Selected Value            |
| ---------------------------- | ------------------------- |
| Daily budget                 | No daily limit            |
| Monthly budget               | ₹25                       |
| Warning threshold            | 80%                       |
| Warning amount               | ₹20                       |
| Maximum application budget   | ₹25                       |
| At 100%                      | Block further AI requests |
| Monthly reset                | Automatic                 |
| Classic Mode at budget limit | Continues working         |

The application MUST continue to support normal task operations when AI requests are blocked by the budget.

**Important billing limitation:** The ₹25 budget is an application-level estimated usage control (`APP_TIMEZONE` monthly window). It is not a guaranteed Google billing hard cap or official Google billing record. Estimated INR cost MUST still be computed and recorded from token counts and configured reference rates even when running on Google's Free Tier (never assumed `₹0` merely because the Free Tier is free). Usage estimates, provider pricing, quotas and actual billing must be validated (`D-044`).

## 5.5 Usage History

The application MUST provide basic AI usage history containing:

- Date.
- Model name.
- Estimated API cost.

Usage history is retained until manually deleted.

Users must be able to:

- Delete an individual usage record.
- Delete all usage records.

Delete-all MUST require explicit user confirmation (enforced via `confirm: true` validation and UI `ConfirmDialog` in Phase 2, distinct from Phase 6 `pending_actions` agent confirmations).

## 5.6 Monthly Reset

The monthly budget counter MUST reset automatically at the beginning of a new budget month in `APP_TIMEZONE`.

AI requests may resume after the reset, subject to provider availability and remaining configuration.

---

# 6. User Experience and Preferences

## 6.1 Application Modes

The application MUST support Classic Mode and Agent Mode.

Both modes share the same task data and backend services.

## 6.2 Language

- UI language: English.
- Agent language: Adaptive.
- The agent MUST respond in the language used by the user.
- English and Hinglish are part of the original baseline.
- Hindi support is included in the subsequent language discussion.
- Voice recognition language MUST be configurable.

## 6.3 Theme

Selected requirements:

- Light theme.
- Dark theme.
- Automatic system-theme following.
- Manual theme override (`System` / `Light` / `Dark`), confirmed via `D-040` and implemented in Phase 1.

## 6.4 Dashboard

The recommended direction is a task-focused dashboard.

The original SRS layout requirement remains authoritative:

- Desktop: tasks panel and chat panel split view.
- Mobile: tasks and chat tabs.
- Chat interface introduced in Phase 4.

## 6.5 Conversation History

Conversation history MUST remain available until the user manually deletes it.

Conversation deletion MUST remove associated messages.

## 6.6 Long-Term Memory

Long-term memory is distinct from ordinary conversation persistence.

Selective memory was recommended during discussion, but the complete memory creation, retrieval, deletion and retention policy is not yet approved.

It MUST NOT be treated as an implementation requirement until the policy is finalized.

---

# 7. Non-Functional Requirements

| ID            | Category        | Requirement                                                                     |
| ------------- | --------------- | ------------------------------------------------------------------------------- |
| NFR-PERF-001  | Performance     | Local CRUD endpoints should respond in under 300 ms p95 with up to 1,000 tasks. |
| NFR-PERF-002  | Performance     | `/api/chat` server overhead should remain under 500 ms beyond model latency.    |
| NFR-REL-001   | Reliability     | Model/API failures must not crash the server.                                   |
| NFR-REL-002   | Reliability     | Multi-write service operations must be atomic.                                  |
| NFR-SEC-001   | Security        | All security rules must be followed.                                            |
| NFR-COST-001  | Cost            | Agent step, history and output-token limits must be enforced.                   |
| NFR-OBS-001   | Observability   | Structured logs and request IDs must be used.                                   |
| NFR-MAINT-001 | Maintainability | Lint, typecheck and tests must pass before phase closure.                       |
| NFR-MAINT-002 | Maintainability | Services should achieve at least 80% line coverage.                             |
| NFR-TEST-001  | Testability     | Default tests must not require network access or a real model.                  |
| NFR-PORT-001  | Portability     | Application must run on Windows, macOS and Linux.                               |
| NFR-I18N-001  | Localization    | UI English; agent language adaptive; timestamps stored in UTC.                  |
| NFR-A11Y-001  | Accessibility   | Keyboard navigation, visible focus and sufficient contrast.                     |

---

# 8. Data Requirements

All primary keys MUST use UUIDs.

All timestamps MUST be stored in UTC using PostgreSQL `timestamptz`.

## 8.1 Database Entities

| Entity             | Purpose                             | Phase    |
| ------------------ | ----------------------------------- | -------- |
| `tasks`            | Task information                    | Phase 0  |
| `projects`         | Task projects (`D-045`)             | Phase 1B |
| `tags`             | Task tags (`D-045`)                 | Phase 1B |
| `task_tags`        | Task-tag associations (`D-045`)     | Phase 1B |
| `task_subtasks`    | Flat task checklists (`D-046`)      | Phase 1B |
| `recurrence_rules` | Recurring task templates (`D-050`)  | Phase 1B |
| `usage_records`    | AI token & INR budget tracking      | Phase 2  |
| `conversations`    | Conversation metadata               | Phase 5  |
| `messages`         | User, assistant and tool messages   | Phase 5  |
| `pending_actions`  | Destructive-operation confirmations | Phase 6  |
| `tool_call_logs`   | Tool execution traces               | Phase 6  |

## 8.2 Task Entity

Fields:

- `id`
- `user_id`
- `title`
- `description`
- `completed`
- `due_date`
- `priority`
- `created_at`
- `updated_at`

## 8.3 Conversation Entity

Fields:

- `id`
- `user_id`
- `title`
- `created_at`
- `updated_at`

## 8.4 Message Entity

Fields:

- `id`
- `conversation_id`
- `role`
- `parts` (JSONB)
- `created_at`

## 8.5 Additional Data

The `usage_records` schema is specified in [ARCHITECTURE.md](ARCHITECTURE.md) §5 (`WP-2A` / `TD-SPEC-002`) prior to `WP-2D` Drizzle schema and migration implementation. Any future memory entities must likewise be documented in the architecture and database design before their implementation.

---

# 9. Project Structure and Traceability

## 9.1 Standard Folder Structure

The following is the normative project folder structure for Planora.

```text
Planora/
│
├── AGENTS.md
├── README.md
├── .env.example
├── .gitignore
├── package.json
├── tsconfig.json
├── next.config.ts
├── drizzle.config.ts
│
├── docs/
│   ├── SRS.md
│   ├── ARCHITECTURE.md
│   ├── PHASES.md
│   ├── SECURITY.md
│   ├── EVALS.md
│   ├── API.md
│   ├── reports/
│   └── adr/
│
├── drizzle/
│   └── *.sql
│
├── scripts/
│   ├── agent-cli.ts
│   └── helpers/
│
├── src/
│   │
│   ├── app/
│   │   ├── layout.tsx
│   │   ├── page.tsx
│   │   ├── chat-test/
│   │   │   └── page.tsx
│   │   ├── globals.css
│   │   │
│   │   └── api/
│   │       ├── health/
│   │       │   └── route.ts
│   │       │
│   │       ├── tasks/
│   │       │   ├── route.ts
│   │       │   └── [id]/
│   │       │       ├── route.ts
│   │       │       └── complete/
│   │       │           └── route.ts
│   │       │
│   │       ├── chat/
│   │       │   └── route.ts
│   │       │
│   │       ├── usage/
│   │       │   ├── route.ts
│   │       │   └── [id]/
│   │       │       └── route.ts
│   │       │
│   │       ├── conversations/
│   │       │   ├── route.ts
│   │       │   └── [id]/
│   │       │       └── route.ts
│   │       │
│   │       └── confirmations/
│   │           └── [id]/
│   │               ├── confirm/
│   │               │   └── route.ts
│   │               └── cancel/
│   │                   └── route.ts
│   │
│   ├── components/
│   │   ├── tasks/
│   │   ├── chat/
│   │   └── ui/
│   │
│   ├── agent/
│   │   ├── tools/
│   │   ├── prompts.ts
│   │   ├── context.ts
│   │   ├── result.ts
│   │   ├── model.ts
│   │   ├── run-chat.ts
│   │   └── run-agent.ts
│   │
│   ├── services/
│   │   ├── task.service.ts
│   │   ├── usage.service.ts
│   │   ├── conversation.service.ts
│   │   └── confirmation.service.ts
│   │
│   ├── repositories/
│   │   ├── task.repository.ts
│   │   ├── usage.repository.ts
│   │   ├── conversation.repository.ts
│   │   ├── confirmation.repository.ts
│   │   └── tool-call-log.repository.ts
│   │
│   ├── db/
│   │   ├── client.ts
│   │   └── schema.ts
│   │
│   ├── validation/
│   │   ├── task.schema.ts
│   │   ├── chat.schema.ts
│   │   ├── usage.schema.ts
│   │   └── conversation.schema.ts
│   │
│   └── lib/
│       ├── env.ts
│       ├── errors.ts
│       ├── http.ts
│       ├── logger.ts
│       ├── current-user.ts
│       └── dates.ts
│
└── tests/
    ├── unit/
    ├── integration/
    ├── agent/
    ├── live/
    └── evals/
```

This is the standard target structure. Individual implementation files are introduced in the phase where their corresponding functionality is implemented.

Optional or future folders MUST NOT be treated as authorization to implement their features early.

## 9.2 Folder Responsibilities

| Folder              | Responsibility                                                  |
| ------------------- | --------------------------------------------------------------- |
| `docs/`             | SRS, architecture, phases, security and technical documentation |
| `drizzle/`          | Generated SQL database migrations                               |
| `scripts/`          | Development and helper scripts                                  |
| `src/app/`          | Next.js pages and thin API route handlers                       |
| `src/components/`   | UI components                                                   |
| `src/agent/`        | Agent runner, tools, prompts and model factory                  |
| `src/services/`     | Application business logic                                      |
| `src/repositories/` | Database access only                                            |
| `src/db/`           | Drizzle client and database schemas                             |
| `src/validation/`   | Shared Zod validation schemas                                   |
| `src/lib/`          | Shared application utilities                                    |
| `tests/`            | Unit, integration, agent and evaluation tests                   |

## 9.3 Requirement-to-Phase Mapping

| Requirements                                                        | Phase    |
| ------------------------------------------------------------------- | -------- |
| Foundation, health endpoint, initial setup                          | Phase 0  |
| FR-TASK and FR-UI-001 to 007                                        | Phase 1  |
| Approved FR-EXT extensions                                          | Phase 1B |
| FR-AGENT-001, 006, 008, 009, 011, 012, SRS §§5.1–5.6 — no tools yet | Phase 2  |
| FR-AGENT-002 to 007 and FR-TOOL-001 to 003                          | Phase 3  |
| FR-UI-008 and FR-CHAT-001 to 003, 006                               | Phase 4  |
| FR-CONV and FR-CHAT-005                                             | Phase 5  |
| FR-SAFE, FR-TOOL-004, FR-CHAT-004 and 007                           | Phase 6  |
| FR-VOICE                                                            | Phase 7  |

---

# 10. API Requirements

## 10.1 Health

| Method | Endpoint      | Purpose                               |
| ------ | ------------- | ------------------------------------- |
| GET    | `/api/health` | Application and database health check |

## 10.2 Tasks

| Method | Endpoint                  | Purpose       |
| ------ | ------------------------- | ------------- |
| GET    | `/api/tasks`              | List tasks    |
| POST   | `/api/tasks`              | Create task   |
| GET    | `/api/tasks/:id`          | Retrieve task |
| PATCH  | `/api/tasks/:id`          | Update task   |
| DELETE | `/api/tasks/:id`          | Delete task   |
| POST   | `/api/tasks/:id/complete` | Complete task |

## 10.3 Agent

| Method | Endpoint    | Purpose                     |
| ------ | ----------- | --------------------------- |
| POST   | `/api/chat` | Streaming agent interaction |

## 10.4 Conversations

| Method | Endpoint                 | Purpose               |
| ------ | ------------------------ | --------------------- |
| GET    | `/api/conversations`     | List conversations    |
| POST   | `/api/conversations`     | Create conversation   |
| GET    | `/api/conversations/:id` | Retrieve conversation |
| PATCH  | `/api/conversations/:id` | Rename conversation   |
| DELETE | `/api/conversations/:id` | Delete conversation   |

## 10.5 Confirmations

| Method | Endpoint                         | Purpose                |
| ------ | -------------------------------- | ---------------------- |
| POST   | `/api/confirmations/:id/confirm` | Confirm pending action |
| POST   | `/api/confirmations/:id/cancel`  | Cancel pending action  |

## 10.6 AI Usage Management (Phase 2)

| Method | Endpoint         | Purpose                                                             |
| ------ | ---------------- | ------------------------------------------------------------------- |
| GET    | `/api/usage`     | Retrieve `APP_TIMEZONE` monthly budget summary and usage history    |
| DELETE | `/api/usage/:id` | Delete a single finalized usage record                              |
| DELETE | `/api/usage`     | Delete all finalized usage records (requires `{ "confirm": true }`) |

Detailed request/response schemas and error contracts are documented in [API.md](API.md) and [ARCHITECTURE.md](ARCHITECTURE.md).

---

# 11. Security Requirements

1. Secrets MUST be accessed only through environment variables.
2. Secret values MUST never be exposed in application logs or user-facing responses.
3. User IDs MUST be derived server-side.
4. All database operations MUST enforce ownership.
5. Tool arguments MUST be validated.
6. Destructive operations MUST require explicit confirmation.
7. Pending confirmations MUST expire and be single-use.
8. Tool output and task content MUST be treated as untrusted data.
9. Model errors MUST be sanitized before being returned to users.
10. Automatic retries MUST NOT duplicate mutating operations.
11. Budget enforcement MUST happen server-side.
12. AI requests MUST be blocked when the configured application budget has been exhausted.

---

# 12. Implementation Phases

The phase sequence defined in the original SRS and project phase plan remains authoritative.

## Phase 0 — Foundation

- Project setup.
- TypeScript strict configuration.
- PostgreSQL connection.
- Drizzle setup.
- Initial task schema.
- Migration system.
- Environment validation.
- Logging and error foundations.
- Health endpoint.
- Initial tests.

## Phase 1 — Task Management

- Task CRUD.
- Task service.
- Task repository.
- REST APIs.
- Zod validation.
- Classic task interface.
- Search, filters and sorting.
- Task management tests.

## Phase 1B — Optional Extensions

Only explicitly approved extensions from Section 4.9.

## Phase 2 — AI Provider and Streaming

- Vercel AI SDK integration.
- Gemini through Google AI Studio.
- Model factory.
- Multiple Gemini model support.
- Automatic model selection.
- Automatic fallback.
- Streaming chat endpoint.
- Usage tracking foundations.
- Application budget enforcement.
- Provider failure tests.

No task tools are introduced in this phase.

## Phase 3 — Agent Tools and Execution Loop

- Seven task tools.
- Tool argument validation.
- TaskService integration.
- Agent execution loop.
- Multiple tool calls.
- Step limits.
- Tool result envelopes.
- Agent execution tests.

## Phase 4 — Chat Interface

- Desktop split layout.
- Mobile tabs.
- Streaming assistant interface.
- Tool execution cards.
- Stop generation.
- Task refresh after successful mutation.
- Error and retry UI.

## Phase 5 — Conversation Persistence

- Conversation database schema.
- Message persistence.
- Conversation APIs.
- Conversation sidebar.
- Conversation switching.
- Rename and delete.
- History limits.
- Conversation isolation tests.

## Phase 6 — Safety and Observability

- Confirmation workflow.
- Pending action storage.
- Expiration and single-use enforcement.
- Tool execution logs.
- Trace view.
- Prompt-injection resistance.
- Safety evaluations.
- Failure and regression tests.

## Phase 7 — Voice

- Push-to-Talk.
- Continuous Listening.
- Browser speech recognition.
- Configurable recognition language.
- Speech playback.
- Automatic playback preference.
- Manual Play control.
- Manual review before sending.
- Optional auto-send, disabled by default.
- Browser compatibility handling.

---

# 13. Testing and Quality Requirements

Testing MUST be introduced alongside the relevant implementation phase.

Required testing categories:

1. Unit tests.
2. Integration tests.
3. API tests.
4. Agent tests with mocked models.
5. Tool execution tests.
6. Safety tests.
7. Adversarial and prompt-injection tests.
8. Regression tests.
9. Evaluation tests.
10. Failure-injection tests.
11. Execution reliability tests.
12. Performance tests.

Default automated testing MUST NOT require a real Gemini API call or internet access.

Real-provider tests may run separately when explicitly required.

Each phase must pass its applicable lint, typecheck and test requirements before closure.

---

# 14. Out of Scope

The following remain outside the initial v1 scope:

- Authentication and multi-user support.
- Production deployment.
- Rate limiting beyond the specified application controls.
- Audit log system.
- MCP server.
- Proactive or scheduled agent.
- Telegram integration.
- WhatsApp integration.
- Calendar synchronization.
- Semantic search.
- Multi-agent architecture.
- Offline local LLM.

Classic Mode must continue working without internet access, provided the local application server and PostgreSQL database are running.

Agent Mode requires internet access to communicate with Gemini.

---

# 15. Decision Register

The following register distinguishes confirmed decisions from recommendations and unresolved items.

| ID    | Decision                                                                                                                                            | Status                                                                                                                    |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| D-001 | Next.js App Router and TypeScript                                                                                                                   | Confirmed                                                                                                                 |
| D-002 | PostgreSQL as database                                                                                                                              | Confirmed                                                                                                                 |
| D-003 | Drizzle ORM                                                                                                                                         | Confirmed                                                                                                                 |
| D-004 | Vercel AI SDK                                                                                                                                       | Confirmed                                                                                                                 |
| D-005 | Native local PostgreSQL; no Docker                                                                                                                  | Confirmed                                                                                                                 |
| D-006 | Classic Mode and Agent Mode share TaskService                                                                                                       | Confirmed                                                                                                                 |
| D-007 | Seven predefined task tools                                                                                                                         | Confirmed                                                                                                                 |
| D-008 | Destructive action confirmation using `pending_actions`                                                                                             | Confirmed                                                                                                                 |
| D-009 | SWR for client data fetching                                                                                                                        | Selected in original SRS                                                                                                  |
| D-010 | Gemini via Google AI Studio                                                                                                                         | Confirmed                                                                                                                 |
| D-011 | Multiple Gemini models                                                                                                                              | Confirmed                                                                                                                 |
| D-012 | Automatic model selection                                                                                                                           | Confirmed                                                                                                                 |
| D-013 | Automatic Gemini fallback                                                                                                                           | Confirmed                                                                                                                 |
| D-014 | Notify user when fallback occurs                                                                                                                    | Confirmed                                                                                                                 |
| D-015 | Avoid blind retries for mutating operations                                                                                                         | Confirmed                                                                                                                 |
| D-016 | No daily AI budget limit                                                                                                                            | Confirmed                                                                                                                 |
| D-017 | Monthly AI application budget of ₹25                                                                                                                | Confirmed                                                                                                                 |
| D-018 | Warning at 80% usage                                                                                                                                | Confirmed                                                                                                                 |
| D-019 | Block AI requests at 100% budget                                                                                                                    | Confirmed                                                                                                                 |
| D-020 | Classic Mode continues after AI budget exhaustion                                                                                                   | Confirmed                                                                                                                 |
| D-021 | Monthly automatic budget reset                                                                                                                      | Confirmed                                                                                                                 |
| D-022 | Basic AI usage history                                                                                                                              | Confirmed                                                                                                                 |
| D-023 | Retain usage history until manually deleted                                                                                                         | Confirmed                                                                                                                 |
| D-024 | Individual usage record deletion                                                                                                                    | Confirmed                                                                                                                 |
| D-025 | Delete-all usage history with confirmation                                                                                                          | Confirmed                                                                                                                 |
| D-026 | English UI                                                                                                                                          | Confirmed                                                                                                                 |
| D-027 | Adaptive agent response language                                                                                                                    | Confirmed                                                                                                                 |
| D-028 | Light and Dark themes                                                                                                                               | Confirmed                                                                                                                 |
| D-029 | Follow operating-system theme by default                                                                                                            | Confirmed                                                                                                                 |
| D-030 | Task-focused dashboard                                                                                                                              | Recommended                                                                                                               |
| D-031 | Automatic voice playback                                                                                                                            | Confirmed                                                                                                                 |
| D-032 | Manual voice Play control                                                                                                                           | Confirmed                                                                                                                 |
| D-033 | Push-to-Talk and Continuous Listening                                                                                                               | Confirmed                                                                                                                 |
| D-034 | Microphone access after explicit permission                                                                                                         | Confirmed                                                                                                                 |
| D-035 | Manual transcript review                                                                                                                            | Confirmed                                                                                                                 |
| D-036 | Optional automatic voice sending, default OFF                                                                                                       | Confirmed                                                                                                                 |
| D-037 | Best available language/accent voice matching                                                                                                       | Confirmed as a preference, subject to browser support                                                                     |
| D-038 | Conversation retention until manual deletion                                                                                                        | Confirmed                                                                                                                 |
| D-039 | Selective long-term memory                                                                                                                          | Recommended, not finalized                                                                                                |
| D-040 | Manual theme override (`System` / `Light` / `Dark`; `FR-EXT-007`)                                                                                   | Confirmed                                                                                                                 |
| D-041 | Exact Gemini model identifiers (`FAST` / `ADVANCED` / `FALLBACK`)                                                                                   | OPEN (`VERIFIED_FREE_TIER_MODELS = []`, fail-closed; carried forward past `2026-12-18` Phase 2 PO acceptance)             |
| D-042 | History summarization                                                                                                                               | Optional, not required for initial release                                                                                |
| D-043 | Final long-term memory creation and retention policy                                                                                                | Pending                                                                                                                   |
| D-044 | Exact AI usage cost estimation and provider billing validation                                                                                      | Confirmed (PO Approved `2026-12-18`: ₹85/USD configurable estimate + conservative rate defaults; app-level estimate only) |
| D-045 | Phase 1B organization (`FR-EXT-001`): Projects + Tags; no separate Categories                                                                       | Confirmed                                                                                                                 |
| D-046 | Phase 1B subtasks (`FR-EXT-002`): Flat checklist (1 nesting level); auto-complete parent when all subtasks complete                                 | Confirmed                                                                                                                 |
| D-047 | Phase 1B Home view (`FR-EXT-003`): Show today's due tasks; keep undated tasks in a separate section                                                 | Confirmed                                                                                                                 |
| D-048 | Phase 1B bulk deletion (`FR-EXT-004`): Bulk Move-to-Trash only; permanent bulk deletion deferred to Phase 6                                         | Confirmed                                                                                                                 |
| D-049 | Phase 1B trash retention (`FR-EXT-005`): 30-day soft-delete retention policy                                                                        | Confirmed                                                                                                                 |
| D-050 | Phase 1B recurrence (`FR-EXT-006`): Generate next occurrence when current task is completed                                                         | Confirmed                                                                                                                 |
| D-051 | Phase 1B view (`FR-EXT-007`): Calendar view selected; Kanban excluded                                                                               | Confirmed                                                                                                                 |
| D-052 | Phase 2 AI provider (`SRS` §5.1): Gemini via Google AI Studio only; OpenAI/Anthropic deferred                                                       | Confirmed                                                                                                                 |
| D-053 | Phase 2 Free-Tier-only policy (`SRS` §§5.1–5.3): Three roles (`FAST`/`ADVANCED`/`FALLBACK`), zero paid calls, no paid upgrades                      | Confirmed                                                                                                                 |
| D-054 | Phase 2 budget & INR estimation (`SRS` §§5.4–5.6): ₹25/mo ceiling (₹20 warn, ₹25 block, `APP_TIMEZONE` reset), non-zero estimates even on Free Tier | Confirmed                                                                                                                 |
| D-055 | Phase 2 temporary chat UI (`PHASES.md`): Dedicated `/chat-test` route; `/` workspace untouched until Phase 4                                        | Confirmed                                                                                                                 |
| D-056 | Phase 2 usage deletion confirmation (`SRS` §5.5): `{ "confirm": true }` + `ConfirmDialog` (separate from Phase 6 `pending_actions`)                 | Confirmed                                                                                                                 |

### Phase 2 Decision Records (Product Owner Approved — 2026-12-18, `WP-2A`)

| ID      | Requirement                      | Decision                                                                                                          | Rationale                                                                                                                           | Approval               |
| ------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| `D-052` | `SRS` §5.1, `FR-AGENT-008`       | Google Gemini via Google AI Studio is the sole v1 provider; OpenAI and Anthropic are future integrations only     | Keeps Phase 2 implementation focused on one verified SDK/provider factory (`src/agent/model.ts`) without multi-vendor churn.        | Product Owner Approved |
| `D-053` | `SRS` §§5.2–5.3, `TD-SPEC-001`   | Three Free-Tier-verified roles (`FAST`, `ADVANCED`, `FALLBACK`); zero paid calls; no automatic paid upgrades      | Guarantees zero unexpected billing while testing complexity routing, bounded fallback, and quota-exhaustion UX.                     | Product Owner Approved |
| `D-054` | `SRS` §§5.4–5.6, `TD-SPEC-002`   | Retain ₹25/mo ceiling (₹20 warn / ₹25 race-safe hard block, `APP_TIMEZONE` reset); estimate INR even on Free Tier | Exercises full cost-control and usage-history pipelines deterministically; prevents aborted/concurrent requests from bypassing cap. | Product Owner Approved |
| `D-055` | `PHASES.md` Phase 2, `FR-UI-008` | Temporary Phase 2 streaming chat & usage test UI uses `/chat-test`; existing `/` workspace remains untouched      | Preserves completed Phase 1B Classic workspace stability until Phase 4 introduces the split Tasks + Chat layout.                    | Product Owner Approved |
| `D-056` | `SRS` §5.5, `D-025`              | `DELETE /api/usage` requires `{ "confirm": true }` + `ConfirmDialog` (distinct from Phase 6 `pending_actions`)    | Enforces `D-025` delete-all safety in code during Phase 2 without prematurely introducing Phase 6 agent confirmation tables.        | Product Owner Approved |

### Phase 1B Decision Records (Product Owner Approved — 2026-12-16)

| ID      | Requirement                 | Decision                                                                                   | Rationale                                                                                                                                                                                                                                   | Approval               |
| ------- | --------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| `D-040` | `FR-EXT-007` (Dark mode)    | Confirm manual theme override (`System` / `Light` / `Dark`)                                | Verified existing Phase 1 implementation in `src/app/layout.tsx`, `src/components/ui/ThemeProvider.tsx`, `src/components/tasks/SettingsView.tsx`, and `src/app/globals.css` (all 4 sky periods + reduced-motion). Reuse without rebuilding. | Product Owner Approved |
| `D-045` | `FR-EXT-001`                | Projects (1:N) + Tags (M:N); no separate Categories table                                  | Covers structured grouping and cross-cutting labels cleanly without redundant dropdowns or mobile clutter at `360px`.                                                                                                                       | Product Owner Approved |
| `D-046` | `FR-EXT-002`                | Flat checklist (`depth = 1`); automatically complete parent when all subtasks are complete | Prevents recursive query/stats complexity while automatically reflecting completed checklist work on the parent task.                                                                                                                       | Product Owner Approved |
| `D-047` | `FR-EXT-003`                | Home view shows today's due tasks and keeps undated tasks in a separate section            | Resolves `TD-UI-001` so "Today's Tasks" reflects `APP_TIMEZONE` today boundaries while keeping quick-added undated tasks immediately accessible.                                                                                            | Product Owner Approved |
| `D-048` | `FR-EXT-004`, `FR-SAFE-001` | Bulk Move-to-Trash only in Phase 1B; permanent bulk deletion deferred to Phase 6           | Enforces `FR-SAFE-001` without bypassing Phase 6 `pending_actions` confirmation infrastructure; all Phase 1B bulk deletes remain reversible via Trash.                                                                                      | Product Owner Approved |
| `D-049` | `FR-EXT-005`                | 30-day Trash retention                                                                     | Balances accidental-deletion recovery with bounded database storage without needing external background cron in v1.                                                                                                                         | Product Owner Approved |
| `D-050` | `FR-EXT-006`                | Generate next occurrence when current task is completed (next-on-complete)                 | Avoids background scheduler dependencies and future-row table bloat while preventing duplicates via atomic completion + DB unique constraints.                                                                                              | Product Owner Approved |
| `D-051` | `FR-EXT-007`                | Calendar view selected; do not implement Kanban                                            | Aligns directly with Planora's due-date/timezone architecture (`FR-EXT-003`, `FR-EXT-006`) without requiring `board_status` workflow columns.                                                                                               | Product Owner Approved |

### Phase 1B Provisional V1 Implementation Defaults (Lean V1 — 2026-12-16)

_(Recorded to unblock V1 implementation without inventing product behavior; distinct from Confirmed core decisions above. Advanced refinements remain deferred to future iterations.)_

| Default ID      | `FR-EXT`                   | Provisional V1 Default                                                                                                                                                      | Status                                                    |
| --------------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `PO-1B-EDGE-01` | `FR-EXT-006`               | Missed recurring occurrence advances next due date from `max(dueDate, now)`.                                                                                                | Provisional V1 Default (Preserved)                        |
| `PO-1B-EDGE-02` | `FR-EXT-006`, `FR-EXT-005` | Moving a recurring task to Trash prompts `"This occurrence"` (default, keeps series active and advances future occurrences per `PO-1B-07-08-DEC-06`) vs. `"Stop series"`.   | Superseded / Refined by `PO-1B-07-08-DEC-06` (2026-12-17) |
| `PO-1B-EDGE-03` | `FR-EXT-006`               | Editing a recurring task prompts `"This occurrence"` vs. `"Future series"`.                                                                                                 | Provisional V1 Default (Preserved)                        |
| `PO-1B-EDGE-04` | `FR-EXT-006`, `FR-EXT-002` | Clone recurring task subtasks into the next spawned occurrence, initially unchecked.                                                                                        | Provisional V1 Default (PO Approved 2026-12-16)           |
| `PO-1B-EDGE-05` | `FR-EXT-002`, `D-046`      | Allow parent completion independently of incomplete subtasks; reopening a completed subtask does NOT automatically reopen the parent.                                       | Provisional V1 Default (PO Approved 2026-12-16)           |
| `PO-1B-EDGE-06` | `FR-EXT-007`, `FR-EXT-003` | Calendar supports Month and Week views with a simple mobile Agenda view (no drag-and-drop); show Overdue tasks in a separate section on Today.                              | Provisional V1 Default (PO Approved 2026-12-16)           |
| `PO-1B-EDGE-07` | `FR-EXT-001`–`004`         | Initial V1 limits: `100` tasks per bulk operation, `20` tags per task, `50` subtasks per task, `14`-day Upcoming horizon.                                                   | Provisional V1 Default (PO Approved 2026-12-16)           |
| `PO-1B-EDGE-08` | `NFR-MAINT-002`            | Avoid adding `@vitest/coverage-v8`; verify `>= 80%` service coverage using Node `v24.19.0` built-in `NODE_V8_COVERAGE` with Vitest and service unit-test branch inspection. | Superseded by `PO-1B-COV-01` (2026-12-17)                 |

### Phase 1B Approved Work-Package Product Decisions (2026-12-17)

| Decision ID          | Requirement / WP                                      | Approved Product Owner Decision                                                                                                                                                                                                                                                                                                                                                                                                                            | Status                 |
| -------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| `PO-1B-05-01`        | `FR-EXT-003` (`WP-1B-05`)                             | Completed tasks due today remain visible at the bottom of Today's Tasks (pending before completed).                                                                                                                                                                                                                                                                                                                                                        | Product Owner Approved |
| `PO-1B-05-02`        | `FR-EXT-003` (`WP-1B-05`)                             | Completed Upcoming tasks are hidden by default with a `"Show completed"` toggle bounded strictly to the fixed 14-day window.                                                                                                                                                                                                                                                                                                                               | Product Owner Approved |
| `PO-1B-06-01`        | `FR-EXT-004` (`WP-1B-06`)                             | Bulk selection is scoped strictly to the active visible task list; switching views clears selection; filter/refresh changes prune unavailable IDs; Select All caps at `100` visible tasks.                                                                                                                                                                                                                                                                 | Product Owner Approved |
| `PO-1B-06-02`        | `FR-EXT-004`, `FR-EXT-005` (`WP-1B-06`)               | Bulk Move-to-Trash supports atomic 1-click Undo via `POST /api/tasks/bulk-restore`; individual Trash/Restore stays unchanged; permanent bulk deletion remains prohibited.                                                                                                                                                                                                                                                                                  | Product Owner Approved |
| `PO-1B-07-08-DEC-01` | `FR-EXT-007` (`WP-1B-08`)                             | Calendar displays only materialized task occurrences; no projected future previews and no dashed projected entries.                                                                                                                                                                                                                                                                                                                                        | Product Owner Approved |
| `PO-1B-07-08-DEC-02` | `FR-EXT-004`, `FR-EXT-006` (`WP-1B-06`–`08`)          | Bulk Complete generates the next recurring occurrence transactionally; Bulk Trash requires an explicit scope choice for recurring tasks (`occurrence` vs `series`, never silently stopping a series); Bulk Undo restores according to the original Trash scope atomically.                                                                                                                                                                                 | Product Owner Approved |
| `PO-1B-07-08-DEC-03` | `FR-EXT-006` (`WP-1B-07`)                             | Preserve the recurrence series' canonical local wall-clock time (`APP_TIMEZONE` with DST handling) while calculating the next valid recurrence date from `max(dueDate, now)`.                                                                                                                                                                                                                                                                              | Product Owner Approved |
| `PO-1B-07-08-DEC-04` | `FR-EXT-006`, `FR-EXT-005` (`WP-1B-07`)               | Restore after Stop Series restores the trashed task as standalone/paused (`active = false`), never silently reactivating the recurrence rule.                                                                                                                                                                                                                                                                                                              | Product Owner Approved |
| `PO-1B-07-08-DEC-05` | `FR-EXT-007` (`WP-1B-08`)                             | Calendar displays scheduled tasks only (no Unscheduled drawer); mobile navigation uses `grid-cols-4` arranged as `4 + 3` with `>= 44px` touch targets.                                                                                                                                                                                                                                                                                                     | Product Owner Approved |
| `PO-1B-07-08-DEC-06` | `FR-EXT-006`, `FR-EXT-004`, `FR-EXT-005` (`WP-1B-07`) | 1. Occurrence Trash: Trash only the selected occurrence; recurrence series remains active and future occurrences continue. 2. Entire Series Trash: Stop the recurrence series and trash the applicable tasks. 3. Immediate Bulk Undo: Atomically reverse the original bulk operation, including reactivating any recurrence series stopped by that operation. 4. Later Manual Restore: Restore the task as standalone/paused; recurrence remains inactive. | Product Owner Approved |
| `PO-1B-COV-01`       | `NFR-MAINT-002`, `AC-1B-024` (Phase 1B Exit)          | At least 80% measurable automated test coverage is mandatory for Phase 1B completion (`AC-1B-024` updated to require `>= 80%` measurable automated test coverage using the `NFR-MAINT-002` line coverage metric; `TD-TEST-002` remains open until the `>= 80%` threshold is achieved and verified with a configured Vitest coverage provider such as `@vitest/coverage-v8` upon PO dependency authorization).                                              | Product Owner Approved |

---

# 16. Change Control and Implementation Authorization

1. This SRS is the consolidated requirements baseline for Planora.
2. The original phase order MUST be preserved.
3. Requirements MUST NOT be silently expanded during implementation.
4. New requirements must be recorded in the decision register and traceability documentation.
5. Recommended and pending decisions MUST NOT be treated as confirmed requirements.
6. Architecture and implementation plans must remain consistent with this SRS.
7. Any deviation must be documented and approved.
8. Completing a phase requires its acceptance criteria and test results.
9. Approval of this SRS does not automatically authorize implementation of every future phase.
10. Implementation must proceed according to the active phase and explicit Product Owner authorization.

---

# End of SRS

**Document:** Planora SRS v1.2  
**Status:** Consolidated Requirements Baseline  
**Primary Authority:** Product Owner-approved requirements and recorded decisions  
**Implementation Rule:** Follow the defined architecture, folder structure, requirements and phase sequence.
