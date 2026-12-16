# Phase 1B — Complete Implementation Planning Prompt

## Role

Act as a Senior Software Architect, Technical Project Manager, QA Architect, and Security Reviewer for the Planora project.

Your task is to prepare a comprehensive, repository-grounded implementation plan for **Phase 1B, covering all seven optional extensions defined in SRS Section 4.9 (FR-EXT)**.

This is a planning-only task. You are not authorized to implement anything.

## 1. Mandatory repository inspection

Before preparing the plan, inspect the current repository and use the latest committed and working-tree versions of:

- `AGENTS.md`
- `docs/SRS.md`
- `docs/PHASES.md`
- `docs/ARCHITECTURE.md`
- `docs/SECURITY.md`
- `docs/DECISIONS.md` or the current decision register
- Existing Phase 0 and Phase 1 implementation plans and reports
- Relevant database schemas and migrations
- Existing repositories, services, API routes, validation schemas, components, and tests
- Current Git branch and read-only Git status

Do not rely exclusively on previous summaries or assumptions. Verify the actual repository state.

Respect all project instructions and existing architectural boundaries.

## 2. Complete Phase 1B scope

Include all seven extensions from SRS Section 4.9:

| ID | Extension |
|---|---|
| FR-EXT-001 | Projects/categories and tags |
| FR-EXT-002 | Subtasks and checklist |
| FR-EXT-003 | Today and Upcoming views |
| FR-EXT-004 | Bulk select (complete/delete) |
| FR-EXT-005 | Trash and undo (soft delete) |
| FR-EXT-006 | Recurring tasks |
| FR-EXT-007 | Kanban or calendar view, dark mode |

Do not silently remove, merge, or downgrade any extension.

For FR-EXT-007, identify the unresolved Kanban-versus-calendar decision and document the options. Do not assume both are required or choose one without Product Owner approval.

## 3. Existing implementation gap analysis

For each extension:

1. Identify existing functionality, if any.
2. Identify reusable database structures and application components.
3. Identify missing functionality.
4. Identify required schema changes.
5. Identify required migrations.
6. Identify repository and service changes.
7. Identify API endpoints and validation requirements.
8. Identify frontend components and interaction requirements.
9. Identify unit, integration, and UI tests.
10. Identify dependencies on other extensions.
11. Identify security, data integrity, and performance implications.

Clearly distinguish existing verified functionality from proposed work.

## 4. Resolve architectural and product ambiguities

The plan must explicitly identify unresolved decisions and propose options with trade-offs. Do not silently make Product Owner decisions.

### A. Dark mode — D-040

- Reconcile FR-EXT-007 with the existing Phase 1 design requirements.
- Inspect the actual design package and current implementation.
- Identify whether dark mode is already implemented, partially implemented, or only specified.
- Identify the conflict or overlap with D-040.
- Recommend a consistent scope and document the required Product Owner decision.

### B. Bulk operations and destructive-action safety

- Inspect FR-SAFE-001 and the existing safety architecture.
- Bulk deletion must require explicit user confirmation.
- Phase 6 confirmation infrastructure must not be bypassed.
- Determine whether a compliant interim implementation is possible within Phase 1B.
- Otherwise, document the dependency and propose deferring bulk deletion until the required safety infrastructure exists.
- Do not invent an unsafe workaround.

### C. Projects, categories, and tags

Define the design alternatives for:

- Project versus category relationships.
- Whether a task can belong to multiple projects or categories.
- Whether tags are reusable and can be attached to multiple tasks.
- Ownership and user-level data isolation.
- Deletion and reassignment behavior.

### D. Subtasks and checklist

Specify:

- Parent-child relationship.
- Whether nested subtasks are allowed.
- Maximum nesting depth.
- Completion propagation rules.
- Parent completion behavior when children remain incomplete.
- Deletion and restoration behavior.

### E. Today and Upcoming

Specify:

- Meaning of Today.
- Meaning of Upcoming.
- Date boundaries using `APP_TIMEZONE`.
- Tasks without due dates.
- Overdue tasks.
- Behavior around daylight-saving transitions where applicable.
- Filtering, sorting, and pagination.

### F. Trash and undo

Specify:

- Soft-delete data model.
- Trash retention policy.
- Restore behavior.
- Permanent deletion behavior.
- Whether deleted tasks retain subtasks, tags, and project associations.
- Interaction with existing delete APIs.
- Duplicate and concurrent restore/delete handling.

### G. Recurring tasks

Define options for:

- Daily, weekly, monthly, and custom recurrence.
- End dates and occurrence limits.
- Missed occurrences.
- Timezone behavior.
- Occurrence generation strategy.
- Duplicate occurrence prevention.
- Editing one occurrence versus the entire series.
- Skipping or cancelling occurrences.
- Interaction with completion, trash, and subtasks.

Do not assume recurrence semantics that are not established in the SRS.

### H. Kanban versus calendar

Compare both alternatives in terms of:

- Product usefulness.
- Data requirements.
- UI complexity.
- API requirements.
- Testing effort.
- Dependencies on other extensions.
- Maintenance cost.

