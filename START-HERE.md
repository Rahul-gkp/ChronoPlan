# Start here — ChronoPlan V7.0 Ultra Main Edition: Customization Update

Uses the existing independent Python/OR-Tools scheduling service and durable authenticated Supabase Edge gateway. The solver implementation is retained; the shared staged controller orchestrates branch jobs.

This is the new customization update candidate, based on the V7 Main Edition already live. It has not been pushed or deployed. Do not overwrite the live website until verification and owner approval. See [customization deployment guide](docs/V7_CUSTOMIZATION_DEPLOYMENT.md) and [operator guide](docs/V7_CUSTOMIZATION_USER_GUIDE.md).

## Quick setup

1. Extract into a new folder. Read [V7 deployment guide](docs/V7_DEPLOYMENT.md) and [new feature and user guide](docs/V7_FEATURES.md).
2. Create a new dedicated Supabase test project. Apply all 25 included migrations in ascending order, once, using the SQL editor or a reviewed CLI workflow. For the currently live V7 schema, only the three new migrations 032, 033 and 034 are needed after verifying recorded prior migrations; test on a copy first.
3. Deploy the proper scheduler-proxy Edge Function for this edition and the new teacher-access Edge Function. Do not mix the Logic and Main gateways in one live project. Configure optional push and cron only if you choose.
4. Copy `apps/web/.env.example` to `apps/web/.env.local` and supply your own public project URL/anon or publishable key. Never place server secrets in Vite.
5. Install Node 22+ and run:
   ```
   npm --prefix apps/web ci
   npm --prefix apps/web run dev
   ```
6. Sign in, create an independent fictional organisation and verify multi-stage generation, exams, staff, backups and public sharing before migrating real records.

The portable build deliberately has no project keys. Rebuild with your own public variables for actual hosting. Included source, migrations, tests and verification logs support rehosting. No real teacher/student records, tokens or private credentials are included.

See [test results](docs/V7_TEST_RESULTS.md), [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md), [V7 features](docs/V7_FEATURES.md) and the module guides before deploying.
