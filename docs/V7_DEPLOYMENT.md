# Deploy or rehost ChronoPlan V7 safely

This is an independent build. No hosted V7 is created automatically. Use a new dedicated Supabase test project first. Keep the existing V6 app, database, previous build artifacts and configuration untouched.

## 1. Database

Install base schema by executing each file in `supabase/migrations/` in sorted numeric order. There are 22 files:
```
001, 002, 003, 004, 005, 006,
010, 011, 012, 013, 014, 015,
020, 021, 022, 023, 025,
026, 028, 029, 030, 031
```
The last five are V7 changes. They add actual rule preview/application, scoped staff/branch requests, owner backup and version snapshots, staged generation correlation and atomic week preparation, and optional automatic snapshots. No destructive migration of existing records is intended. Do not rerun prior SQL against existing production tables. Make a verified independent backup and restore to a separate project before applying the five new migrations on a V6 database. Understand that fresh project migration history and existing manually applied migration timestamps may differ; reconcile before any CLI db push. Never `db reset` a remote database.

Enable email/password auth with appropriate email confirmation and exact site URLs/redirects. Use a new fictional owner and teacher account for tests. Students **do not need accounts**.

## 2. Scheduler gateway

### Main Edition: Python CP-SAT + authenticated Supabase gateway

Deploy the supplied reviewed scheduler container (`apps/scheduler/Dockerfile`) on your own reachable authorized worker host. Use a distinct service/URL for V7; do not replace the live worker while V6 is in use. The external worker is the original Python OR-Tools CP-SAT implementation. It needs durable mode and the same security boundary as V6:

- `SCHEDULER_MODE=durable`
- `SCHEDULER_INTERNAL_TOKEN`: private random token at least 32 characters, shared only between gateway and worker.
- `SCHEDULER_CALLBACK_URL=https://YOUR_NEW_PROJECT_REF.supabase.co/functions/v1/scheduler-proxy`
- `SCHEDULER_CALLBACK_API_KEY`: new project's public anon/publishable key, no service role.
- Set suitable worker resources and a reasonable job/time/payload cap according to the provided worker configuration.

Configure the Supabase function secrets `SCHEDULER_URL` (trusted worker HTTPS origin), `SCHEDULER_INTERNAL_TOKEN`, and optionally the trusted fallback URL and preference if explicitly configured. Never set these in frontend Vite or expose the service-role key to Python. Verify worker `/health`, then deploy the bundled updated gateway; it accepts a V7 client correlation identifier and strips it before sending the original solver payload.

```powershell
supabase login
supabase init
supabase link --project-ref YOUR_NEW_PROJECT_REF
supabase functions deploy scheduler-proxy --project-ref YOUR_NEW_PROJECT_REF --no-verify-jwt
supabase functions deploy push-config --project-ref YOUR_NEW_PROJECT_REF --no-verify-jwt
supabase functions deploy push-dispatch --project-ref YOUR_NEW_PROJECT_REF --no-verify-jwt
```

Skip init if already initialized. See original worker configuration and local fallback guide [DEPLOYMENT.md](DEPLOYMENT.md) and [V6_SCHEDULER_FALLBACK.md](V6_SCHEDULER_FALLBACK.md) for generic service setup. Ignore historical live V6 verification as evidence of V7 readiness. Do not activate a paid service without reviewing costs. Use the same edition in the frontend, function and worker; do not overwrite the Logic-only gateway.


## 3. Frontend and GitHub hosting

Use a new folder, and new separate repository if you choose GitHub Pages for eligible noncommercial/test use. GitHub Pages is static and its terms restrict commercial SaaS hosting; choose a permitted static host for a commercial rollout. Review [GitHub Pages terms](https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features).

Copy the frontend example to `apps/web/.env.local`. Enter only your own public values:
```
VITE_SUPABASE_URL=https://YOUR_NEW_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_PUBLIC_ANON_OR_PUBLISHABLE_KEY
```
```
npm --prefix apps/web ci
npm --prefix apps/web run dev
npm --prefix apps/web run build
```
For GitHub Pages, set these two public values as repository Actions Variables. Enable Pages → GitHub Actions and run the included Pages workflow, which handles nested project paths and SPA public route refresh. Update exact Supabase Auth allowed URLs. The supplied portable build is not preconnected and cannot be made live by uploading it unchanged. Rebuild with actual public values.

## 4. Optional automation

- Existing weekly generation and leave queue: [Scheduling automation](SCHEDULING_AUTOMATION.md). This requires configured scheduler-proxy cron secret and Supabase Cron; no enabled weekly rule by default.
- V7 recurring academic backup: [Backup and history](V7_BACKUP_HISTORY.md). Project administrator configures a trusted Supabase Cron SQL tick (`select public.cp_v7_backup_tick();`), and owner opts in to daily/weekly snapshots. Retains three same-project logical copies; download private files and use appropriate disaster recovery backup outside the project.
- Device reminders and reception: [Push and board](PUSH_BOARD_TEACHER_LINKS.md). Only enable push after VAPID configuration and opted-in test device. Existing in-app notifications do not require external push providers.

## 5. Verify V7 before switching

Follow [V7 acceptance tests](V7_TEST_RESULTS.md) and the module guides. Verify a combined lecture, immutable exam lock, travel restriction, leave availability, multi-stage preview and single commit with stale revision denied. Use two organisations and a branch manager with only one branch; reject cross-tenant and cross-branch access. Publish a fictional timetable and verify a signed-out student batch QR and revision/revocation. Test actual PDF and Excel, scheduled backup, recovery as a new draft and device notifications on a separate test setup.

Keep the previous live V6 source/build, database backup, secrets and rollback instructions. Do not publish real data or apply changes to the live project until separately authorized. No new GitHub repository, live migration, billing change or hosted deployment was made during ZIP creation.
