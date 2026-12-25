# Deployment and configuration

## 0. Read before hosting

The project is an independent development checkpoint. Use a disposable Supabase project and fictional records first. Database and API security must be verified using two independent organisations before inviting actual staff. Check [TEST_RESULTS](TEST_RESULTS.md) and [PROJECT_PROGRESS](../PROJECT_PROGRESS.md) for open commercial-release blockers. Hosting accounts, live credentials and real data have not been used.

The frontend talks to Supabase using a public anon key. The Supabase Edge Function authenticates the signed-in caller and checks organisation membership/permissions before invoking the Python scheduler with its separate internal token. The scheduler never receives a Supabase service-role key, and the browser never sees the scheduler token.

## 1. Supabase

1. Create a **new** project dedicated to ChronoPlan. Open the SQL editor; run the migrations in `supabase/migrations` in ascending order. Current migration set includes normalized tenant/scheduling schema, workflow/publication snapshots, import, in-app notifications, teacher access/leave and academic calendar (001–006, 010–014, plus any subsequent packaged migrations). Review results after each; do not repeat a script indiscriminately, and stop if a script fails. With locally installed Supabase CLI and Docker, the equivalent staging workflow is `supabase init` (once if no config exists), `supabase start`, and `supabase db reset` **only for an empty disposable local instance**. Never reset a deployed database. For a remote test project, `supabase link --project-ref <reference>` and `supabase db push` may be used after reviewing migration history. Read `docs/DATABASE.md`.
2. Under Authentication, enable email/password and configure permitted site and redirect URLs (initially `http://localhost:5173`); keep email confirmation enabled when deploying for staff. Configure SMTP securely if needed; optional phone OTP requires a supported provider and is not part of this checkpoint’s verified workflow.
3. From Supabase’s project settings, copy its URL and public anon key (not the service-role key) to `apps/web/.env.local`. Run the frontend as in README.
4. Signup, confirm email if required, sign in, create an organisation. Start from empty master records; optionally import reviewed onboarding templates from `supabase/seed`.

## 2. Scheduler local development

PowerShell (from project root):
```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r apps/scheduler/requirements.txt
# Generate an internal token, keep it private, and set the same value in the Edge Function secrets.
$env:SCHEDULER_INTERNAL_TOKEN = (.\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(48))")
cd apps/scheduler
..\..\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8080
```

Check `http://127.0.0.1:8080/health`; all generation, validation and job endpoints require the internal token and an organisation scope. Test them using fictional fixtures: run `python -m pytest -q tests/integration` from the root with the test dependencies installed.

An existing hosted Supabase Edge Function **cannot** call your PC’s 127.0.0.1. Supply a reachable scheduler HTTPS URL to that Function; do not expose a development port or copy the token into Vite. For isolated local Supabase CLI Edge development, use an address the Edge Runtime can reach (platform networking differs), and supply the environment in a private local file. This project does not include a turnkey local Supabase stack.

### Docker Compose

Copy the root `.env.example` to `.env` and configure both publicly usable Supabase variables and the secret internal token. Run `docker compose up --build`. This starts the Vite development server and scheduler on **loopback** ports 5173/8080. It does not provision Supabase, configure the Edge gateway or make the scheduler accessible from a hosted Edge service. Do not change loopback exposure to internet-facing just to bypass this restriction. Stop with `docker compose down`. Docker runtime was not available during this checkpoint’s validation.

## 3. Optional staging scheduler on Cloud Run

You can use another compatible container service. The Dockerfile is in `apps/scheduler`. Verify current provider pricing, IAM permissions and quotas before provisioning. The following is an example for a new staging service; it has **not** been executed.

- Set up and authenticate your Google Cloud CLI on a project you control. Generate a new random internal token. Store it in Secret Manager as `chronoplan-scheduler-token`; grant the Cloud Run service account access to just that secret.
- Build and deploy from `apps/scheduler`, selecting a region near the Supabase database. Example:

