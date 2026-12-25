# ChronoPlan database setup and implementation notes

Use a **new, independent Supabase project**. Do not point ChronoPlan at another application database. Keep the original migrations and apply the numbered SQL files in `supabase/migrations/` in lexical order (Supabase CLI, or execute each complete file once in SQL Editor). There are intentionally gaps in the numbers:

| File | Purpose |
|---|---|
| 001_core.sql | Organizations, settings and memberships, normalized academic master data, many-to-many eligibility and session assignments, per-version GiST exclusion constraints, tenant RLS |
| 002_scheduling.sql | Initial draft CRUD, revision locks, submission |
| 003_generation.sql | Initial bulk draft application |
| 004_harden_workflow.sql | Tenant write serialization, whole-version mandatory validation, hardened draft RPCs, approval, publish, archive, clone, locking, published-row guardrails |
| 005_public_snapshots.sql | Immutable safe snapshots generated in publication transaction, revocable batch links, anonymous allowlisted RPC |
| 006_requirements_import.sql | Atomic batch requirement import and explicit subject/batch mapping |
| 010_notifications.sql | Recipient-scoped in-app notifications |
| 011_teacher_access.sql | Owner member administration, teacher-account linking, scoped teacher portal and leave/attendance status logs |
| 012_academic_calendar.sql | Calendar blocks and deferred session validation |
| 013_calendar_validation.sql | Calendar and linked-requirement checks in authoritative conflict diagnostics |
| 014_guardrails.sql | Required settings, valid timezones and ISO weekdays, input constraints and ACL hardening |
| 015_hosted_acl.sql | Exact application table/RPC grants; removal of residual hosted default permissions; conditional safe btree_gist relocation |

Do not use the early migrations alone after installing the checkpoint: 004 and following supersede earlier functions. No sample students, teachers, schedules or live organizations are inserted. No private seed data is included; synthetic tests are under `tests/`.

## Auth and keys

Use a public Supabase URL and publishable/anon key in the React application. A signed-in owner creates an organization via `cp_create_organization`. The database creates membership and settings atomically. Existing Auth users can be assigned a role by an owner using their UUID. Teacher accounts must be explicitly linked; teacher codes and similar names are not used to guess identity. No automatic user invitations or password delivery are implemented.

Backend solver API is separate. The `scheduler-proxy` Edge Function checks the authenticated JWT and editor access to the requested organization, then makes server-to-server calls with `SCHEDULER_INTERNAL_TOKEN` and `SCHEDULER_URL` secrets. Never add the service-role key or internal scheduler secret to Vite configuration. See DEPLOYMENT.md for service setup.

## Main data model and lifecycle

- Every master row and schedule association is tenant-scoped by composite keys. Timetable sessions contain actual timestamps and arrays at the API boundary, which are normalized into teacher/batch/room association tables. A combined batch session is one entry and reserves each batch once.
- Draft versions have independent reservations; exclusion constraints prevent overlaps in the same version. Version writes carry the expected revision. The database takes a tenant lock and a version lock, checks current state, writes atomically, validates current master data and rebuilds normalized reservations. Duplicate generated IDs and stale revisions are rejected, and generation only appends new entries; it does not silently alter existing sessions.
- Required eligibility, branch/day/hour restrictions, positive/negative availability, weekly offs, room capacity, teacher and batch workloads (including consecutive classes), minimum breaks, direction-specific branch travel, calendar/exam blocks, linked requirements, and overlapping resources are checked on the server. Positive date-specific windows restrict that teacher on that applicable local date; explicit negative windows override; absent windows are not a blanket prohibition. Consecutive blocking/workload sessions are those that touch without an intervening time gap. No overnight session support; the configured organization week must start on a Monday. Regular classes should always have a subject selected; non-subject session types can be used for workshops or other legitimate activities.
- `cp_review(o,v,expected)` submits a conflict-free draft. Managers approve with `cp_approve` and publish with `cp_publish`. Each transition checks expected revision and current constraints. Missing lecture targets can be reported by the solver and are not treated as hard overlaps; a manager may publish a valid partial or intentionally empty week.
- Publication is **one whole organization-week**. The previously published version of that week is archived transactionally. Partial branch/batch publication is not supported by this checkpoint. A live leave/event added afterwards does not rewrite or cancel a published class. Resolve affected sessions by cloning to a new draft, adapting, validating, reviewing, and publishing again.
- `cp_clone_draft(o,v,w,expected)` creates fresh IDs, shifts local dates when copying a future week, preserves locked sessions and revalidates against current rules. If invalid, cloning fails without partial data. Published/archive entry and association rows are immutable. Public and teacher presentation labels are captured as JSON snapshots at publish time; internal administration views may still use current master-data display names.

