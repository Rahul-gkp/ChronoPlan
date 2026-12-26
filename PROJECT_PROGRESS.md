# V8.0 Ultra — Smart Auto Scheduler, Main Edition (Python/OR-Tools CP-SAT)

**Release status:** new `release/v8-ultra` source branch only. The existing live V7 main branches, shared Supabase database, deployed gateway versions and existing Railway service are intentionally untouched. No data has been seeded, no migration or Cron has been run against production, and no live deployment is triggered from this release branch. See [V8 operator/deployment guide](docs/V8_SMART_SCHEDULER.md).

## Completed source changes

- Dashboard and sidebar Generate Next Week workflow: organisation-timezone next Monday–Sunday, verified teacher and batch eligibility, requirement-based staged generation, room and teacher workload review, previous published pattern preference, actionable missing targets and conflict checks. Existing draft data, locked sessions, examinations and published history protected. Explicit manager review and publication only.
- Branch/building classroom management: configurable editable range defaults 1–12, independent Khajanchi or any other branch/building, explicit preview/confirm, duplicate checks, archived unverified capacity, restore with real seats and room-policy readiness. Existing room identities remain intact.
- Optional weekly generation: single engine per organisation, weekday/minute/timezone, shared dedup ledger, isolated Main/Logic leases, stale-input rejection, cancellation and manager notification. Disabled until separately configured. Validated drafts only; never automatic publication.
- Session eligibility: informative missing subject/teacher/branch/batch mappings, manager-only exact batch-subject link confirmation, no silent or guessed eligibility, in-editor authoritative error and refresh handling.
- Shared migrations are identical in both release branches. Main source now includes previously shipped Logic migration 035 for compatible fresh deployments, without replacing the Main Python gateway. Logic keeps its native gateway and no Python service dependency.

## Database files

- `035_logic_shared_jobs.sql` — SHA-256 `1778f3525122258030ada23aa8bb0c23adea2fb876c0a5ef9d04a808186a2bb1`
- `036_v8_building_rooms.sql` — SHA-256 `c365eb6a5c142148f521943e7e135ca7febea9cf520428a22ca608bb33783524`
- `037_v8_weekly_automation.sql` — SHA-256 `6270e570587f5a36f1c68f364ff0084d5727d3aa122a30a305ac9a422a151e47`
- `038_v8_weekly_context.sql` — SHA-256 `ddc9e979227d801ee5fb6862b0bff736c7d217ee427ba69dbfc81329f0e053d8`
- `039_v8_session_eligibility.sql` — SHA-256 `e8efebcbfb357af85dca9aa51fbf3256d21b9e398eef81bebb5d09f63ef66929`

On the existing shared V7 database, 035 has already been applied. Only newly required 036–039 should be reviewed/applied once during a later approved deployment. Never rerun old migration files or overwrite the Main gateway.

## Verified local module checks

- Main CP-SAT existing solver: 34 unit + 6 integration tests. Actual SQL-generated V8 Main job payload accepted by CP-SAT, valid result applied once as an unchanged draft with manager notification; 11 automation fixture groups passed. Logic actual native solver generation and apply tested separately in 11 groups.
- Room SQL 5 groups; Chromium 1440 and 390 px exact preview/confirmation, grouping/capacity/archive/restore. One-click wizard 6 SQL groups + 7 actual app browser scenarios (owner/operator, duplicate protection, rooms and teacher review, locked exams, stale edit and explicit publication).
- Session eligibility DB, 4 unit checks, owner 390px/operator 360px actual browser; prior auth 4 workflows, manual edit, touch resize, undo/redo and V6 review regression passed.
- All fixtures use invented records and reserved .invalid mock origins only.

## Combined frozen release verification

- The production TypeScript/Vite build and full frontend unit suite passed on both editions: Main 180 passed / 1 optional PDF skip; Logic 197 passed / 1 optional PDF skip.
- The combined shared-schema regression suite includes normal and simulated hosted-ACL migration checks, native staging fixtures, and V8 classroom, automation, weekly context and session eligibility security tests. All tests are isolated; no hosted database changes.
- Main gateway 24 assertions; native standalone/shared gateway checks, native solver 16 tests and staging guard regression retained. Actual Main CP-SAT and native Logic weekly job generation validated locally.
- New feature and prior role/approval/interaction browser flows passed; GitHub Actions reruns the full suite on the release branch. Hosted cron, real account acceptance and deployment are not represented as tested.

