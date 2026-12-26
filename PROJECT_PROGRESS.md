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

## V7 customization update candidate — 26 December 2026

Baseline: exact production source commit `6ebe7188fffb11e06f6229601e543b34214c4f12`. This candidate is **not live**. No GitHub push, real Auth account provisioning, live database mutation, solver reconfiguration or timetable publication was performed during this work.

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

Remaining: hosted synthetic teacher-credential creation and login acceptance (reserved email domain), real role-specific workflows, device testing and owner-approved release. No live data has been migrated. See [customization deployment checklist](docs/V7_CUSTOMIZATION_DEPLOYMENT.md), [operator guide](docs/V7_CUSTOMIZATION_USER_GUIDE.md), [teacher login](docs/V7_TEACHER_LOGIN.md), and [quick publish](docs/V7_EASY_PUBLISH.md).

Responsive regression after the final navigation cleanup: existing dashboard, studio, session editor, weekly matrix, master form, reports and scheduler connection layouts all fit 1440, 390 and 360 px without horizontal overflow. The branding screenshot fixture's initial port mismatch was fixed and the exact combined test rerun passed, including unique sidebar icons.
