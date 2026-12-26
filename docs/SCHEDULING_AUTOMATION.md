# ChronoPlan V6.0 — review-only scheduling automation

V6 reuses the durable scheduler and immutable publication workflow. The
manager-facing **Intelligent scheduling automation** panel is in Timetable
Studio. Ordinary manual generation and scheduling continue without cron.

## Review workflow

- Alternative generation displays all distinct returned solutions side-by-side:
  fulfilled/missing lecture counts, conflict count, common-weight quality
  metrics, and idle/travel minutes where available. The CP-SAT optimisation
  profiles differ, but comparison scores now use the same baseline weights.
  Workload minimises weekly peak capacity use, daily teaching-minute peaks,
  and a capacity-relative convex load term. Travel optimisation penalises
  multiple branches in a day using bounded configured-distance pairs, a
  proxy rather than exact route cost. Hard minimum travel/break constraints,
  coverage priority, solver time limits, and independent validation remain.
- Approved teacher leave (an approved_leave availability interval) queues an
  organisation-scoped review-only proposal for affected future classes. An
  affected editable draft is preferred; otherwise the current publication is
  the source, and the successful proposal may be applied only to an independent
  empty draft. Existing publications are never changed.
- Leave repair tries exact-slot eligible substitute teachers, preserving the
  time, branch, room, batch and original title, even for manually entered
  regular lectures without requirement links. It validates each tentative
  assignment and the entire schedule. Targets are bounded (50 classes, up to
  1000 candidate checks, the generation time limit). Locked or completed
  classes, non-regular sessions, unrelated conflicts or unrepairable classes
  require manual review; no partial result silently drops a class or changes
  time. The exact-slot search is deterministic and bounded; it does not claim
  global optimality. For wider rescheduling, use normal reviewed CP-SAT repair.
- Weekly generation is disabled until a manager enables it in Studio and sets
  the local weekday/hour. It generates the following Monday-start week's
  draft from current lecture requirements, eligibility, availability, events,
  and prior published-week stability inputs. If a current version already
  exists for that week, it skips rather than replacing it. With no lecture
  requirements, it skips with an actionable message.
- Open **Review proposal** to inspect the candidate, differences, and
  alternatives. Choose **Apply reviewed proposal to draft** only after
  checking missing requirements. The manager-only RPC reads the stored
  durable result, checks source/draft revision and current leave, and
  performs database validation/atomic edit. The resulting draft still
  requires the regular review, approve and publish steps. Dismissing a
  proposal cancels its durable job but never deletes a draft or publication.

The leave trigger queues automatically; no automatic cancellation/publishing
or background request happens inside the approved-leave transaction. Pending
runs await a configured dispatch tick. Source changes, no active manager,
missing requirements or exceeded worker bounds produce visible statuses.
Current source does not claim a successful automatic repair of all timetable
patterns.

## Configure optional cron on a dedicated deployment

1. Apply reviewed migration `025_scheduling_automation.sql` after 022 and
   preceding migrations to a disposable/staging ChronoPlan database first.
   Deploy the corresponding updated Python worker and scheduler-proxy Edge
   function together (the old worker does not recognise repairTargetIds).
   Keep existing scheduler token and callback configuration intact.
2. Generate an independent random secret of at least 32 characters privately
   (for example with a password manager). Set Edge secret
   `SCHEDULER_AUTOMATION_CRON_SECRET`. Never use the Supabase service role key
   for the cron header. Never put the secret in Git, browser configuration,
   or screenshots.
3. Deploy the gateway with the same explicit application-level JWT and worker
   authentication configuration as the previous release:

   ```sh
   supabase functions deploy scheduler-proxy --project-ref YOUR_PROJECT_REF --no-verify-jwt
   ```

   The cron-only POST action is `{"action":"automationTick"}` with the
   independent `X-Automation-Token` header. Invalid or absent token returns
   403 before performing service-role work. Browser requests remain subject
   to existing authenticated organisation scopes. No tenant supplied by
   cron/browser is trusted; server selects eligible organisations/jobs.
4. Enable Supabase Cron, pg_net and Vault on the dedicated project only after
   reviewing hosting usage and permission boundaries. Save these private
   Vault secrets using the project's Dashboard Vault interface:

   - `chronoplan_automation_base_url`: https://YOUR_PROJECT_REF.supabase.co
   - `chronoplan_automation_cron_secret`: same independent cron secret as
     the Edge secret above.

   Inspect for an existing job before creating one. The SQL contains only
   Vault references, not secret values. Run as database administrator; do
   not grant browser roles access to Vault or net request queues.

   ```sql
   select jobid,jobname,schedule,active from cron.job
   where jobname='chronoplan-scheduling-automation';
   ```

   If absent, one bounded five-minute tick is sufficient for pilot operation:

   ```sql
   select cron.schedule(
     'chronoplan-scheduling-automation',
     '*/5 * * * *',
     $job$
       select net.http_post(
         url := (select decrypted_secret from vault.decrypted_secrets
                  where name='chronoplan_automation_base_url')
                  || '/functions/v1/scheduler-proxy',
         headers := jsonb_build_object(
           'Content-Type','application/json',
           'X-Automation-Token',(select decrypted_secret
             from vault.decrypted_secrets where name='chronoplan_automation_cron_secret')
         ),
         body := '{"action":"automationTick"}'::jsonb,
         timeout_milliseconds := 90000
       )
       where exists(select 1 from public.scheduling_automation_settings
                      where weekly_enabled and next_run_at<=now())
          or exists(select 1 from public.scheduling_automation_runs where state='pending')
          or exists(select 1 from public.scheduling_automation_runs r
                    join public.generation_jobs j on j.id=r.job_id and j.organization_id=r.organization_id
                    where r.state='queued' and j.status in ('queued','running')
                      and (j.lease_until is null or j.lease_until<=now()));
     $job$
   );
   ```

   This skips idle HTTP calls, bounds each tick to at most 20 new weekly
   requests / 20 pending preparations / 8 dispatches, and uses the existing
   durable five-minute lease and three-attempt retry semantics. Free compute
   limits, unavailable scheduler, or missed cron invocations may delay
   results. Avoid enabling a recurring job on a paid/free service if its usage
   has not been accepted by the operator. To stop dispatch, unschedule the job
   by its verified ID; disable weekly settings separately. No data deletion
   is required.
5. Verify with fictional test organisation/teacher/classes: approve leave;
   inspect pending run; trigger authenticated scheduled tick; inspect valid
   stored result; apply to an independent draft; validate, then verify
   published source ID/status/entries are unchanged. Also enable a weekly
   run and verify duplicate tick does not create another job/draft. Do not
   publish test schedules or run cron against real organisations until
   review and deployment approval.

References: [Supabase Cron](https://supabase.com/docs/guides/cron),
[Edge function secrets](https://supabase.com/docs/guides/functions/secrets),
[Vault](https://supabase.com/docs/guides/database/vault).

## Local verification

- `cd apps/scheduler && python -m pytest -q` (including leave exact-slot,
  infeasible/locked/completed protections, comparable score profiles)
- `cd tests/db && node automation.test.mjs` (fictional PGlite hosted-style
  ACL fixture: manager/outsider denial, approved leave queues without
  mutation, service-scoped job, immutable publication, exact result apply,
  weekly opt-in/de-duplication).
- `cd apps/web && npm run build && npm test`.

No live cron, secrets, real teacher leaves, publications or external services
were changed by this V6 source development. Hosted V6 deployment and
end-to-end cron/worker verification remain separate release steps.
