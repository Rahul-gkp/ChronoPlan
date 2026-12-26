> **V6 reference:** for V7 use V7_DEPLOYMENT.md, V7_FEATURES.md and V7_TEST_RESULTS.md. This material describes the prior release; do not reuse live credentials or treat historical verification as V7 evidence.

# Verification and acceptance status

Dates: 25–26 December 2026 IST. Isolated development workspace and dedicated hosted ChronoPlan staging, exclusively fictional data. This is not a live institution deployment or commercial release certification.

## Observed isolated test results

| Area | Exact observation |
|---|---|
| Existing solver unit tests | 22 passed in final enhanced solver; 28 passed combined with independent API integration. |
| Independent HTTP API integration | 6 passed against enhanced API, using FastAPI TestClient (4.45 seconds). Tests cover unauthenticated/wrong token failures, absent scope, generated combined-batch schedule with weekly off, cross-organisation job access and cancel refusal, validator conflicts, insufficient classroom capacity, absent server secret and invalid revision. |
| Database migrations + fixture | Database owner reported 65 passing fixture assertions/checks, applying all 11 migrations 001–006 and 010–014 in PGlite (PostgreSQL engine, emulated auth roles). No live Supabase. |
| Web unit/SSR tests | Independent run: 26 passed, 1 skipped (optional private PDF file fixture), 5 test files. Actual original PDFs were tested separately by the import owner: 14/14 import tests passed with the optional supplied-PDF fixture paths (13 pass plus 1 skip by default). |
| PDF input candidate extraction | Private sample layouts were processed as unchecked review candidates in development. Their exact row counts, source details and original files are excluded; no confirmed real lessons are shipped. |
| Local Uvicorn HTTP entry | Actual local process: /health 200; missing token generation 401; authenticated request 202 and optimal result with 3 fictional combined sessions, same revision 11. |
| Built Vite preview HTTP | Actual built static server: root and deep public route HTTP 200 with identical SPA markup; JS/CSS assets, manifest, service worker and redirect file each HTTP 200. |
| Actual browser rendering (resumed checkpoint) | Unblocked using pinned npm package @sparticuz/chromium 152.0.0 (Chromium 152.0.7977.0, Playwright 1.62.1). 3/3 real Chromium smoke tests passed: desktop setup screen, 390 px mobile setup with no body overflow, and deep public route refresh (no uncaught page errors). Prior official browser download failure did not establish an app failure. |
| Actual browser with mocked transport | Onboarding/login/create organisation and branch, timetable draft/edit/generate/apply/review/approve/publish/anonymous scoped-link flow, linked teacher restrictions and mocked signup/reset all passed in actual Chromium using intercepted fictional Supabase/API responses. This verifies browser UI/DTO wiring, **not** live auth, RLS, database or deployed scheduler. Final full rerun: **4/4 passed** (23.4 seconds), adding mocked signup email-confirmation and password-reset request. The complete local runner also built a separate production fixture and passed **3/3** smoke cases (4.8 seconds). No mail was sent, and no real account was created. |
| External credentials | The isolated tests above used no live credentials. The later hosted tests below used only two dedicated fictional staging accounts and a public client key; credentials/tokens are excluded from the package. |

API tests: `tests/integration/test_api.py` and `tests/integration/requirements.txt`. Browser tests: `tests/e2e/smoke.cjs` (actual built entry, desktop/mobile, missing configuration and deep-link refresh; no live authenticated workflow); `auth-mocked.cjs` runs actual browser interactions with a strictly mocked transport; not a live authentication test. CI configured under `.github/workflows`.

## GitHub Pages nested-path browser fixture

Actual Chromium against a local GitHub Pages-style static server passed the nested-path test (1/1). The synthetic configured build at `/ChronoPlan/` exercised real custom-404 redirect/bootstrap restoration for a direct public timetable URL, including its week query, rendered a mocked public schedule, fetched scoped assets, verified manifest start URL and active service worker scope, and preserved the repository base path in the password-reset redirect. No real Supabase traffic, account creation/email or GitHub deployment occurred in this check. The generic fixture is `tests/e2e/pages-hosting.cjs`; run after building a fictional-config nested artifact, with `CHRONOPLAN_PAGES_DIST` pointing to that folder. See the browser test README for commands.

## Actual hosted staging and Chromium verification

See [STAGING_LIVE_RESULTS.md](STAGING_LIVE_RESULTS.md) for the hosted migration ledger, privilege audit, fixture scope and actual API assertions. This section records the separate **live browser** acceptance checks:

