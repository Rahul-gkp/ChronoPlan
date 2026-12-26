# V7.0 Ultra progress — Main Edition (Python + OR-Tools CP-SAT)

Historical development baseline: original V6 shared source and the separate V6 Logic Edition. The initial V7 build was confined to fresh downloadable directories, without production changes. The Main Edition has since been published through the owner-approved production release recorded below; the separate Logic Edition remains a downloadable source package and was not pushed.

Shared workstreams implemented: reviewed multi-stage scheduling, atomic next-week draft prep, operating rule builder, exam and invigilation planner, teacher availability / change request and branch desk, free resource finder and daily reports, saved-version comparison and academic recovery, optional recurring logical backup, export designer and locally generated timetable QR codes, bilingual navigation/selected portal and scheduling controls. Existing functionality and login-free students retained.

New migrations: 026_v7_rules.sql, 028_v7_staff.sql, 029_v7_backup.sql, 030_v7_staged_correlation.sql, 031_v7_backup_automation.sql. Exam/finder/export use existing SQL workflows. Both editions carry the exact same 22 migrations.

Engine: Uses the existing independent Python/OR-Tools scheduling service and durable authenticated Supabase Edge gateway. The solver implementation is retained; the shared staged controller orchestrates branch jobs.

Verification: [V7_TEST_RESULTS](docs/V7_TEST_RESULTS.md). Remaining work: authenticated live UI end-to-end acceptance with isolated fictional fixtures, real-device acceptance for optional notifications and QR sharing, performance/load review and independent recovery drill. Extend Hindi translations across remaining administrative screens and complete broader advanced exam seating, branch write permissions and disaster recovery only after the present workflows are reliable.

Previous development checkpoint (superseded): stage an edition before an owner-approved deployment. Current production next step: authenticated live UI acceptance using an isolated fictional test workspace, followed by optional push/QR device verification and backup/recovery drill. No real timetable should be published for testing.


## Production release checkpoint — 26 December 2026

**Main Edition (Python + OR-Tools CP-SAT) is live.** The V6 deployment is historical; its source remains in Git history as a rollback reference. The Logic Edition was not published.

- Production source: [PR #9](https://github.com/Rahul-gkp/ChronoPlan/pull/9), merged as `b18d6e8d814d30b08dda4bcfbb35ebb67e7e0829`. Exact PR source passed [verification 51939149317](https://github.com/Rahul-gkp/ChronoPlan/actions/runs/51939149317) (scheduler, PostgreSQL, web and browser tests); main push [verification 51939670379](https://github.com/Rahul-gkp/ChronoPlan/actions/runs/51939670379) was in progress at this checkpoint.
- Existing GitHub Pages URL: [ChronoPlan](https://rahul-gkp.github.io/ChronoPlan/). [Pages deployment 51939670378](https://github.com/Rahul-gkp/ChronoPlan/actions/runs/51939670378) completed successfully for the exact merge. Cache-busted root, manifest, JavaScript and CSS each returned HTTP 200. Manifest identifies ChronoPlan V7.0 Ultra; JavaScript `index-CT0LgqIc.js` contains the V7 brand and scheduler-proxy reference, not the Logic Edition brand, and retains the original Supabase project URL. Deep URLs under `schedule/`, `master-schedule/` and `board/` returned the expected GitHub Pages static 404-to-SPA fallback (no real timetable data retrieved).
- Applied Supabase migration IDs: `20261226111214` (026 rules), `20261226111230` (028 staff), `20261226111233` (029 backup), `20261226111237` (030 staged correlation), `20261226111310` (031 backup automation).
- Existing production data and ACL checks: 47/47 prior table fingerprints and ACL unchanged, four new tables empty/private. Hosted V7 SQL verification passed inside a rollback-only transaction. A private encrypted logical archive was verified before release; no data or recovery key material is included here.
- Existing scheduler-proxy Edge Function upgraded to v5 (SHA-256 `1a9632aa820324ca3ca137598b495e22d5b67996c54f0b21c1cea568b33c3a86`). Missing-auth request returned 401; cron endpoint returned 403 when unauthorized. Existing push v3 and Railway worker (`19fb46ea`) unchanged. Cron and push automation remain off.
- Production release does not imply authenticated remote end-to-end acceptance. No real timetable was published, no real student/teacher records were changed, and no real notifications were sent during verification.

**Next checkpoint:** inspect the main verification run result, then complete authenticated production UI acceptance with isolated fictional fixtures and authorized-role checks. Preserve existing data and never publish a real timetable as a test. If an issue occurs, use the preserved V6 frontend source as the rollback reference; review migration/Edge compatibility and restore procedures separately rather than reversing the database blindly.
