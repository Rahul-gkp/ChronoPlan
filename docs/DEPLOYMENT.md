> **V6 reference:** for V7 use V7_DEPLOYMENT.md, V7_FEATURES.md and V7_TEST_RESULTS.md. This material describes the prior release; do not reuse live credentials or treat historical verification as V7 evidence.

# Deployment and configuration

## 0. Read before hosting

The project is an independent development checkpoint. Use a disposable Supabase project and fictional records first. Database and API security must be verified using two independent organisations before inviting actual staff. Check [TEST_RESULTS](TEST_RESULTS.md) and [PROJECT_PROGRESS](../PROJECT_PROGRESS.md) for open commercial-release blockers. Hosting accounts, live credentials and real data have not been used.

The frontend talks to Supabase using a public anon key. The Supabase Edge Function authenticates the signed-in caller and checks organisation membership/permissions before invoking the Python scheduler with its separate internal token. The scheduler never receives a Supabase service-role key, and the browser never sees the scheduler token.

## 1. Supabase

1. Create a **new** project dedicated to ChronoPlan. Open the SQL editor; run the migrations in `supabase/migrations` in ascending order. Current migration set includes normalized tenant/scheduling schema, workflow/publication snapshots, import, in-app notifications, teacher access/leave and academic calendar (001–006, 010–015, 020 draft editing and 021 durable scheduler jobs, plus later reviewed migrations). Review results after each; do not repeat a script indiscriminately, and stop if a script fails. With locally installed Supabase CLI and Docker, the equivalent staging workflow is `supabase init` (once if no config exists), `supabase start`, and `supabase db reset` **only for an empty disposable local instance**. Never reset a deployed database. For a remote test project, `supabase link --project-ref <reference>` and `supabase db push` may be used after reviewing migration history. Read `docs/DATABASE.md`.
2. Under Authentication, enable email/password and configure permitted site and redirect URLs (initially `http://localhost:5173`); keep email confirmation enabled when deploying for staff. Configure SMTP securely if needed; optional phone OTP requires a supported provider and is not part of this checkpoint’s verified workflow.
3. From Supabase’s project settings, copy its URL and public anon key (not the service-role key) to `apps/web/.env.local`. Run the frontend as in README.
4. Signup, confirm email if required, sign in, create an organisation. Start from empty master records; optionally import reviewed onboarding templates from `supabase/seed`.

## 2. Scheduler local development

PowerShell (from project root):
```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r apps/scheduler/requirements.txt
# Generate an internal token, keep it private, and set the same value in the Edge Function secrets.
$env:SCHEDULER_MODE = "memory" # Explicit disposable local-development mode
$env:SCHEDULER_INTERNAL_TOKEN = (.\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(48))")
cd apps/scheduler
..\..\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8080
```

Check `http://127.0.0.1:8080/health`; memory mode is intentionally non-persistent and must not be used as the remote staging worker. All generation, validation and job endpoints require the internal token and an organisation scope. Test them using fictional fixtures: run `python -m pytest -q tests/integration` from the root with the test dependencies installed.

An existing hosted Supabase Edge Function **cannot** call your PC’s 127.0.0.1. Supply a reachable scheduler HTTPS URL to that Function; do not expose a development port or copy the token into Vite. For isolated local Supabase CLI Edge development, use an address the Edge Runtime can reach (platform networking differs), and supply the environment in a private local file. This project does not include a turnkey local Supabase stack.

### Docker Compose

Copy the root `.env.example` to `.env` and configure both publicly usable Supabase variables and the secret internal token. Run `docker compose up --build`. This starts the Vite development server and scheduler on **loopback** ports 5173/8080. It does not provision Supabase, configure the Edge gateway or make the scheduler accessible from a hosted Edge service. Do not change loopback exposure to internet-facing just to bypass this restriction. Stop with `docker compose down`. Docker runtime was not available during this checkpoint’s validation.