- **Owner A — PASS:** actual Chromium, configured local Vite and real hosted Supabase email/password sign-in; selected the expected fictional organisation and verified owner role, opened Overview and Timetable Studio, selected the known published version, signed out. No timetable writes.
- **Linked teacher B — PASS:** actual Chromium signed in with the second fictional account (which also owns another tenant); selected the first organisation, verified the teacher role, linked current teacher name and published timetable for the week starting 28 December 2026. Confirmed the assigned fictional Physics lesson rendered and editor navigation was absent; signed out.
- **Anonymous public batch — PASS:** enabled exactly the authorized fictional Batch A temporary link, checked its sanitized public RPC, then signed-out Chromium at a 390px viewport opened that published week's public route. Expected Batch A name was displayed, and the private-note sentinel was absent; route allowlist prevented private-table or unrelated network requests. In the cleanup block, revoked the exact link, verified the manager link list showed disabled and verified the former token returned null in the anonymous RPC. The token was never printed.
- These three browser checks used **real Auth/PostgREST/RLS**. No timetable modification was performed through the browser. The only additional authorized fixture mutation was temporary enable/revoke of that one public link, with cleanup verified.
- Isolated packaged Chromium initially rejected the managed network proxy's certificate. Installed the already-authorized managed CA into a temporary test browser's NSS trust database, used the environment's authenticated-network proxy configuration and kept certificate validation enabled. No blanket certificate bypass, global trust-store modification or client secret was used.

The hosted API fixture passed 39 checks in database-only mode; actual local CP-SAT → hosted draft apply passed 36 guarded checks. They are distinct from the four previous **mocked** browser workflow tests. The hosted Edge gateway returned the expected 401/403/503 for anonymous/teacher/owner-without-scheduler configuration. A deployed Edge → Python scheduling service is **not yet verified**; the actual Python service is not configured in staging.

## Required remaining staging acceptance

These are **not** claimed complete merely because a source module exists. Record and resolve failures before commercial rollout.

1. Create two independent organisations from two test user accounts. Verify a third account in neither organisation cannot access either; repeat using attempted direct database/RPC/API requests.
2. Add two branches with asymmetric travel time, teachers with explicit eligibility, combined batches, rooms, time slots and weighted requirements. Import known fictional CSV and XLSX files, review unknown fields/aliases, and confirm no duplicates. Test the supported text-PDF layout adapters with reviewed authorized input copies, including merged examinations and uncertain cells.
3. Generate a weekly schedule honoring variable durations, teacher/batch/room overlap, teacher leave/weekly offs, limits, locked sessions, exam blocks and branch travel. Intentionally make it infeasible, check the actual solver status and unmet counts. Cancel a running job and test a bounded timeout. Repeat against representative load and record actual runtime.
4. Edit a draft, move a session, attempt concurrent edits to the same revision, reject stale generation, and verify independent drafts coexist. Resolve conflicts without overriding hard rules.
5. Submit, approve and publish as authorized manager; attempts by operators, teachers, viewers and other tenants must fail. Change master data while approval is pending and verify publication revalidates. Teacher substitution or reschedule must create a new auditable revision; the prior published snapshot must remain unchanged.
6. As linked teacher, verify only their published schedule is visible. As signed-out student, verify the public batch scope and no internal contacts, unpublished content or other-tenant data. Verify link disable/rotation, offline public cached metadata and explicit stale indication.
7. Export editable XLSX and printable PDF, inspect all page breaks and merged blocks. Verify date, class time and teacher status, branch and batch.
8. Create next week's draft reusing master data, re-check all availability and examinations, and keep published history immutable.
9. Run backup/restore in staging, audit access/permission changes, verify operational limits and service recovery; test actual Cloudflare Pages build and deployed Edge-to-scheduler communications.

## Explicit unverified boundaries

Actual rendered Chromium smoke, mocked-transport workflow, and live read-only owner/teacher/public browser checks passed. Hosted Auth, PostgREST/RLS and local CP-SAT result application were verified on fictional staging fixtures. There is still no hosted Python scheduling service, full browser write workflow spanning the deployed solver, hosted import/exports/backup-restore acceptance, cross-device production pilot, real external push/WhatsApp/email delivery or production load certification. Docker runtime is unverified; the job store is currently process-local. Refer to module progress for restricted/unimplemented V5 features; do not activate unimplemented controls.

## Reproduce isolated browser tests

From project root on Linux/macOS run `bash tests/e2e/run-local.sh` (uses normal Playwright browser installation). If a compatible installed executable is already available, set `CHROMIUM_PATH=/path/to/chromium`. On Linux x64, an optional package-provided browser is available via `CHRONOPLAN_PACKAGED_CHROMIUM=1 bash tests/e2e/run-local.sh`; it installs the pinned @sparticuz/chromium 152.0.0 into a temporary directory. It is not shipped in the project ZIP and requires permission to install npm packages. The script builds a separate config-free fixture (does not replace the app dist), starts loopback servers 4173 and 4174, and runs both suites. No real Supabase key/session or notification is used. CI runs the same browser tests with standard Playwright.

On Windows or where Bash is unavailable, use `npm --prefix tests/e2e ci`, run `npx playwright install chromium` from tests/e2e, build the app without Supabase values and serve it on 4173. Run `npm --prefix tests/e2e test`. Start Vite dev on port 4174 with explicit fixture environment variables `VITE_SUPABASE_URL=https://chronoplan-fixture.invalid` and `VITE_SUPABASE_ANON_KEY=fictional-public-test-key`; run `npm --prefix tests/e2e run test:mocked`. All fixture requests are intercepted, and non-fixture origins aborted.

