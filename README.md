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
| `npm run test:live`                                | Manual Free-Tier-only live model smoke check (`tests/live`; fails closed if `D-041` models or key are unverified)      |
| `npm run db:generate` / `db:migrate` / `db:studio` | Database migrations and viewer                                                                                         |
| `npm run agent:cli`                                | Run the agent in the terminal and print each step (Phase 3)                                                            |

## Environment variables

See `.env.example`. Real keys go only in `.env.local`, which is never committed.

## Tech versions

Fill this in at the end of Phase 0 with the installed versions.

| Tool                        | Version    |
| --------------------------- | ---------- |
| Node.js                     | `v24.19.0` |
| Next.js                     | `16.5.2`   |
| TypeScript                  | `5.9.3`    |
| AI SDK (`ai`)               | `7.1.14`   |
| `@ai-sdk/google`            | `4.0.145`  |
| `@ai-sdk/react`             | `4.0.210`  |
| Drizzle ORM                 | `0.45.4`   |
| Vitest                      | `5.1.2`    |
| `@vitest/coverage-v8`       | `5.1.2`    |
| `@testing-library/react`    | `16.3.3`   |
| `@testing-library/jest-dom` | `8.0.0`    |
| `jsdom`                     | `31.3.0`   |
| PostgreSQL                  | `18.4`     |

## Phase 2 Notes (AI Provider, Budget & `/chat-test`)

- **Provider & Free-Tier Policy (`D-041`, `D-052`, `D-053`):** Phase 2 supports **Google Gemini via Google AI Studio** (`AI_PROVIDER=google`) only, using three logical roles (`AI_MODEL_FAST`, `AI_MODEL_ADVANCED`, `AI_MODEL_FALLBACK`, with optional `AI_MODEL` fallback default). `VERIFIED_FREE_TIER_MODELS` in `src/agent/provider.ts` remains fail-closed (`[]`) until exact Gemini model IDs are verified for Google AI Studio Free Tier; no paid upgrades occur.
- **Estimated Monthly Budget (`D-044`, `D-054`, `D-056`):** Application tracking enforces `AI_MONTHLY_BUDGET_INR=25` (warning at `AI_BUDGET_WARN_PCT=80` / ₹20, hard block at ₹25, calendar month reset in `APP_TIMEZONE`) using token reference rates (`MODEL_PRICING_USD_PER_1M` × `AI_USD_TO_INR_RATE=85`). Displayed INR figures are **application-level estimates**, not official Google billing invoices. Classic Mode (`/`) stays fully operational if AI is blocked.
- **Temporary Chat Surface:** `/chat-test` provides streaming Gemini testing, fallback notices, budget warnings/blocks, and usage history controls without modifying `/` or enabling Phase 3+ task tools.

## Troubleshooting

- **`/api/health` says database down:** check that PostgreSQL is running and `DATABASE_URL` is correct.
- **Chat says the model is unavailable:** check `AI_PROVIDER`, `AI_MODEL` and the matching API key.
- **Voice button missing or disabled:** use Chrome or Edge over `https://` or `http://localhost` with microphone permission granted; other browsers degrade cleanly to text chat.

## Phase 7 Notes (Voice Assistant & Manual Hinglish Testing)

- **Browser Compatibility (`FR-VOICE`):** Speech-to-Text (`SpeechRecognition` / `webkitSpeechRecognition`) and Text-to-Speech (`window.speechSynthesis`) run 100% client-side in Chrome and Edge at zero API cost (`D-041` stays fail-closed for AI generation).
- **Safe Defaults (`D-034`–`D-036`):** Microphone access starts only after explicit user interaction (**Speak** in Push-to-Talk or **Listen** in Continuous Listening mode). `autoSend` and `autoSpeak` both default to `false` so spoken transcripts appear in `#workspace-chat-input` for manual inspection/editing first, and destructive requests (`deleteTask`) still require clicking **Confirm delete** on `ConfirmationCard`.
- **Manual Hinglish & Hindi Accuracy Notes (`PHASES.md` §203):**
  - Default **`en-IN`** (`English (India) / Hinglish`) works best when mixing English verbs and Romanized Hindi words (`"Kal shaam 6 baje milk lana add karo"`), though browser speech engines occasionally split proper nouns or numeric times—always review `#workspace-chat-input` before sending when `autoSend` is OFF.
  - **`hi-IN`** (`Hindi`) produces Devanagari output (`"आज के बचे हुए काम दिखाओ"`) and suits predominantly Hindi sentences; OS voice packs vary (`en-IN` / `hi-IN`), and playback automatically falls back to the closest available browser voice (`D-037`).
  - Manual real-microphone hardware tests in noisy environments and live Gemini voice-to-agent round-trips remain environment-dependent until `D-041` is resolved separately.

## Using this repo with an AI coding agent

Start each session with:

> Read AGENTS.md and docs/SRS.md. Implement only Phase N from docs/PHASES.md. Show your implementation plan first and wait for my approval before writing code.

## Product naming

The product name is **Planora**. The historical SRS v1.0 source is retained under `docs/archive/`; the authoritative requirements baseline is `docs/SRS.md` (v1.2).
