# V7.0 Ultra progress — Main Edition (Python + OR-Tools CP-SAT)

Baseline: original V6 shared source and the separate V6 Logic Edition. All work for V7 is confined to fresh downloadable directories. No commits, GitHub pushes, live migrations, data edits, hosting changes, new sign-ins or messages to real teachers/students.

Shared workstreams implemented: reviewed multi-stage scheduling, atomic next-week draft prep, operating rule builder, exam and invigilation planner, teacher availability / change request and branch desk, free resource finder and daily reports, saved-version comparison and academic recovery, optional recurring logical backup, export designer and locally generated timetable QR codes, bilingual navigation/selected portal and scheduling controls. Existing functionality and login-free students retained.

New migrations: 026_v7_rules.sql, 028_v7_staff.sql, 029_v7_backup.sql, 030_v7_staged_correlation.sql, 031_v7_backup_automation.sql. Exam/finder/export use existing SQL workflows. Both editions carry the exact same 22 migrations.

Engine: Uses the existing independent Python/OR-Tools scheduling service and durable authenticated Supabase Edge gateway. The solver implementation is retained; the shared staged controller orchestrates branch jobs.

Verification: [V7_TEST_RESULTS](docs/V7_TEST_RESULTS.md). Remaining work: exact hosted deployment with isolated fictional fixtures, real-device acceptance for optional notifications and QR sharing, performance/load review and independent recovery drill. Extend Hindi translations across remaining administrative screens and complete broader advanced exam seating, branch write permissions and disaster recovery only after the present workflows are reliable.

Next step: stage one edition in a **new** Supabase project with a separate frontend URL; confirm no conflicts and authorized roles; preserve V6; deploy only after owner approval.