## 3. Preferred card-free staging scheduler: Railway Free Docker

[Railway Free](https://docs.railway.com/pricing/free-plan) advertises a $0 plan with a $5 monthly resource allowance and no card; new accounts may start with a one-time, no-payment 30-day trial. Confirm your own workspace plan and shift to recurring Free after the trial if required. Services sleep on outbound inactivity and stop when the allowance expires. This is an intermittent staging host, not commercial availability.

1. Connect the reviewed GitHub commit/branch to **one** Railway service in a dedicated staging project; root directory `/apps/scheduler`, Dockerfile `Dockerfile`, one replica, sleep enabled, 1 vCPU and 500 MB RAM maximum, health path `/health`, no extra database, disk or agent services. Leave Supabase and GitHub Pages unchanged.
2. Configure the same protected runtime variables documented in the Render-compatible table below. Use exactly the same generated internal token in the scheduler and Supabase Edge secrets. Do not put secret keys in source or in frontend variables.
3. Generate a Railway-provided HTTPS domain. Verify `/health` returns HTTP 200 with status ok, OR-Tools CP-SAT, durable mode and durableConfigured true; unauthenticated validation must return 401. Confirm no billing upgrade or paid resource.
4. Configure the dedicated Supabase Edge gateway and use a fictional isolated tenant to verify the actual job, durable callback, validation and draft application. Railway staging completed those checks on 26 Dec 2026 (IST); neither actual timetables nor public links were changed. See PROJECT_PROGRESS.md.

### Alternative: Render Free Docker (account verification required)

The [Render Free web service](https://render.com/docs/free) offers a **staging** compute option, but Render rejected service creation on this account without payment information; it is not guaranteed card-free: 512 MB RAM, shared 750 free instance hours per workspace/month, approximately one-minute wake after 15 idle minutes, ephemeral filesystem. It may suspend or restart, and bandwidth/build quotas apply. Do not add a paid database/disks/background worker or enable billing/chargeable upgrades merely to deploy ChronoPlan. Check the plan and usage before confirming. [Docker deployment](https://render.com/docs/docker) and [Blueprint reference](https://render.com/docs/blueprint-spec).

A supported new Hugging Face Docker/compute Space now needs a subscription even if its CPU hardware price is zero ([official Spaces docs](https://huggingface.co/docs/hub/spaces-overview)). Google Cloud Run requires an active billing account even for Free Tier ([Cloud Billing docs](https://docs.cloud.google.com/docs/get-started/learn-about-billing)). Ordinary Cloudflare Pages/Workers cannot run this native OR-Tools Python executable. Use the portable Dockerfile on an explicitly authorized compatible container provider; do not promise free commercial uptime.

### Render setup, one service only

1. Deploy from the authorized ChronoPlan repository branch containing the tested Priority 1 changes. Create a Web Service with runtime **Docker**, plan **Free**, root directory `apps/scheduler`, Dockerfile path `./Dockerfile`, Docker context `.`, health check `/health`, and auto-deploy off. The repository's `render.yaml` represents exactly this single service, with no other resources. Do not make a private repository public just to deploy it.
2. Set the following runtime environment through the protected Render settings (never Git, build arguments, logs or frontend):

   | Name | Value |
   |---|---|
   | SCHEDULER_MODE | durable |
   | SCHEDULER_INTERNAL_TOKEN | A new random token (at least 32 characters), **same** value in Supabase Edge secrets |
   | SCHEDULER_CALLBACK_URL | https://YOUR_DEDICATED_PROJECT_REF.supabase.co/functions/v1/scheduler-proxy |
   | SCHEDULER_CALLBACK_API_KEY | That same project's **public anon/publishable** key only. Never service_role or secret key |
   | SCHEDULER_WORKERS | 1 |
   | SCHEDULER_MAX_QUEUE | 4 |
   | SCHEDULER_MAX_PAYLOAD_BYTES | 1000000 |
   | SCHEDULER_MAX_OCCURRENCES | 3000 |
   | SCHEDULER_MAX_CHOICES | 18000 |
   | SCHEDULER_MAX_TIME_SECONDS | 30 |

   Set a random token generated locally using a password manager or `python -c "import secrets; print(secrets.token_urlsafe(48))"`. Keep it in secure settings. Never paste it in chat or screenshots. The Dockerfile honors Render's injected `PORT` and binds one worker on `0.0.0.0`.
3. Deploy the reviewed commit manually. Open its HTTPS `/health`. Expect `status: "ok"`, `engine: "OR-Tools CP-SAT"`, `mode: "durable"`, and `durableConfigured: true`. This checks process and callback configuration only; it does not prove a live database connection, solver job or callback. An unauthenticated POST to `/v1/validate` must return HTTP 401. Do not expose the token to the browser.
4. Configure the Edge gateway as below, then perform the fictional full live smoke. Render Free limits are intentional: narrow very large generation scopes; a bounded error or partial feasible result is preferable to process exhaustion or fabricated success. No paid resources have been provisioned and this hosted path remains to be verified.

## 4. Durable Edge gateway startup

1. In the **dedicated** Supabase project apply all approved migrations in order, including `021_scheduler_jobs.sql` (and 020 before it). This stores tenant/draft/revision-bound jobs and leases with no direct client access. Do not apply to an unrelated existing project.
2. Set Edge Function secrets through protected settings:

   - `SCHEDULER_URL`: the Railway or Render service's HTTPS origin, without a path.
   - `SCHEDULER_INTERNAL_TOKEN`: exact runtime token from the scheduler host, never a Vite variable.

   Hosted Supabase injects its own URL, public anon key and service-role key **inside** Edge. The worker does not receive the service-role key. Browser actions use Auth `getUser` plus editor permission scoped to the requested organization; worker callbacks use a separately checked scheduler token and per-attempt UUID lease, with narrowly authorized service-role RPCs.
3. Deploy only this function via CLI after verifying the selected project:

   ```bash
   supabase functions deploy scheduler-proxy --project-ref YOUR_DEDICATED_PROJECT_REF --no-verify-jwt
   ```

   The callback uses an API key plus scheduler token rather than a user JWT, so the platform's default legacy JWT gate must be off **for this one function only**. The function itself authenticates every user action and separately verifies worker callbacks before admin RPCs. Do not change other functions or disable application authorization. See [Supabase function authorization headers](https://supabase.com/docs/guides/functions/auth-headers) and [background tasks](https://supabase.com/docs/guides/functions/background-tasks). Browser JWT and cross-tenant denial must be retested after deployment.
4. From the staging UI generate a draft with the actual current draft ID and revision. The Edge function commits a durable request first and dispatches using `EdgeRuntime.waitUntil`. It may take about a minute to wake a sleeping worker. Progress is coarse; the worker callback stores a terminal result even if the browser closes, and refresh can resume via job list/status. A lost or unconfirmed worker attempt has a five-minute lease; a later authorized poll can retry the same stored request (at most three attempts). A canceled or superseded revision cannot accept a late callback. There is no always-running queue daemon: if dispatch fails and nobody polls, recovery waits for the next authorized status check. Terminal previews are retained up to 30 days/100 per tenant, then pruned on explicit new generation. No timetable is written until an authorized apply at the current revision; repair proposals require manual review.
5. The validation route (including import/substitution preview) may initially fail while the free service wakes. Retry shortly; a cold start is not a valid conflict check. No request is applied merely because the worker is unavailable.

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
- Keep production keys private, configure strict CSP/HTTPS and operational monitoring, and test rate limiting/load. Durable preview jobs are implemented but need deployed callback/restart verification and suitable always-on capacity before commercial deployment. Public links must never include internal contact data.
- CI performs isolated tests/builds; it does **not** automatically deploy, create a Cloud account, incur charges, apply migrations, or activate external messaging.
