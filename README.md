# Planora AI To-Do

A TODO app with two ways to manage tasks:

1. **Classic mode:** normal list, forms and filters.
2. **Agent mode:** chat (and later voice). An LLM chooses tools, the tools call the same `TaskService`, and results go back to the model for the final answer.

The TODO domain is a vehicle for learning how an AI agent works internally.

## Status

Track progress in [`docs/PHASES.md`](docs/PHASES.md). Use the current approved phase checklist as the source of implementation status; this documentation package does not assert completion.

## Documentation

| File                                                                     | What it is                                               |
| ------------------------------------------------------------------------ | -------------------------------------------------------- |
| [`AGENTS.md`](AGENTS.md)                                                 | Rules for AI coding agents                               |
| [`docs/SRS.md`](docs/SRS.md)                                             | Requirements (what to build)                             |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)                           | Layers, folder structure, data model, flows              |
| [`docs/PHASES.md`](docs/PHASES.md)                                       | Build order with checklists                              |
| [`docs/WP_1B_IMPLEMENTATION_PLAN.md`](docs/WP_1B_IMPLEMENTATION_PLAN.md) | Approved Phase 1B work-package plan (`FR-EXT-001`–`007`) |
| [`docs/SECURITY.md`](docs/SECURITY.md)                                   | Threats and controls                                     |
| [`docs/API.md`](docs/API.md)                                             | REST endpoint reference                                  |
| [`docs/PROCESS.md`](docs/PROCESS.md)                                     | Development, testing, and release workflow               |
| [`docs/TECHNICAL_DEBT.md`](docs/TECHNICAL_DEBT.md)                       | Tracked gaps, deferred tests, and pending specs          |
| [`docs/REPO_MEMORY.md`](docs/REPO_MEMORY.md)                             | Session log, decisions, and verified repo state          |

## Prerequisites

- Node.js (LTS) and npm
- PostgreSQL 13 or newer, installed natively (no Docker needed)
- An API key for Google Gemini through Google AI Studio (needed from Phase 2)

## Setup

1. Create the databases:
   ```bash
   psql -U postgres -c "CREATE DATABASE planora_dev;"
   psql -U postgres -c "CREATE DATABASE planora_test;"
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Create your env file and fill in the values:
   ```bash
   cp .env.example .env.local
   ```
4. Apply migrations:
   ```bash
   npm run db:migrate
   ```
5. Start the app:
   ```bash
   npm run dev
   ```
   Open http://localhost:3000 and check http://localhost:3000/api/health.

## Scripts

| Script                                             | Purpose                                                                                                                |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`                                      | Development server                                                                                                     |
| `npm run build`                                    | Production build                                                                                                       |
| `npm run lint` / `npm run typecheck`               | Static checks                                                                                                          |
| `npm run test`                                     | Unit, UI DOM, mocked-agent tests (no network)                                                                          |
| `npm run test:integration`                         | Tests against `planora_test`                                                                                           |
| `npm run test:coverage`                            | Automated V8 line coverage (`unit` + `ui` + `agent` + sequential `integration`, `>= 80%` line gate per `PO-1B-COV-01`) |
| `npm run test:live`                                | Real model calls (manual, costs money)                                                                                 |
| `npm run db:generate` / `db:migrate` / `db:studio` | Database migrations and viewer                                                                                         |
| `npm run agent:cli`                                | Run the agent in the terminal and print each step (Phase 3)                                                            |

## Environment variables

See `.env.example`. Real keys go only in `.env.local`, which is never committed.

## Tech versions

Fill this in at the end of Phase 0 with the installed versions.

| Tool                        | Version         |
| --------------------------- | --------------- |
| Node.js                     | `v24.19.0`      |
| Next.js                     | `16.5.2`        |
| TypeScript                  | `5.9.3`         |
| AI SDK (`ai`)               | Pending Phase 2 |
| Drizzle ORM                 | `0.45.4`        |
| Vitest                      | `5.1.2`         |
| `@vitest/coverage-v8`       | `5.1.2`         |
| `@testing-library/react`    | `16.3.3`        |
| `@testing-library/jest-dom` | `8.0.0`         |
| `jsdom`                     | `31.3.0`        |
| PostgreSQL                  | `18.4`          |

## Troubleshooting

- **`/api/health` says database down:** check that PostgreSQL is running and `DATABASE_URL` is correct.
- **Chat says the model is unavailable:** check `AI_PROVIDER`, `AI_MODEL` and the matching API key.
- **Voice button missing:** use Chrome or Edge; other browsers may not support speech recognition.

## Using this repo with an AI coding agent

Start each session with:

> Read AGENTS.md and docs/SRS.md. Implement only Phase N from docs/PHASES.md. Show your implementation plan first and wait for my approval before writing code.

## Product naming

The product name is **Planora**. The historical SRS v1.0 source is retained under `docs/archive/`; the authoritative requirements baseline is `docs/SRS.md` (v1.2).
