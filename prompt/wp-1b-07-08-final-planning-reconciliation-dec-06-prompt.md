Proceed with **WP-1B-07 + WP-1B-08 Final Planning Reconciliation — PO Decision DEC-06**.

The Product Owner has explicitly approved:

`PO-1B-07-08-DEC-06`

1. Occurrence Trash: Trash only the selected occurrence. The recurrence series remains active and future occurrences continue.
2. Entire Series Trash: Stop the recurrence series and trash the applicable tasks.
3. Immediate Bulk Undo: Atomically reverse the original bulk operation, including reactivating any recurrence series stopped by that operation.
4. Later Manual Restore: Restore the task as standalone/paused. Recurrence remains inactive.

Instructions:

- Record DEC-06 in the authoritative Product Owner decision register.
- Synchronize all affected documents, particularly:
  - `docs/WP_1B_07_08_COMBINED_IMPLEMENTATION_PLAN.md`
  - `docs/WP_1B_IMPLEMENTATION_PLAN.md`
  - `docs/PHASES.md`
  - `docs/REPO_MEMORY.md`
- Check for contradictions in Trash, Restore, Bulk Undo, recurrence lifecycle, and acceptance criteria.
- Preserve all previously approved decisions DEC-01 through DEC-05.
- Do not modify source code, database schemas, migrations, dependencies, environment files, or application behavior.
- Do not begin WP-1B-07 or WP-1B-08 implementation.
- Do not start Phase 6.
- Do not commit or push.

Deliver a reconciliation report containing:

1. Files updated.
2. Exact DEC-06 wording recorded.
3. Cross-document consistency findings.
4. Any remaining ambiguities or conflicts.
5. Git diff summary proving this was documentation-only.
6. Final verdict: READY FOR PRODUCT OWNER REVIEW or NOT READY.

save this prompt to the prompt folder
