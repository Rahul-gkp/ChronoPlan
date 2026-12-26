# ChronoPlan V7: version comparison and academic backup/recovery

This feature is shared by both scheduling editions. Apply `029_v7_backup.sql` and `031_v7_backup_automation.sql` after their ordered predecessors on a disposable staging project first. The migration adds explicit authenticated RPCs only, does not change or delete any existing records, and does not introduce an external service.

## Version history

- Open **Version history & comparison**. Select two revisions of saved timetable versions and choose **Compare versions**. The selector contains the latest 300 saved *versions*, not every edit to a draft.
- The server checks editor permission and the selected revision, then returns complete scheduled-session snapshots (independent of default API row pagination). Changes include added, removed and modified classes; timing, subject, branch, session type, requirement, lock, planned status, teacher, batch and classroom changes are visible.
- The matcher first pairs stable entry IDs, then exact normalized content (ignoring order of resource associations and timezone representation), then uniquely matched academic identities or time-slot identities. Ambiguous repeating sessions are reported as added/removed rather than implying an unverified move. Labels use current master names; this is a **plan** comparison, not a historical master-name or actual-class-log comparison.
- Owners/managers can restore a selected archived or published version as a separate draft for its original week. The existing clone RPC checks the current source revision and all current constraints before committing. No existing draft or publication is overwritten. Historical teacher actual-status logs are not cloned.
- The V6 per-draft undo/redo history is still separate and remains bounded/revision-aware.

## Owner academic archive

1. Sign in as the organisation owner. Open **Academic backup & recovery** and download the timestamped JSON file. The RPC reads the selected organisation in a transaction and returns all current saved schedule versions and explicit academic master fields.
2. Keep the downloaded file in encrypted/private owner-controlled storage. Never post it to a public repository, student portal, chat group, or website. Teacher mobile/email fields, membership/auth information, teacher invitation/public link tokens, notification device details, and credentials are deliberately absent. Academic resource names, availability, and schedules are still sensitive.
3. This is a **logical academic archive**, not a full Supabase database backup. It captures plan data and base master data for reference. It does not include actual-status logs, user accounts, audit logs, push settings, student or teacher portal tokens, approval requests, draft edit history, templates, or other operational state. Free-text class names and event titles should not contain private contact details or secrets.
4. Maximum exported/loaded JSON is 20 MB; histories over 3,000 versions or 50,000 sessions are rejected before JSON construction. The UI refuses unsupported archive format, another organisation, a different timezone, malformed rows or duplicate IDs.

## Restore one selected plan safely

1. Upload your original academic JSON into owner-only backup/recovery, select a saved timetable version and click **Preview & validate**.
2. The server creates a temporary draft in a transaction, assigns fresh IDs to all sessions, and performs the same authoritative constraint validation and reservation building as ordinary timetable edits. The preview **rolls back** all writes (including audit rows).
3. If valid, explicitly choose **Create recovered draft**, confirm the week and session count. The server performs the entire transaction again with the latest constraints. If another user's edits/master data change now conflict, no partial draft is left behind. Published versions and existing drafts are not touched.
4. Open the new draft in Timetable Studio and review before publishing via the normal review/approve workflow. Existing resource IDs must still exist in this same organisation; restoring old master records automatically is intentionally unsupported. Cancelled plan status remains cancelled; any archived completed plan status becomes scheduled to avoid importing historical progress. Locks are retained. Maximum 2,000 sessions / 5 MB per restore.
5. For a genuinely lost/deleted database or changed organisation ID, use project-level recovery; this archive cannot reconstruct an Auth account or replace its related data.

## Optional same-project automatic academic snapshots

By default automatic snapshots are **off** and no cron job is installed by any migration. A project administrator can configure a trusted Supabase Cron SQL tick, which stays inside the same PostgreSQL project and needs no Railway, external server, service key or extra Edge function. Follow the provider's [Cron documentation](https://supabase.com/docs/guides/cron) for enabling and creating a job in your plan. In a **disposable test project** first, configure a single administrator-run SQL job (no browser role, no HTTP endpoint), e.g. every hour at minute 15:

```sql
select public.cp_v7_backup_tick();
```