Provide a recommendation, but leave the final choice to the Product Owner.

## 5. Work-package breakdown

Create a logical sequence of implementation work packages covering all seven extensions.

For every work package specify:

- Work package ID and name.
- Objective.
- Included FR-EXT requirements.
- Prerequisites and dependencies.
- Database and migration changes.
- Repository and service changes.
- API changes.
- Frontend changes.
- Test requirements.
- Security considerations.
- Expected deliverables.
- Definition of Done.
- Estimated relative complexity: Low / Medium / High.

Sequence work packages based on technical dependencies, not merely the FR-EXT numbering.

Identify parallelizable work only where dependencies genuinely allow it.

## 6. Acceptance criteria

The existing generic Phase 1B completion condition is insufficient.

Create measurable, testable acceptance criteria for every extension.

Include, where applicable:

- Successful and unsuccessful operations.
- Validation failures.
- User isolation.
- Authorization and ownership checks.
- Duplicate requests.
- Concurrent operations.
- Transaction atomicity.
- Error handling.
- Timezone and date boundaries.
- Performance.
- Accessibility.
- Responsive behavior.
- Regression coverage.

Map each acceptance criterion to:

1. Its FR-EXT requirement.
2. The relevant work package.
3. The implementing layer.
4. The test that verifies it.

Do not invent numerical NFR thresholds. Use the SRS values where defined and explicitly mark missing thresholds as requiring a decision.

## 7. Non-functional requirements and security

Trace Phase 1B against the relevant SRS requirements, including:

- NFR-PERF-001
- NFR-REL-002
- NFR-MAINT-001
- NFR-MAINT-002
- NFR-TEST-001
- NFR-PORT-001
- NFR-I18N-001
- NFR-A11Y-001
- NFR-SEC-001

Also inspect `SECURITY.md`.

Preserve:
- User-scoped database access.
- Existing layered architecture.
- Service-level business rules.
- Input validation.
- Safe error handling.
- Atomic writes where multiple writes occur.
- No real network or model dependencies in default tests.

## 8. Explicit Phase 1B exclusions

Do not silently expand Phase 1B into later phases.

Unless the current authoritative project documents explicitly establish otherwise, exclude:

- LLM/provider integration and streaming chat — Phase 2.
- Agent loop and tools — Phase 3.
- Chat panel and natural-language CRUD — Phase 4.
- Persistent conversation memory — Phase 5.
- Multi-step agent safety, confirmation infrastructure, trace, and evaluations — Phase 6.
- Voice — Phase 7.
- Authentication and deployment — Phase 8.

Do not add agent tools for Phase 1B extensions unless explicitly required and approved.

Document any unavoidable dependency on later phases without implementing that later-phase functionality.

## 9. Risk register and rollback strategy

Prepare a risk register with:

- Risk ID.
- Description.
- Likelihood.
- Impact.
- Mitigation.
- Dependencies.
- Owner or decision-maker.

Include migration risks, data integrity, recurrence duplication, timezone errors, destructive operations, cross-extension dependencies, performance, and regression risks.

Describe a rollback strategy for each database migration and any data transformation. Do not assume destructive rollback is safe when data may have been created under the new schema.

## 10. Traceability and final approval gates

Include:

- FR-EXT-to-work-package traceability matrix.
- Work-package dependency matrix.
- Acceptance-criteria-to-test matrix.
- NFR coverage matrix.
- Open Product Owner decisions.
- Phase 1B completion checklist.
- Explicit implementation authorization gate.

The plan must state that implementation can begin only after the Product Owner reviews and explicitly approves the final plan and unresolved scope decisions.

## 11. Deliverable

Create:

`docs/WP_1B_IMPLEMENTATION_PLAN.md`

The document must be detailed, structured, repository-grounded, and actionable enough for a developer to execute after approval.

At the end, provide a concise report containing:

- Files inspected.
- Existing implementation discovered.
- All seven extension statuses.
- Proposed work packages.
- Unresolved Product Owner decisions.
- Risks and dependencies.
- Confirmation that no implementation was performed.
- Current Git status.

## 12. Strict execution restrictions

This is a READ-ONLY AUDIT AND PLANNING TASK, except for creating the requested plan document.

You may create or update only:

`docs/WP_1B_IMPLEMENTATION_PLAN.md`

You MUST NOT:

- Modify application source code.
- Modify tests.
- Modify database schemas or migration files.
- Run database migrations.
- Modify package manifests or lockfiles.
- Install or upgrade dependencies.
- Modify environment configuration.
- Read, print, inspect, or expose `.env` files or secrets.
- Modify Git history, branches, commits, or remotes.
- Begin implementation of any extension.

Do not run commands that mutate the database, install dependencies, or alter Git state.

If information cannot be verified, explicitly label it as unknown or unverified instead of guessing.

**Final instruction:** Prepare the complete Phase 1B implementation plan for all seven extensions. Stop after producing the document and audit report. Wait for explicit Product Owner approval before implementation.