## Remaining deployment acceptance

- Verify the exact GitHub release-branch workflow. Never deploy from non-main branch; Pages job checks now explicitly enforce main-only even for workflow_dispatch.
- Stage 036–039 in an isolated Supabase project/schema, compare existing policies and version snapshots, deploy updated separately named Main and Logic gateways, then run actual authenticated generation and publication on fictional data.
- Only after owner approval may the reviewed source be merged and frontend deployment triggered. Enable optional Cron only after confirming installed engines and project quotas. Actual Momentum teacher, branch and room records/capacities require administrator verification; no room count or teacher assignment was invented.

Historical V7 record follows.

# V7.0 Ultra progress — Main Edition (Python + OR-Tools CP-SAT)

Historical development baseline: original V6 shared source and the separate V6 Logic Edition. The initial V7 build was confined to fresh downloadable directories, without production changes. The Main Edition has since been published through the owner-approved production release recorded below; the separate Logic Edition remains a downloadable source package and was not pushed.

Shared workstreams implemented: reviewed multi-stage scheduling, atomic next-week draft prep, operating rule builder, exam and invigilation planner, teacher availability / change request and branch desk, free resource finder and daily reports, saved-version comparison and academic recovery, optional recurring logical backup, export designer and locally generated timetable QR codes, bilingual navigation/selected portal and scheduling controls. Existing functionality and login-free students retained.

New migrations: 026_v7_rules.sql, 028_v7_staff.sql, 029_v7_backup.sql, 030_v7_staged_correlation.sql, 031_v7_backup_automation.sql. Exam/finder/export use existing SQL workflows. Both editions carry the exact same 22 migrations.

Engine: Uses the existing independent Python/OR-Tools scheduling service and durable authenticated Supabase Edge gateway. The solver implementation is retained; the shared staged controller orchestrates branch jobs.

Verification: [V7_TEST_RESULTS](docs/V7_TEST_RESULTS.md). Remaining work: authenticated live UI end-to-end acceptance with isolated fictional fixtures, real-device acceptance for optional notifications and QR sharing, performance/load review and independent recovery drill. Extend Hindi translations across remaining administrative screens and complete broader advanced exam seating, branch write permissions and disaster recovery only after the present workflows are reliable.

Previous development checkpoint (superseded): stage an edition before an owner-approved deployment. Current production next step: authenticated live UI acceptance using an isolated fictional test workspace, followed by optional push/QR device verification and backup/recovery drill. No real timetable should be published for testing.


## Production release checkpoint — 26 December 2026

**Main Edition (Python + OR-Tools CP-SAT) is live.** The V6 deployment is historical; its source remains in Git history as a rollback reference. The Logic Edition was not published.

