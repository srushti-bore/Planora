# Planora Technical Debt & Open Gaps

Only verified, observed gaps and deferred engineering items from **Phase 0** and **Phase 1** are tracked here.

---

## 1. Documentation & Spec Alignment Debt

| ID | Area | Description | Priority | Target Phase |
|---|---|---|---|---|
| `TD-DOC-001` | Folder Naming (`SRS.md` §9.1 vs `ARCHITECTURE.md` §4) | Phase 0/1 standardized on Option A (`src/db/client.ts`, `src/db/schema.ts`, `src/lib/dates.ts`, `src/lib/http.ts`, `drizzle/`). [SRS.md](SRS.md) §9.1 still lists `db/index.ts`, `db/schema/`, `lib/date.ts`, `drizzle/migrations/`, `agent-runner.ts`, `model-factory.ts`. | Low | Before Phase 2/3 |
| `TD-DOC-002` | Missing Reference Files | [README.md](../README.md) and [DOCUMENTATION_BASELINE.md](DOCUMENTATION_BASELINE.md) reference `docs/archive/SRS_v1.0_original.md`, which is absent. [MANIFEST.json](Planora_UIUX_Design_Reference_Package/MANIFEST.json) references `reference-images/01_dashboard_atmosphere_reference.webp`, which is missing from `reference-images/`. | Medium | PO input / anytime |
| `TD-DOC-003` | Cross-Reference Typo | [PHASES.md](PHASES.md) Phase 2 references `SRS D-4` for model selection; the actual Decision Register ID in [SRS.md](SRS.md) §15 is `D-041`. [AGENTS.md](../AGENTS.md) line 20 has `"Google Gemini and/or Google Gemini"`. | Low | Phase 2 prep |
| `TD-DOC-004` | `SRS.md` `D-040` Status | **Resolved (`WP-1B-01`, 2026-12-16):** Manual theme override (`System` / `Light` / `Dark`) verified in [layout.tsx](../src/app/layout.tsx), [ThemeProvider.tsx](../src/components/ui/ThemeProvider.tsx), [SettingsView.tsx](../src/components/tasks/SettingsView.tsx), [globals.css](../src/app/globals.css), and [theme.ts](../src/lib/theme.ts); [SRS.md](SRS.md) §15 `D-040` is now `Confirmed`. | Closed | Closed (`WP-1B-01`) |

---

## 2. SRS v1.2 Features Requiring Architecture Design Before Phase 2+

| ID | Area | Description | Priority | Target Phase |
|---|---|---|---|---|
| `TD-SPEC-001` | Multi-Model Selection & Fallback | [SRS.md](SRS.md) §§5.2–5.3 (`D-011`–`D-015`) require complexity-based Gemini model selection, automatic backup fallback, and user fallback notifications, whereas [ARCHITECTURE.md](ARCHITECTURE.md) and [.env.example](../.env.example) currently assume a single `AI_MODEL`. | High | Phase 2 design |
| `TD-SPEC-002` | ₹25 Monthly AI Budget & Usage History | [SRS.md](SRS.md) §§5.4–5.6 (`D-016`–`D-025`, `D-044`) require server-side ₹25/month budget tracking (80% warning, 100% hard block, monthly reset) and persistent usage records with delete/delete-all APIs. Exact Drizzle schema (`usage_records`) and API endpoints remain to be designed per `SRS.md` §§8.5 & 10.5. | High | Phase 2 design |
| `TD-SPEC-003` | Hindi Agent Language Support | [SRS.md](SRS.md) §6.2 adds Hindi alongside English and Hinglish for agent responses; [PHASES.md](PHASES.md) Phase 4 currently mentions only English and Hinglish checks. | Low | Phase 4 |

---

## 3. Code, Testing & Tooling Debt (Phase 0 / Phase 1)

| ID | Area | Description | Priority | Target Phase |
|---|---|---|---|---|
| `TD-TEST-001` | React Component DOM Tests | `@testing-library/react`, `@testing-library/jest-dom`, and `jsdom` were intentionally deferred to Phase 4 per [PHASES.md](PHASES.md). UI components (`AtmosphericScene`, `TaskFormDialog`, `ConfirmDialog`, `ThemeProvider`, `PlanoraWorkspace`) are currently verified via live Chrome DevTools rather than Vitest DOM unit tests. | Medium | Phase 4 |
| `TD-TEST-002` | Service Coverage Enforcement (`NFR-MAINT-002`) | **Investigated (`WP-1B-01`, 2026-12-16):** `vitest@5.1.2` does not have `@vitest/coverage-v8` installed (`PO-1B-EDGE-08`), and running Vitest (`--pool=threads` or `--pool=forks`) under Node `v24.19.0` `NODE_V8_COVERAGE` only records native disk ESM files (`postcss.config.mjs`) while Vite-transformed `.ts` modules evaluate as anonymous `evalmachine.<anonymous>` entries without file/line attribution. Therefore, automated `>= 80%` service line-coverage percentage (`NFR-MAINT-002`) is **not yet measurably enforced**. `task.service.ts` currently has 7 unit tests covering all 8 exported functions (`toTaskDto`, `create`, `list`, `getById`, `update`, `delete`, `complete`, `getPending`). | Medium | Before Phase 1B service-heavy WPs / CI setup |
| `TD-TEST-003` | 1,000-Task p95 Benchmark (`NFR-PERF-001`) | Database indexes `(user_id, completed)` and `(user_id, due_date)` are in place, and integration CRUD tests run in `~240ms` total, but a dedicated seeded 1,000-task `< 300ms` p95 benchmark test has not yet been added. | Low | Phase 1B (`WP-1B-03`/`05`) |
| `TD-UI-001` | `tasks` vs `Today's Tasks` Home Scope | `PlanoraWorkspace` Home view currently renders active pending tasks (falling back to all tasks if none are pending) under `"Today's Tasks"` rather than filtering strictly to today's due date. Reconciled in spec via `D-047` (Home will show Today's due tasks + separate `Undated Tasks` section) for implementation in `WP-1B-05`. | Low | `WP-1B-05` (`D-047`) |
| `TD-GIT-001` | Line Endings & GitHub Remote URL | Initial commit showed `LF -> CRLF` warnings on Windows (no `.gitattributes` enforcing `eol=lf`). Also `origin` points to `https://github.com/srushti-bore/Agent_shru.git`, which GitHub reports moved to `https://github.com/srushti-bore/Planora.git`. | Low | Next maintenance |
