# ChronoPlan V6.0 Ultra

**Schedule smarter. Eliminate conflicts. Simplify academic management.**

Independent academic timetable and scheduling application for Indian coaching institutes and schools. React/TypeScript + Supabase/PostgreSQL + OR-Tools/FastAPI. No attendance, payroll, biometric, paid AI API or external messaging provider is needed.

> **V6 release candidate, not a certified commercial release.** The previous live V5 release uses GitHub Pages, a dedicated Supabase project and a Railway Python worker. V6 is developed independently on the release branch; live migrations, updated worker/Edge deployment and rollout are gated by staged testing and approval. Read [V6 user guide](docs/V6_USER_GUIDE.md), [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md), [feature status](docs/FEATURE_STATUS.md) and [test results](docs/TEST_RESULTS.md) before using real data.

## Quick start

1. Extract this ZIP to a new folder. Install Node.js 22+, Python 3.12+, and Git (optional).
2. Create a **new, independent** Supabase project. Use its SQL editor or Supabase CLI to apply `supabase/migrations/*.sql` in ascending numerical order. Do not apply these scripts to another project’s existing database. Review the [database setup guide](docs/DATABASE.md).
3. Copy `apps/web/.env.example` to `apps/web/.env.local`; replace both placeholders with your Supabase project URL and **public anon key**. Do not copy the service-role key.
4. Run:
   ```powershell
   cd apps/web
   npm ci
   npm run dev
   ```
   Open the URL printed by Vite (usually `http://localhost:5173`). Sign up using email/password, confirm email if your Supabase project requires it, sign in, and create an organisation.
5. To enable validation and automatic generation, start the scheduler and configure the Supabase Edge gateway as described in [Deployment and configuration](docs/DEPLOYMENT.md). The frontend does not contain or need the internal scheduler token.

Empty organisations are intentional. No institution records are shipped or seeded automatically. Use fictional records for evaluation and review aliases, duplicates and subject eligibility before importing your own authorized records.

## How to use it

- [Administrator and timetable operator guide](docs/ADMIN_GUIDE.md)
- [Teacher and student access guide](docs/TEACHER_GUIDE.md)
- [Timetable import guide](docs/IMPORT.md)
- [Deployment and configuration](docs/DEPLOYMENT.md)
- [Tests and acceptance checklist](docs/TEST_RESULTS.md)
- [Dedicated live staging smoke runbook](docs/STAGING_SMOKE.md)

## Local tests

From the extracted project root:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r apps/scheduler/requirements.txt -r tests/integration/requirements.txt
cd apps/scheduler
..\..\.venv\Scripts\python.exe -m pytest -q
cd ../..
.\.venv\Scripts\python.exe -m pytest -q tests/integration
npm --prefix apps/web ci
npm --prefix apps/web run build
npm --prefix apps/web run test
npm --prefix tests/db ci --no-audit --no-fund
npm --prefix tests/db test
```

Linux/macOS: use `python3.12` and `.venv/bin/python` instead. Test fixtures contain fictional data only. The deployment workflows compile/test source and do not automatically provision a paid service.

## Project layout

```
apps/web/                 React frontend
apps/scheduler/           FastAPI + actual CP-SAT solver
packages/shared-types/    Shared interface contract
supabase/migrations/      Ordered database migrations
supabase/functions/       Authenticated scheduler gateway
supabase/seed/            Public onboarding notes (no private seeds)
tests/integration/        Cross-tenant scheduler HTTP-contract tests
tests/db/                 Isolated PGlite PostgreSQL migration/RLS fixtures
tests/e2e/                Browser smoke for built configuration/public route
docs/                     Setup, workflow, test and limitations notes
.github/workflows/        CI and downloadable frontend build artifact
PROJECT_PROGRESS.md       Resume checkpoint
```

Never expose private timetable drafts, teacher contact information, Supabase service-role keys or scheduler internal tokens in public links or client builds.

## Verified staging frontend (optional, test project only)

For Rahul's existing **ChronoPlan-Staging** project, a public-browser-only example is included at `apps/web/.env.staging.example`. The application migrations are already applied to that staging project; do not rerun them. From the extracted root in PowerShell:

```powershell
cd apps/web
Copy-Item .env.staging.example .env.local
npm ci
npm run dev
```

Use only authorized test accounts at this stage. This is not a production deployment, and the hosted scheduler's external Python URL is still unconfigured. To connect another new project, instead use the generic `.env.example` and apply migrations 001–006 and 010–015 once. The tested staging-only marker is not a production migration.
