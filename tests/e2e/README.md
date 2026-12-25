# Browser verification

These browser tests use the actual React app. None is evidence of live Supabase verification unless the optional staging smoke is run against a prepared staging deployment.

## A. Isolated configuration smoke

Install the frontend and browser test dependencies:
```bash
npm --prefix apps/web ci
npm --prefix tests/e2e ci
cd tests/e2e && npx playwright install chromium
```
Build the frontend with empty Supabase environment variables, run it on `http://127.0.0.1:4173`, and run `npm --prefix tests/e2e test` from the repository root. The script blocks outbound requests. On a system with a compatible installed Chromium, its executable can be supplied using `CHROMIUM_PATH`.

## B. Synthetic authenticated workflow

Start a separate Vite development instance using **fictional** build variables, not real Supabase credentials:
```bash
VITE_SUPABASE_URL=https://chronoplan-fixture.invalid VITE_SUPABASE_ANON_KEY=synthetic-public-key npm --prefix apps/web run dev -- --host 127.0.0.1 --port 4174 --strictPort
```
On Windows PowerShell, use:
```powershell
$env:VITE_SUPABASE_URL="https://chronoplan-fixture.invalid"
$env:VITE_SUPABASE_ANON_KEY="synthetic-public-key"
npm --prefix apps/web run dev -- --host 127.0.0.1 --port 4174 --strictPort
```
In another terminal, run:
```bash
npm --prefix tests/e2e run test:mocked
```
The browser intercepts the fictional auth, storage and RPC transport and blocks every other external origin. It exercises onboarding, master-data form submission, tenant-filtered reads, draft editing, generate/apply payloads, optimistic revision transitions, review/approve/publish, public batch access, and teacher-scoped routing. It does **not** exercise a real network Supabase backend or live OR-Tools instance; database and scheduler behavior are independently tested elsewhere.

## C. Prepared staging deployment (optional, read-only browser smoke)

Create and configure the dedicated disposable staging project using [DEPLOYMENT.md](../../docs/DEPLOYMENT.md) before running this. Use prepared test accounts and fictional records only. Credentials should be supplied through a secure local environment or secret injection, never a committed file, screenshot, or chat message.

Required environment variables:
- `CHRONOPLAN_STAGING_READONLY=YES` (explicit opt-in; no production)
- `CHRONOPLAN_STAGING_URL`: exact HTTPS frontend origin (or loopback)
- `CHRONOPLAN_STAGING_SUPABASE_URL`: exact intended Supabase origin; other origins blocked
- `CHRONOPLAN_STAGING_EMAIL` and `CHRONOPLAN_STAGING_PASSWORD`: dedicated disposable test account
- `CHRONOPLAN_STAGING_ORG_ID`: fictional organisation UUID to verify
- `CHRONOPLAN_STAGING_ROLE`: owner, academic_manager, operator or teacher

Optional:
- `CHRONOPLAN_STAGING_VERSION_ID`: known draft/published version UUID to open in Studio (read only)
- `CHRONOPLAN_STAGING_TEACHER_EXPECTED`: expected fictional linked teacher name (required for teacher-role run)
- `CHRONOPLAN_STAGING_PUBLIC_URL`: exact generated public URL of the prepared published test batch, with week if applicable
- `CHRONOPLAN_STAGING_PUBLIC_EXPECTED`: expected fictional organisation/subject/name on that public page (required when public URL supplied)
- `CHRONOPLAN_STAGING_FORBIDDEN_SENTINEL`: a fictional private-contact string that must not appear in public display

```bash
npm --prefix tests/e2e run test:staging-readonly
```

The script signs in and signs out (which changes only the prepared test account authentication session), verifies organisation selection and role-specific navigation, opens a schedule view and optionally opens the public route in a separate anonymous browser context. It intercepts and rejects unexpected mutations, unexpected RPCs and external origins. No signup, organisation creation, generation, save, approval or publication is performed. Error output reports only the failed phase and never prints credentials or public tokens.

To certify the full live workflow, repeat the acceptance checklist in [TEST_RESULTS.md](../../docs/TEST_RESULTS.md) against the disposable staging environment. Staging smoke is not a substitute for the live two-tenant, concurrent-edit, teacher isolation and publish/revision tests.


## D. GitHub Pages nested project-path fixture (isolated)

Install browser dependencies as above. Build a **fictional** configured Pages artifact, never a live environment file:

```bash
VITE_BASE_PATH=/ChronoPlan/ VITE_GITHUB_PAGES=1 \
 VITE_SUPABASE_URL=https://chronoplan-fixture.invalid \
 VITE_SUPABASE_ANON_KEY=fictional-public-test-key \
 npm --prefix apps/web run build -- --outDir /tmp/chronoplan-pages-fixture --emptyOutDir
CHRONOPLAN_PAGES_DIST=/tmp/chronoplan-pages-fixture npm --prefix tests/e2e run test:pages
```

The fixture starts its own ephemeral loopback static server with GitHub Pages-style 404 handling. Actual Chromium checks a direct nested public route's URL/query restoration, synthetic rendered timetable, nested assets, manifest and service worker scope, and password-reset redirect path. External requests are either intercepted fictional API responses or blocked; no real provider, email or GitHub account is used. On Windows, set the same environment variables in PowerShell, choose a dedicated temporary output folder and run the equivalent npm commands. Set `CHROMIUM_PATH` if using an installed executable instead of Playwright's own browser.

## Responsive redesign fixture

With the same fictional Vite/Supabase mock server used by `test:mocked`, run `npm run test:responsive` from this directory. The actual Chromium check exercises desktop and narrow mobile Dashboard/Studio navigation, mobile Manage and Filters, day selection, session editor, retained weekly matrix, master form and reports, verifying no viewport body overflow or unexpected real network calls. Optionally set `CHRONOPLAN_RESPONSIVE_SCREENSHOTS` to an existing local directory for sample screenshot output (fictional data only; do not commit screenshots).