## SQL API contracts

Admin/master data use normal tenant RLS. Instructors and non-editing roles cannot read raw teacher contacts, schedule snapshots, or unpublished schedules. Current editor roles: owner, academic manager, operator. Master edits, public links, approval/publication and unlocking require owner/academic manager. Branch manager/viewer roles are stored but do not yet have granular branch-scoped management APIs.

Version RPCs: `cp_create_draft(o,w)` returns UUID; `cp_save_entry(o,v,expected,e)`, `cp_delete_entry(o,v,expected,entry)`, `cp_set_entry_lock(o,v,expected,entry,locked)`, `cp_apply_generated(o,v,expected,entries)`, `cp_approve(o,v,expected)`, `cp_reopen(o,v,expected)`, and `cp_publish(o,v,expected)` return new revision (no-op bulk application returns current revision). Review returns void; fetch refreshed versions after changes. `cp_validate_version(o,v)` returns conflict objects with code, severity, message and affected session IDs. Locked sessions require manager unlock before editing. New session IDs are UUIDs; `start` and `end` include explicit offset (e.g., +05:30). 

Public access requires a manager-enabled batch link (disabled by default). `cp_set_public_batch(o,b,enabled)` returns a random token, or null when disabled. `cp_list_public_batches(o)` returns enabled/disabled links for managers only. Public route: `/schedule/<org-slug>/<token>`; `cp_public_schedule(slug,token,w)` returns published week snapshot or null. Omit w for current academic week; supply a Monday for another published week. Unknown, revoked, unpublished and inactive-batch links return null. Re-enabling a disabled link rotates the token. API returns only the selected batch name and allowlisted published teacher names, subject, type, status, date/time and branch; raw internal session titles, notes, mobile and email are never included. Room names are hidden by default unless the organization branding object has `publicShowRooms: true` at publication time. No PIN/custom-domain integration or public branch-wide kiosk link in this checkpoint.

`cp_import_requirements(o,records)` imports one or many rows in a single transaction; each has `branch_id`, `subject_id`, `batch_ids` (explicit UUID list), `count`, `duration_minutes`, `priority`, optionally `id`. Every batch must have that subject assigned at the selected branch. Duplicate requirement sets (order-independent) are rejected; correct existing records instead.

## Verification and operational limits

Actual isolated PGlite 0.3.16 (PostgreSQL WASM) with the real `btree_gist` extension ran all 12 migration files. **71 checks passed** in the hosted-default-grant simulation (including migration installation, 35 table ACLs, 46 function ACLs, and unchanged GiST exclusion constraint). Re-run:

```sh
cd tests/db
npm ci
npm test
# Simulate historical broad Supabase default grants and extension schema:
CP_SIMULATE_HOSTED_ACL=1 npm test
```

Fixture constructs fictional auth roles/resources in memory, not real academic or personal data. Tested cross-tenant denial, explicit eligibility and resource checks, stale and duplicate session rejection, independent draft scopes, lock/unlock, master edits invalidating a draft/approval, calendar diagnostics, requirement transaction rollback, approval and replacement publication, immutable and safe public snapshots with token rotation, scoped teacher portal, approved leave with affected class count, notifications and actual-status assignment security. This fixture is local; realtime subscriptions, actual external authentication and concurrent multi-process connection/load tests are separate. Migration 015 resets only the 35 named application tables and 46 named application functions, leaving external tables, global default permissions, platform functions and service-role grants unchanged. PGlite serializes transactions in a single process, so live parallel transaction and deployment tests are still required.

Scope limitations: no arbitrary no-code rule builder, recurring availability/leave model in this SQL checkpoint (date-specific windows + weekly offs supported), granular branch management, SaaS subscription enforcement, full DB-backed substitution workflow, multi-branch partial publication, or durable scheduler job persistence/retry across service restart. There is not yet live-verified commercial readiness. Take a backup before any production migration or restore; use separate staging credentials and a restore rehearsal. A damaged configuration or changed hard rule is rejected rather than silently relaxed.

For the next actual hosted two-user/two-tenant acceptance step, follow [STAGING_SMOKE.md](STAGING_SMOKE.md). The guarded opt-in smoke requires an explicitly allowlisted stage project and fictional logins; it never auto-runs in CI or touches production.

## Priority 1 draft editing

The additive migration `020_draft_editing_templates.sql` provides validated atomic bulk edit, rolled-back candidate preview, revision-bound 50-step undo/redo, and immutable weekly template snapshots with revalidated application. Existing published data is unchanged. Full API details, boundaries and the 20-check dedicated PostgreSQL fixture are in [DRAFT_EDITING.md](DRAFT_EDITING.md). Apply after 015; later feature migrations retain their own ACLs.
