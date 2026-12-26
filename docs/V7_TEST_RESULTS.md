# ChronoPlan V7 verification report

Both archives are independent local release candidates, not a hosted V7 deployment. All tests use fictional records and isolated transport. Nothing was pushed to GitHub; no live Supabase, Railway or other hosting service was modified.

## Shared local server and workflow tests

| Suite | Result |
|---|---:|
| All shipped SQL migrations, hosted-style ACL/range overlap/workflow fixture | 81 assertions passed |
| Existing durable scheduler job / lease / stale-revision / cancellation | 19 passed |
| Existing review-only weekly/leave automation | 6 passed |
| V7 actual operating-rule rollback preview, impact approval, stale guards, persisted constraints, tenant access and audit | 10 passed |
| V7 exam preview/edit, six simultaneous reservations, capacity and conflicts, lock, revision, role and cancellation | 9 passed |
| V7 branch access, teacher requests and actual availability applied to hard server validator, safe published projection, notifications, revocation | 10 passed |
| V7 version comparison, owner private archive, recovery/preview rollback, recurring snapshots ACL/retention/failure rollback | 13 passed |
| V7 staged request correlation and idempotent next-week creation | 3 passed |

The local database uses PostgreSQL/PGlite with emulated Auth and hosted default grant simulation. It is not evidence of actual hosted Auth/Edge tests. Tests exercise server RPCs rather than merely rendering forms. New exam, finder and export features deliberately reuse the existing authoritative schema/permissions rather than introducing duplicate timetable data.

## Shared two-engine acceptance fixture

The common fictional input `tests/fixtures/v7-two-branch.json` is tested with both the actual Python solver and the native TypeScript engine. One teacher has a combined two-batch lecture plus a different-branch class and a mandatory 30-minute journey; a separately invigilated locked exam reserves the second combined batch. Both engines in a staged branch fill place the combined lecture at 09:00–10:00 and the cross-branch lecture at 11:30–12:30 while retaining the original locked exam. Removing the later slot produces a valid partial solution with the missing target explicitly reported. Independent validation detects no hard conflicts in the retained sessions. This is a local test, not a benchmark of real Momentum data or Supabase free-tier CPU.

## Additional validation included

- Frontend new tests: rules (6), exam domain (9), finder/report (10 pure + 3 SSR), actual XLSX write/read plus local QR generation (8), backup version comparison/file parsing (8), staged branch plan/merge/coverage/locale (6). QR test fixtures use fake public URLs; an independently decoded pair of batch/master QR images matched the exact nested paths. No third-party QR generator.
- No student login flow or student authentication tables were added. Existing safe anonymous publication APIs are preserved; actual staff-only and anonymous access are covered by the PGlite assertions.
- Actual manager approval for availability modifies persisted scheduling master data, but session change requests remain review-only.
- Both portable builds have blank project variables. A chunk-size warning from the existing XLSX/main bundle is nonblocking.

## Host / production acceptance to complete

1. Deploy one edition to a separate HTTPS frontend and dedicated staging Supabase project using V7_DEPLOYMENT.md. Confirm the correct edition's health; apply new migrations only after backups.
2. Verify real Auth, tenant/branch permissions, login-free signed-out batch QR, published revision and revocation, teacher requests, staff portal and exam planner.
3. Run representative two-branch and combined schedules against real hosted limits. Logic engine is bounded by Supabase Edge CPU; resume a valid partial stage/fill or choose fewer branches. Main uses CP-SAT with its configured time limit. Neither edition automatically relaxes constraints or publishes.
4. Exercise actual desktop and mobile devices; check PDF output physically and XLSX in Excel; configure optional cron and test one consenting push notification. Inspect real outage behavior.
5. Enable recurring backup only after administrator configures the trusted SQL cron tick; download and test recovery into a new draft. Separately test complete independent project backup/restore, including auth/storage.
6. Remaining limitations are documented in V7_FEATURES.md: not every interface string has Hindi translation, branch role is scoped read/request, full master/Auth/disaster recovery remains administrator-level, and examination planner does not promise automatic comprehensive optimisation.

No actual external services were activated, no data imported from Momentum, no publication made. Preserve the original V6 and repository until a separately authorized release.

## Main Edition exact solver and gateway

- Python CP-SAT unit suite: **34 passed** (including shared two-branch fixture).
- FastAPI integration suite: **6 passed** with explicit disposable memory-mode setting; no external callbacks. Starlette dependency deprecation warning nonblocking.
- External Edge gateway: **23 assertions passed** under mocked Auth, lease, trusted worker/fallback and automation transport.
- CP-SAT solver and original durable worker remain unchanged except the additional fictional regression fixture. V7 correlation identifier is stripped from the external worker's payload.
- 26 Vitest files, **144 passed**, one optional PDF fixture skipped. Strict TypeScript check and Vite production build succeeded.
- Actual Chromium unconfigured production build checks: 3/3 (desktop, mobile, nested public route refresh). No real Auth or API connection.
- Shared V7 examination planner real Chromium 390px browser smoke passed on the identical shared module in Logic Edition. Main edition uses the same component and server RPCs.
- Local PGlite + Python CP-SAT exact fixture: 10/10, including actual solver result, rejected stale generation, exact four combined reservations, no server conflicts, safe publication, linked teacher and signed-out public batch, and revocation.

### Re-run locally

Install Node and lockfile dependencies, then `npm --prefix apps/web test`, `npm --prefix apps/web run build`, `npm --prefix tests/db ci`. Run each `node tests/db/v7-*.test.mjs` individually or the supplied CI workflow. For the Logic Edition use `node --experimental-strip-types --test tests/logic/*.test.ts`; for Main run the Python scheduler and integration pytest suites with the supplied requirements and explicit test memory mode (as configured by CI). Browser checks require installed Playwright Chromium; use `node tests/e2e/v7-exams-mocked.cjs` with optional `CHROMIUM_PATH`. These commands use fictional fixtures, not your actual classroom records. See builds/verification for the captured results.
