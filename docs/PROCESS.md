# Planora Engineering Process

This document records the authoritative development, verification, and release workflow established across **Phase 0**, **Phase 1**, and **Phase 1B** (`WP-1B-01`–`WP-1B-03`) for human developers and AI coding agents working in `D:\Planora`.

---

## 1. Phase-Gated Delivery Workflow

1. **Read Authoritative Context First:**
   - [AGENTS.md](../AGENTS.md)
   - [SRS.md](SRS.md)
   - [ARCHITECTURE.md](ARCHITECTURE.md)
   - [PHASES.md](PHASES.md)
   - [SECURITY.md](SECURITY.md)
   - [REPO_MEMORY.md](REPO_MEMORY.md) (for current state, conventions, and past decisions)
2. **One Phase at a Time:**
   - Never start Phase $N+1$ or pull future-phase dependencies early.
   - Produce or update a phase implementation plan first and wait for explicit Product Owner approval before writing code or installing dependencies.
3. **Architecture & Boundary Enforcement:**
   - Strictly follow `app/api -> services -> repositories -> db`, `agent/tools -> services`, and `components -> /api/*` (enforced via `no-restricted-imports` in [eslint.config.mjs](../eslint.config.mjs)).
   - Do not create new top-level folders without explicit approval.
4. **Requirement Traceability:**
   - Reference requirement IDs (`FR-TASK-*`, `FR-UI-*`, `NFR-*`, etc.) in tests, documentation, and commit messages.
   - Keep `Pending` decisions in [SRS.md](SRS.md) §15 untouched until formally approved (for example, `D-041`–`D-044` for Phase 2+).

---

## 2. Environment & Secrets Handling

- **Zero `.env` Inspection:** Never inspect, read, print, commit, or expose `.env` or `.env.local` in source code, logs, terminal output, or documentation.
- **Environment-Driven Config:** Validate startup variables in [src/lib/env.ts](../src/lib/env.ts) via Zod and keep only variable names/defaults in [.env.example](../.env.example).
- **Database Isolation:**
  - `planora_dev` is used for local development (`npm.cmd run db:migrate`).
  - `planora_test` is used exclusively for integration tests (`DRIZZLE_TARGET=test` for migrations; [tests/integration/setup.ts](../tests/integration/setup.ts) swaps `DATABASE_URL` to `DATABASE_URL_TEST` and calls `resetEnvCache()`).

---

## 3. Windows & Local Tooling Runbook

Observed operational specifics in this Windows workspace (`Node v24.19.0`, `PostgreSQL 18.4`):

- **PowerShell Script Policy:** `npm` (`npm.ps1`) is blocked by execution policy; always invoke `npm.cmd` and `npx.cmd`.
- **Sandboxed vs. Host Execution:**
  - Run `lint`, `typecheck`, `prettier`, `db:generate`, and unit `test` inside the standard sandbox.
  - Commands needing npm registry access (`npm.cmd install`), local PostgreSQL TCP on `localhost:5432` (`db:migrate`, `test:integration`), NTFS junction creation (`next build` with Turbopack), local dev server (`npm.cmd run dev`), and `.git` lock/network writes (`git add`, `git commit`, `git push`) require running outside the sandbox.
- **Typecheck vs. Production Build Sequencing:**
  - Never run `npm.cmd run typecheck` (`tsc --noEmit`) concurrently with `npm.cmd run build`; `next build` clears/regenerates `.next/`, which causes `tsc` to fail on missing `.next/dev/types/*` if executed in parallel.
- **Drizzle Migration Cycle:**
  1. Edit [src/db/schema.ts](../src/db/schema.ts).
  2. Run `npm.cmd run db:generate`.
  3. Apply to both databases:
     ```powershell
     npm.cmd run db:migrate
     $env:DRIZZLE_TARGET = 'test'; npm.cmd run db:migrate
     Remove-Item Env:DRIZZLE_TARGET
     ```

---

## 4. Verification & Phase Closure Gates

Every code change must pass all applicable gates **after the final edit** before phase closure:

1. **Formatting & Static Checks:**
   - `npx.cmd prettier --check ...` (or `--write` before checks)
   - `npm.cmd run lint` (verifies ESLint, React 19 hooks rules, and layer boundaries)
   - `npm.cmd run typecheck` (`tsc --noEmit`)
2. **Automated Tests:**
   - `npm.cmd run test` (unit + mocked-agent tests, offline, zero network)
   - `npm.cmd run test:integration` (against `planora_test`, including user-isolation tests)
3. **Production Build:**
   - `npm.cmd run build`
4. **Live UI & Visual Audit (when UI changes):**
   - Ensure Google Chrome is open with `chrome://inspect/#remote-debugging` enabled and debugging permission approved (`DevToolsActivePort` active) before launching browser checks.
   - Inspect in a clean isolated browser context, verify no console/hydration errors and no failed network requests, and clean up any created test entities from `planora_dev` afterward.
   - Verify `360px` (mobile), `768px` (tablet), `1024px` (desktop), `1440px` (wide desktop), all 4 periods via dev-only `?previewPeriod=morning|afternoon|evening|night`, `System` / `Light` / `Dark` themes, `prefers-reduced-motion`, zero horizontal overflow, and surface contrast (danger buttons use `--danger-fg`/`--danger-hover-bg`; top workspace headers overlapping the `-mt-6`/`-mt-8` sky hero must sit inside `--card-bg` surface cards for Light-mode Night sky contrast).
5. **Documentation & Git Checkpoint:**
   - Update [PHASES.md](PHASES.md), [API.md](API.md), [ARCHITECTURE.md](ARCHITECTURE.md), [TECHNICAL_DEBT.md](TECHNICAL_DEBT.md), and [REPO_MEMORY.md](REPO_MEMORY.md) (plus [README.md](../README.md) when dependencies or scripts change).
   - Verify `git status` excludes `.env*` (except `.env.example`), then commit with requirement IDs and push once authorized.