```bash
gcloud run deploy chronoplan-scheduler --source . --region REGION \
  --port 8080 --max-instances 1 --min-instances 0 \
  --memory 1Gi --cpu 1 --no-cpu-throttling \
  --allow-unauthenticated \
  --set-secrets SCHEDULER_INTERNAL_TOKEN=chronoplan-scheduler-token:latest
```

The example allows network access to the service because its current Edge gateway uses app-level secret authentication, not a Google identity token. Only the health endpoint is unauthenticated; the API requires the secret token on every request. For an enterprise deployment, configure private authenticated ingress and service-to-service IAM; the gateway must be updated accordingly. `--no-cpu-throttling` allows background jobs to run while there is no request and can incur compute charges; keep staging costs in mind. The current in-process job registry is **not restart durable**. A single instance reduces routing mismatches but cannot guarantee job persistence; Cloud Run may stop or restart an instance. Do not claim production-grade durable scheduling until the job queue is persisted. A lost job should be re-run against the latest draft revision.

Save the service URL and confirm its `/health` responds over HTTPS.

## 4. Edge gateway

From the project root, after linking the correct **staging** Supabase project:

```bash
supabase secrets set SCHEDULER_URL=https://YOUR_SCHEDULER_SERVICE
# Set SCHEDULER_INTERNAL_TOKEN to the exact same secret as the scheduler,
# through the dashboard's Edge Function secrets screen or secure CLI operation.
supabase functions deploy scheduler-proxy
```

The gateway automatically obtains `SUPABASE_URL` and `SUPABASE_ANON_KEY` in a hosted Supabase Edge Runtime. Verify request JWT handling with email/password authentication and make sure function-level configuration has not disabled authorization. Do not put secrets in command history, screenshots, Git, frontend files, or `VITE_*` variables. If requests get 401, verify authentication and token separately; if 503, verify scheduler URL and secret have been configured. If a job is missing after a container restart, regenerate rather than applying stale results.

## 5. Cloudflare Pages frontend

1. Connect a Git repository whose root contains the project, or build a static artifact locally. For Git integration:
   - Framework preset: Vite (or no preset, with manual command).
   - Root directory: repository root.
   - Build command: `npm --prefix apps/web ci && npm --prefix apps/web run build`
   - Output directory: `apps/web/dist`
   - Build environment: Node.js 22 or later.
2. Add only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as Pages build variables. Changing them requires rebuilding. The public anon key is designed for clients; tenant access is protected by RLS and scoped RPCs.
3. If uploading instead of Git integration, build with the configured env file under `apps/web` and upload the **contents** of its `dist` folder. Preserve the SPA redirect/fallback file shipped with the static build. The manual GitHub Actions artifact can also build from repository variables under those exact names.
4. Add the actual HTTPS frontend URL to Supabase Auth Site URL/redirect allowlist. Retest login and public schedule routes in a clean browser. HTTPS is required for installable PWA/worker capabilities.
5. Verify an anonymous request to a public batch timetable cannot read teacher contact details, unpublished drafts, internal notes, other batches or another organisation. Never enable public DB table reads merely to fix a missing schedule.

## 6. Before real use

- Run the test suite; repeat the actual acceptance checklist in `docs/TEST_RESULTS.md` against staging. Test owner/operator/teacher permissions and two tenants. Use only fictional records until verified.
- Confirm all hard constraints on server and solver match. Validate date-specific leave, room capacity, cross-branch travel, workload, combined batches, exam blocks, locks and stale revisions. Where a documented constraint is unimplemented, do not publish affected schedules.
- Audit migrations for destructive operations, test backup/restore, test rollback and preserve a database snapshot before important changes.
- Keep production keys private, configure strict CSP/HTTPS and operational monitoring, and test rate limiting/load. Set up a durable job store before commercial deployment. Public links must never include internal contact data.
- CI performs isolated tests/builds; it does **not** automatically deploy, create a Cloud account, incur charges, apply migrations, or activate external messaging.
