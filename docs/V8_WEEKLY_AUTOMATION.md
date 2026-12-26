# V8 automatic weekly drafts (both editions)

## Manager workflow

1. Configure actual teachers, subjects, eligibility, weekly lecture targets, operating days, time slots, branches, classrooms, capacities, leaves/availability, travel times, and calendar closures. No fabricated room or teacher data is used.
2. In **Timetable Studio → Intelligent scheduling automation → Automatic weekly drafts**, select one engine:
   - **Logic / Supabase native**: no Python or Railway; bounded native search; may return a feasible partial timetable with unmet lectures.
   - **Main / OR-Tools**: stronger CP-SAT search; requires the existing working Python service (Railway or another configured trusted worker).
3. Enable the schedule, choose weekday, time and IANA trigger timezone (e.g., Friday 18:30 Asia/Kolkata), and save. The next Monday–Sunday week is calculated in the organisation timezone. Changing the trigger timezone does not change academic hours.
4. A secure administrator-installed cron is required. Saving settings never installs or starts cron automatically. The panel shows the next trigger and the actual run history. The first cron tick at/after the selected time queues an empty draft for the chosen engine; subsequent ticks recover/complete results. No external notification service is required.
5. When complete, the manager receives an in-app notification. A valid result is saved in **Draft** with count of scheduled and missing lectures. Open it, inspect workload, room use, conflicts, locked exams, and unmet lessons, then explicitly review/approve/publish. No automatic publishing.
6. If another timetable already exists for that week, automation skips it rather than overwriting. The prior published week's placement is a soft preference only; exams are not blindly duplicated. Calendar blockers, verified eligibility, leaves and required rooms are respected. Large Logic requests can time out or leave lessons unmet; use manual staged generation to improve coverage.
7. Stale draft edits or master data changes block automatic application. Cancel a pending/queued run or use Studio's manual generator to recover an error. Worker leases retry a transient interrupted dispatch up to three times; an expired abandoned request is marked failed after thirty minutes of no progress. Engine changes affect future weekly runs, and never dispatch the other engine for a previously claimed week. Disable the setting to stop future weekly runs; cancel an already queued run explicitly.
8. Enabling V8 disables the previous V7 weekly trigger for this organisation. V7 historical proposals and approved-leave repair review remain available; legacy leave automation keeps its existing dispatch configuration.

## Deployment (optional; leave OFF until approved)

- Apply the shared additive migrations in numeric order, including **035_logic_shared_jobs.sql** (for Main fresh projects too), **036_v8_building_rooms.sql**, and **037_v8_weekly_automation.sql**, followed by 038–039 for the rest of the V8 user-facing features; keep all other edition-specific migrations in their shipped order. On a shared project where migrations through 035 are already applied, apply only new migrations, never recreate existing data.
- Verify the same project hosts two separately named functions: Main **scheduler-proxy** from the Main repo; Logic **logic-scheduler-proxy** from the Logic repo, not the legacy standalone native scheduler-proxy. Never overwrite Main's proxy with Logic source. An independent fresh Logic project must deploy logic-scheduler-proxy and build with `VITE_SCHEDULER_FUNCTION=logic-scheduler-proxy`. Main-alone projects may deploy only the Python proxy; do not select an uninstalled engine.
- Keep browser variables limited to the project's public URL and publishable/anon key. Existing function internal service-role auth remains server-only.
- Deploy updated gateway functions with existing JWT config (`verify_jwt=false` and the gateway explicitly validates browser auth; cron is separately authenticated). Set a cryptographically random `SCHEDULER_AUTOMATION_CRON_SECRET` of 32+ characters via Supabase Edge Function secrets. Do not use the Python worker token, a browser JWT, an anon key, or a committed credential as the cron secret.
- Enable Supabase Cron/pg_cron and pg_net only on an approved project; use vault-stored secret + endpoint URL. See official current docs: [Cron](https://supabase.com/docs/guides/cron), [Schedule Edge Functions](https://supabase.com/docs/guides/functions/schedule-functions), [Vault](https://supabase.com/docs/guides/database/vault).
- Create one optional cron job per **installed** engine endpoint. The database owns the per-organisation engine selection, so both installed endpoints can tick safely without duplicating a draft. A five-minute interval is enough for a small pilot; larger deployments may require shorter intervals or quota review. Edge invocations count against project quotas; actual costs depend on plan and volume, not a guarantee of free usage.
- Each cron makes a POST to `https://<project-ref>.supabase.co/functions/v1/scheduler-proxy` (Main) or `https://<project-ref>.supabase.co/functions/v1/logic-scheduler-proxy` (Logic), with body `{"action":"v8AutomationTick"}`, header `Content-Type: application/json`, and `X-Automation-Token` read from Vault at execution time. Never include client-selected organisation, schedule, job or engine data; ignored by endpoint. Do not add this action to V7 cron without deploying 037 + updated functions.
- Illustrative SQL template for a single Logic cron, **not run automatically** (replace Vault names only after creating their secret values through the dashboard; do not store values in this file):

~~~sql
-- Check for existing job names first. Configure only one job for each installed engine.
select cron.schedule(
  'chronoplan-v8-logic-weekly',
  '*/5 * * * *',
  $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets
      where name = 'chronoplan_logic_weekly_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'X-Automation-Token', (select decrypted_secret from vault.decrypted_secrets
        where name = 'chronoplan_weekly_cron_token')
    ),
    body := '{"action":"v8AutomationTick"}'::jsonb,
    timeout_milliseconds := 10000
  );
  $job$
);
~~~

For Main, use a distinct job name `chronoplan-v8-main-weekly` and a Vault URL named `chronoplan_main_weekly_url` pointing to the existing Main proxy. Inspect existing cron setup and never create duplicate jobs with old names. Verify each endpoint returns 403 without the correct secret and 202 with the configured secret; keep weekly settings disabled until the manager confirms. Inspect Cron run history and Edge logs (never log secret headers). Remove the relevant cron job via the Supabase Cron UI if stopping it; normal settings still remain disabled independently.

## Local verification

- `cd tests/db && npm ci && node --experimental-strip-types v8-weekly-automation.test.mjs`: local isolated PGlite fixture with hosted-style grants, exact manager role scope and both job queues. Logic uses the real native solver; Main checks the database contract with a deterministic fixture output by default. For the actual SQL-to-CP-SAT bridge test, install Main scheduler dependencies and set CHRONOPLAN_V8_PYTHON to that Python executable before running the same fixture. The isolated real-worker solve and database draft apply can then be checked together.
- `node tests/staging/scheduler-proxy.test.mjs` on Main and `CP_SHARED_DB_TEST=1 node tests/staging/scheduler-proxy.test.mjs` on Logic after installing frontend dependencies: mocked secure gateway/queue routing, actual native solve on Logic.
- Hosted cron is not enabled by this release. Real production credentials, hosted weekly execution and full real Momentum timetable generation still need manager-reviewed acceptance testing.