For cron expression use `15 * * * *` (run hourly), or an equivalent supported appointment in Supabase Cron. Do not duplicate the job. The job itself checks due times using the organisation's local timezone; it only processes organisations whose owner explicitly opted in. It processes at most three due organisations each invocation, skips busy tenants and tries them at a later tick. Configure a daily/weekly cadence and local hour in the owner-only **Automatic academic snapshots** panel. Explicitly save and confirm enablement. The next-due time is not proof that cron was created: the last-attempt status and retained archive list indicate actual outcomes. Inspect the provider cron job history as well.

Each retained snapshot contains the same redacted academic payload as the manual archive. The automatic cap is 10 MB per snapshot and the latest three are retained per organisation. Older copies are deleted only after the new copy is inserted successfully in the same transaction; a copy/pruning failure rolls the whole attempt back, retains existing snapshots, and sets a generic failed status. The next normal cadence is scheduled rather than retrying an expensive failing dump every hour. If the archive exceeds the limit, use the manual 20 MB archive or project-level backup instead. Owner-only snapshot download and Open for recovery re-use the same restore validation workflow. Disabling future auto backups leaves retained copies intact.

**This is not disaster recovery.** Same-project copies are lost if the database itself is lost. They consume storage and database resources; enable them only if the owner accepts that bounded usage. Keep private encrypted exports off-project and verify full project backup/restore separately. No cron setup, enablement or production run was performed while building the ZIP.

## Optional recurring private database backup

Project-level backup availability varies by Supabase plan. Configure the project owner's backup/recovery options and verify retention and restore capability for your current plan. See the official [Supabase backups guide](https://supabase.com/docs/guides/platform/backups) and [CLI database dump reference](https://supabase.com/docs/reference/cli/supabase-db-dump). Keep at least one recovery copy outside the live project.

An independent operator can automate a local **public application schema** PostgreSQL logical dump without Railway, GitHub secrets, or a running web server using the supplied `scripts/backup-academic-db.sh`. It is optional and has not been pointed at any live database. The operator needs PostgreSQL client tools and authorized database credentials (direct or session-pooler compatible, not transaction pooler), with TLS configured securely and the proper permissions. Configure a private PostgreSQL service via `~/.pg_service.conf` and password file `~/.pgpass` (0600), using your own project connection details. Never put credentials into the script or source repository.

On a dedicated trusted Linux/macOS host, create a private destination outside the repo:

```bash
mkdir -m 700 "$HOME/chronoplan-private-backups"
PGSERVICE=chronoplan CP_BACKUP_DIR="$HOME/chronoplan-private-backups" bash scripts/backup-academic-db.sh
```

The script performs a transaction-consistent custom-format dump of the public schema, verifies its archive table of contents using `pg_restore --list`, and stores it locally with restrictive permissions. This operation can contain private contacts and other sensitive rows. Use an encrypted volume and a verified backup/retention policy; do not copy it to public or shared storage. The script never deletes earlier files. Do not run it against a third-party or production database without owner authorization.

To schedule it daily at a time of your choice on a trusted host, configure cron (example only; use the actual absolute paths and a restricted user):

```cron
30 1 * * * PGSERVICE=chronoplan CP_BACKUP_DIR=/home/operator/chronoplan-private-backups /usr/bin/bash /home/operator/ChronoPlan/scripts/backup-academic-db.sh
```

This requires the backup host to be online when the job runs; manual/app archive backups and timetable hosting do not. A scheduled run is not a guarantee of recovery. Monitor failures, check fresh backup dates, test archives in an isolated project, and follow provider-supported restore instructions. This **public-only** dump is not a complete Supabase backup: Auth, storage objects, Edge secrets/configuration and other schemas are separate. RLS and permissions must be preserved and independently audited before going live. Never apply a raw dump or schema reset to the live project. For full project disaster recovery, use a supported project-level backup/restore workflow and secure handling of Auth and storage data.

## Verification scope

The included fictional PGlite fixture (`node tests/db/v7-backup.test.mjs`, install test dependencies first) exercises server role boundaries, archive redaction, stale version denial, preview rollback, invalid restore rollback, new draft integrity and immutable source preservation, service-only tick, owner opt-in, three-copy retention and failure rollback. The React/Vitest tests cover exact and ambiguous diff matching and archive parsing. Actual hosted recovery, scheduled backup host, disaster-recovery drill and production credentials remain operator setup/verification steps; no live deployment is performed.