- Production source: [PR #9](https://github.com/Rahul-gkp/ChronoPlan/pull/9), merged as `b18d6e8d814d30b08dda4bcfbb35ebb67e7e0829`. Exact PR source passed [verification 51939149317](https://github.com/Rahul-gkp/ChronoPlan/actions/runs/51939149317) (scheduler, PostgreSQL, web and browser tests); main push [verification 51939670379](https://github.com/Rahul-gkp/ChronoPlan/actions/runs/51939670379) also completed successfully for the exact production merge.
- Existing GitHub Pages URL: [ChronoPlan](https://rahul-gkp.github.io/ChronoPlan/). [Pages deployment 51939670378](https://github.com/Rahul-gkp/ChronoPlan/actions/runs/51939670378) completed successfully for the exact merge. Cache-busted root, manifest, JavaScript and CSS each returned HTTP 200. Manifest identifies ChronoPlan V7.0 Ultra; JavaScript `index-CT0LgqIc.js` contains the V7 brand and scheduler-proxy reference, not the Logic Edition brand, and retains the original Supabase project URL. Deep URLs under `schedule/`, `master-schedule/` and `board/` returned the expected GitHub Pages static 404-to-SPA fallback (no real timetable data retrieved).
- Applied Supabase migration IDs: `20261226111214` (026 rules), `20261226111230` (028 staff), `20261226111233` (029 backup), `20261226111237` (030 staged correlation), `20261226111310` (031 backup automation).
- Existing production data and ACL checks: 47/47 prior table fingerprints and ACL unchanged, four new tables empty/private. Hosted V7 SQL verification passed inside a rollback-only transaction. A private encrypted logical archive was verified before release; no data or recovery key material is included here.
- Existing scheduler-proxy Edge Function upgraded to v5 (SHA-256 `1a9632aa820324ca3ca137598b495e22d5b67996c54f0b21c1cea568b33c3a86`). Missing-auth request returned 401; cron endpoint returned 403 when unauthorized. Existing push v3 and Railway worker (`19fb46ea`) unchanged. Cron and push automation remain off.
- Production release does not imply authenticated remote end-to-end acceptance. No real timetable was published, no real student/teacher records were changed, and no real notifications were sent during verification.

**Next checkpoint:** complete authenticated production UI acceptance with isolated fictional fixtures and authorized-role checks. Preserve existing data and never publish a real timetable as a test. If an issue occurs, use the preserved V6 frontend source as the rollback reference; review migration/Edge compatibility and restore procedures separately rather than reversing the database blindly.

## V7 customization update candidate — 26 December 2026 (historical development checkpoint)

Baseline: exact production source commit `6ebe7188fffb11e06f6229601e543b34214c4f12`. This candidate was initially built offline, with no GitHub push, real Auth account provisioning, live database mutation, solver reconfiguration or timetable publication during development. The Main Edition customization release has since been deployed and verified as recorded below.

Completed modules:
- Tenant customization: editable app name, validated locally re-encoded raster logo, contrast-checked accent presets, scoped workspace and authorized public/student/teacher header branding. Existing branding settings and public share checks preserved.
- Overview: local-zone digital clock with ticking seconds and morning/day/evening/night original campus illustrations; existing dates, filters, scheduled/actual status and reports preserved. Theme uses approximate local hour phases, not astronomical sunrise/set times. All navigation routes have distinct icons; redundant decorative logo/action icons removed. Mobile toast no longer blocks form controls.
- Master data: add/edit/search and Archive/Restore for teachers, batches and subjects. Scheduling prevents new inactive assignments; old snapshots and links remain stored. An archived batch public link is unavailable until restored. Account access revocation remains separate.
- Staff: owner issues unique teacher login ID and strong generated password without email/OTP; existing Supabase Auth works behind the scenes, existing email logins stay. Service-only scoped provision, role guard, replacement and revoke. Historical identity-linked requests/notifications remain on the old identity (resolve pending requests first, resubmit after replacement where necessary, opt into push again). New synthetic Auth provider path must be verified on hosted staging; no real credentials generated here.
- Publication: two-step guided Review & Publish. Read-only full-week scope and validation preview, then explicit atomic confirmation; exact revision/current-publication checks, critical conflict blocking, whole-organisation branch coverage and immutable prior snapshots. Operators can submit for approval but not publish.

Added migrations `032_v7_branding.sql`, `033_v7_teacher_login.sql` and `034_v7_easy_publish.sql` (25 ordered migrations total). Added Edge Function `teacher-access`. Scheduler-proxy, OR-Tools engine, hosting plans and billing unchanged. New source integrates safely on the existing V7 Main repository; Logic Edition not modified.

Verification (fictional local data only):
- 166 frontend unit tests passed, 1 pre-existing optional PDF test skipped; production TypeScript/Vite build passed (usual bundle-size warning).
- Full local database migration/guard suite (84 checks under hosted-style defaults), prior draft/scheduler/push/sharing/automation/rules/exams/staff/backup/staged suites passed; new 3 managed-login groups, 3 master archive groups, 7 branding groups, 10 quick approval groups passed with the combined migrations. The original isolated fixture lacked a real Auth metadata column; fixture corrected to mirror Auth and rerun successfully.
- Actual Chromium with mocked transport: branded desktop 1440/mobile 390 clock, logo, tenant save, distinct sidebar icons and no overflow; master add/edit/archive/restore on desktop/mobile, no DELETE; teacher account issue, mobile ID sign-in and revocation; mobile two-step approval and operator handoff. All four new workflow tests passed after integration.
- Independent static review found no new cross-tenant or publication immutability bypass. Teacher replacement continuity caveat documented and confirmation warns about pending requests.

At the development checkpoint, hosted synthetic teacher-credential creation and login acceptance (reserved email domain), real role-specific workflows, device testing and owner-approved release remained pending. No live data had been migrated at that point. See [customization deployment checklist](docs/V7_CUSTOMIZATION_DEPLOYMENT.md), [operator guide](docs/V7_CUSTOMIZATION_USER_GUIDE.md), [teacher login](docs/V7_TEACHER_LOGIN.md), and [quick publish](docs/V7_EASY_PUBLISH.md).

Responsive regression after the final navigation cleanup: existing dashboard, studio, session editor, weekly matrix, master form, reports and scheduler connection layouts all fit 1440, 390 and 360 px without horizontal overflow. The branding screenshot fixture's initial port mismatch was fixed and the exact combined test rerun passed, including unique sidebar icons.


## V7 Main customization — production release checkpoint (26 December 2026)

**Live:** [ChronoPlan V7.0 Ultra Main Edition](https://rahul-gkp.github.io/ChronoPlan/) now includes the customization, master directory, teacher login and guided Review & Publish changes. Only the Main Edition was published; Logic Edition was not changed or pushed.

- Source: [PR #10](https://github.com/Rahul-gkp/ChronoPlan/pull/10), exact reviewed head `4700757f9e1d96381da2c841fe86e29a36be8061`, merged as `1b805839bb06445528cd9557376c302bffe7fc2c`. The reviewed source-only tree excluded generated screenshots/builds/logs and contained no private credentials.
- GitHub checks successful: [PR CI 51947235466](https://github.com/Rahul-gkp/ChronoPlan/actions/runs/51947235466), [main CI 51948224600](https://github.com/Rahul-gkp/ChronoPlan/actions/runs/51948224600), [Pages deployment 51948224535](https://github.com/Rahul-gkp/ChronoPlan/actions/runs/51948224535). Combined frontend, browser, database and scheduler checks passed, including 166 frontend unit tests (one pre-existing optional PDF test skipped), unique navigation icons and responsive widths.
- Live static verification: root and V7.0 Ultra manifest HTTP 200; JavaScript `index-Cm6ZRfpL.js` and CSS `index-Dmj8jqNE.css` HTTP 200. Root bundle retains the existing Supabase project and contains the teacher ID sign-in, branding and “Review & publish” labels; the separate Logic Edition is absent. Lazy chunk `AdminMembers-BpzfDdNU.js` HTTP 200 contains the teacher-access gateway and Create teacher login controls. Teacher and public timetable lazy chunks also HTTP 200 and contain branding support. Nested public URLs retain the GitHub Pages fallback; no real class or staff data was fetched by this static check.
- Supabase migrations applied: `20261226122332` (032 branding), `20261226122650` (033 managed teacher login), `20261226122711` (034 guided publication). All 51 prior table data fingerprints and ACLs unchanged before/after migrations. Eight hosted rollback-only branding and guided publication verification checks passed. An encrypted pre-release archive was privately saved; no credentials, archive contents or recovery material are included in this repository.
- Edge Function `teacher-access` v1 active (exact source SHA-256 `f3130e54914c0b1a1b5563cab26808e945e1fdf322eda093b9e7549feca6af7c`). Unauthenticated access returned 401. Actual disposable Auth owner and managed teacher IDs were used against the hosted project to verify sign-in, personal portal scoping, duplicate and role-escalation denial, credential replacement, immediate old-token/old-password rejection and access revocation. Fictional organisation/teacher/settings/audit/login table fixture cleanup verified; disposable Auth account cleanup was in progress at this checkpoint. No real Momentum account or timetable was altered for testing.
- Scheduler-proxy, Python/OR-Tools engine, existing Railway worker, hosting plans and billing remain unchanged. The existing cloud scheduler was not used to generate any real timetable for this release.

**Next checkpoint:** complete disposable Auth cleanup verification (if not already finished), then run owner-guided Momentum acceptance of the live dashboard, branding, real staff onboarding and actual scheduling/publication only with authorized records. Verify on a real mobile device where practical. Keep separate approval and notification workflows; do not publish a real timetable merely as a test. The preceding V7 Main frontend source remains available as a rollback reference; database/Edge recovery requires separate compatibility review.