Final combined pytest: 28 passed (3.13 seconds); web default Vitest: 26 passed / 1 optional private fixture skipped. Final synthetic benchmarks are in apps/scheduler/benchmarks/README.md. Cloud browser local preview was blocked at the earlier checkpoint, but packaged local Chromium now provides isolated browser rendering proof; the dedicated staging browser checks were subsequently completed as described above. A separate fixture build in the final browser runner passed TypeScript/Vite (1,650 modules in 21.78s).

Final production build after configuration guard: TypeScript/Vite exit 0, 1,650 modules in 30.03s. Main JS 558.27 kB (159.25 kB gzip); lazy Excel/PDF assets generate chunk-size warning, not build failure.

Resumed staging workflow: 12 guard/mock transport assertions and 10 integrated exact staging fixture assertions passed; 65 original DB checks rerun. The executable hosted test has a stage-only project marker and matched test-account guard. Real hosted tests were not run without explicit isolated configuration. See STAGING_SMOKE.md.

Final resumed-checkpoint build: TypeScript/Vite succeeded (1,650 modules in 21.63s), web tests 26 passed/1 optional fixture skipped; stage guard 12/12 passed. Dedicated live staging provisioning was blocked by the account's free-project limit. No project changes, migrations or live test data writes performed.

## Reproduce opt-in live read-only browser checks

Run only after the administrator has provisioned the dedicated fictional staging accounts and known published schedule. Configure local Vite with the staging project URL and **public only** anon/publishable key, never a service-role key, e.g. set those environment variables privately and run `npm --prefix apps/web run dev -- --host 127.0.0.1 --port 4175 --strictPort`. The browser fixture credentials are separate process variables; do not prefix them with VITE_, put them in app build files, or include local environment files in shared ZIPs.

In a separate terminal, set the following privately, using only the already prepared staging fixture:

- `CHRONOPLAN_STAGING_READONLY=YES`, `CHRONOPLAN_STAGING_URL=http://127.0.0.1:4175`, `CHRONOPLAN_STAGING_SUPABASE_URL` (the exact dedicated staging HTTPS origin).
- `CHRONOPLAN_STAGING_EMAIL` and `CHRONOPLAN_STAGING_PASSWORD` (one of the fictional accounts), `CHRONOPLAN_STAGING_ORG_ID` (its expected organisation UUID), and `CHRONOPLAN_STAGING_ROLE` (owner, academic_manager, operator or teacher).
- Owner/editor optional: `CHRONOPLAN_STAGING_VERSION_ID` to select the known staged version. Teacher: `CHRONOPLAN_STAGING_TEACHER_EXPECTED` (linked fictional name), optionally `CHRONOPLAN_STAGING_WEEK` (YYYY-MM-DD Monday) plus `CHRONOPLAN_STAGING_TEACHER_SESSION_EXPECTED` (known fictional subject/session in the published week).
- Optional only when a separately authorized fixture link is active: `CHRONOPLAN_STAGING_PUBLIC_URL` (same local app origin with public token and week), `CHRONOPLAN_STAGING_PUBLIC_EXPECTED`, and `CHRONOPLAN_STAGING_FORBIDDEN_SENTINEL`. The read-only script does not enable/revoke links. Explicitly revoke the authorized test link afterward and verify anonymous RPC returns null. Do not log the token.
- `CHROMIUM_PATH` if using a compatible installed headless Chromium. Use Playwright's default browser otherwise. Only where your authorized managed network requires it, set `CHRONOPLAN_BROWSER_USE_ENV_PROXY=YES` with the existing HTTPS_PROXY; trust only the administrator-provided CA in the test browser's approved trust store. Do not disable TLS verification, hardcode a CA filesystem path, or use a proxy to circumvent network restrictions.

Run `npm --prefix tests/e2e run test:staging-readonly` (after installing the browser dependencies). The fixture permits only the explicitly listed staging Auth session and read RPCs, confirmed hosting origins and loopback app asset reads, then signs out. The owner and teacher run separately using their own test credentials. This script does not sign up users, create organisations, edit/generate/publish schedules, request leave or deliver notifications.

After actual hosted provisioning: application migrations 001–006 and 010–015 (12 total) applied and verified; stage-only marker separate. Hosted 35/35 RLS, zero anon direct grants and zero unsafe authenticated table grants verified. Local 66 default/71 hosted-ACL fixture checks. Final production build TypeScript/Vite passed and 26 Vitest passed/1 optional PDF fixture skipped. Gateway 401/403/503 access tests passed. Real hosted Auth/PostgREST DB-only 39/39; real local CP-SAT→hosted draft 36 assertions, optimal, one of one combined lecture, zero PostgreSQL conflicts. All three actual stage browser paths passed (owner, teacher, public), including verified token revocation. The external hosted Python scheduler transport is still not verified, and large benchmark limitations remain.
