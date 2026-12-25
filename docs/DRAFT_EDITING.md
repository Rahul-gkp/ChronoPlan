# Priority 1: transactional draft editing and reusable templates

Apply `020_draft_editing_templates.sql` **after the existing 001–006 and 010–015 migrations** to the same ChronoPlan project. It is additive; existing master data, draft entries, published snapshots, reservations, roles and public links are unchanged. Do not replace or re-run older migrations indiscriminately. All new database tables use RLS and revoke direct privileges from PUBLIC, anonymous and authenticated roles; only scoped security-definer RPCs may access the history and template internals.

## Atomic editing and genuine previews

- `cp_edit_draft(o,v,expected,upserts,delete_ids)` takes the organization UUID, draft version UUID, exact current revision, array of full Session JSON objects and array of UUIDs to delete. Every upsert carries an explicit UUID and complete resource arrays, timestamps with offsets, branch/type, title/status/lock and explicit nullable subject. Upserts and deletes cannot share IDs, duplicate IDs, touch foreign versions, touch locked entries or exceed a combined 2,000 entries per operation.
- The database locks the organization and exact draft, applies the entire set in one transaction, validates the final version against current master and calendar data, rebuilds exclusion-protected reservations, records the delta, then bumps revision **once**. A time/resource swap is therefore allowed if the final timetable is valid. Any invalid candidate aborts all rows. No-ops return the same revision.
- `cp_preview_draft_edit(o,v,expected,upserts,delete_ids)` uses the same real database mutation and validation path in a nested subtransaction. All candidate rows, resource reservations and trigger changes are rolled back before returning `{ valid, conflicts, message? }`. A valid preview is not a reservation; applying still requires the same current revision and authoritative revalidation. Stale revisions and unauthorized callers receive errors; malformed/locked candidates return a critical EDIT_INVALID diagnostic rather than fabricated success.
- Existing `cp_save_entry` and `cp_delete_entry` signatures remain supported and participate in history. The legacy single-delete repair path remains available if independent conflicts from changed master data persist; it only removes an unlocked entry, cannot insert/update another session, and does not introduce new conflicts. The new atomic **bulk** edit always validates the complete resulting version.

## Undo/redo

- `cp_draft_history_state(o,v)` returns `{canUndo,canRedo,revision}` to a scoped editor. `cp_undo_draft(o,v,expected)` and `cp_redo_draft(o,v,expected)` require the exact current revision and an editable draft; return a **new monotonic revision**, never rewind it.
- The server retains up to 50 edit steps per version. Each delta is the exact before/after snapshot of the touched session IDs and resource associations. Undo/redo checks that the actual affected rows still match its expected snapshot, then reapplies the opposite delta and runs all hard-constraint validation. A newly approved leave, invalid eligibility, removed master relation, or conflict can reject an undo/redo without partially changing the timetable.
- A fresh edit after undo discards redo steps. Edits originating outside this stack (generation/import, lock change, review/reopen/publication), including edits that create newly locked entries, invalidate prior history. Existing locked entries cannot be changed or removed through replay. New edits begin a fresh history after an invalidation. Published or archived snapshots cannot be edited, previewed, or replayed.
- History is version-scoped and tenant-private, not a browser-only cache or general audit-log replacement. Audit action rows record the edit/undo/redo version and revision. Prior immutable publication rules are unchanged.

## Reusable weekly templates

- `cp_create_schedule_template(o,v,expected,name)` (manager) captures the exact validated source version/revision and timezone as an immutable private snapshot, excluding cancelled entries; names are unique among active templates within the organization. Returns the template UUID.
- `cp_list_schedule_templates(o)` (editor) returns metadata `[{id,name,weekStart,revision,entryCount,createdAt,active}]`. It does not expose raw private history rows. `cp_archive_schedule_template(o,template_id)` (manager) disables further application without deleting the original snapshot or affecting existing timetables.
- `cp_apply_schedule_template(o,v,expected,template_id)` (editor) appends new UUIDs to the selected draft, shifts dates by whole local-calendar weeks using the stored timezone, and resets completion status to scheduled. Teacher/batch/room/type/subject/requirement associations and lock flags are preserved and revalidated under current rules. Existing sessions are never overwritten. If the template overlaps the draft, references no-longer-eligible staff, has a stale organization timezone, or otherwise violates constraints, the entire application fails.
- An application with only unlocked additions is one undoable bulk step. Templates containing locked entries preserve those locks and invalidate earlier history. Source template snapshots cannot be directly overwritten or deleted; archiving is the sole mutation.

## Verification

```sh
cd tests/db
npm ci
npm run draft-editing
```

The dedicated PGlite PostgreSQL fixture uses entirely fictional identities and broad simulated hosted default ACL grants. **20 checks passed**: exact private table/RPC ACLs, individual and bulk edits, true isolated preview rollback, atomic multi-session swaps, malformed/stale/overlap rollback, monotonic undo/redo/redo truncation, leave revalidation, lock and generation history invalidation, templates (scope, archive, current validation, fresh IDs, date shift, status reset, lock semantics, undo), publication immutability, cross-tenant denial, and retention cap. Earlier database test fixture also runs these migrations; the original 015 grant assertions execute at that migration checkpoint rather than counting later modules as errors.

No live database, production record, or public deployment was changed when implementing/testing 020. Next step: apply the verified migration only to an explicitly authorized isolated ChronoPlan project; perform real authenticated RPC and parallel request tests with a separate fictional draft before enabling these UI controls against user records. This is complete local feature implementation, not live production certification.
