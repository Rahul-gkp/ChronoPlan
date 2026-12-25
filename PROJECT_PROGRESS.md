# ChronoPlan V5.0 Ultra — development checkpoint

ChronoPlan is an independent academic timetable application. No private customer or institution data is shipped or automatically inserted.

## Completed in this checkpoint
- React/Vite/TypeScript application with Supabase account signup/sign-in, organisation creation, owner/membership and linked teacher roles, management dashboard, responsive shell and PWA static shell.
- Normalised PostgreSQL master/session tables and transactional RPCs; tenant/role isolation, explicit resource eligibility, combined classes, variable slots, availability, weekly offs, workload and travel.
- Python/FastAPI + OR-Tools CP-SAT, independent hard-constraint validation, cancellation/revision safeguards, partial/infeasible result reporting, and authenticated server-to-server Edge proxy.
- Timetable draft/editor/views, review/approve/publish, immutable published snapshots, clone week, scoped public token links and teacher portal, leave/status reporting, calendar blocks, substitution suggestions, reports, editable XLSX and print-to-PDF.
- CSV/XLSX/PDF reviewed import centre, atomic timetable/requirement import, in-app notifications, CI and setup/deployment guides. External messaging is not enabled.

## Verification
- Scheduler/unit/API: 28 passing tests. Isolated PostgreSQL/PGlite: 66 standard fixture checks, 71 hosted-default privilege simulation checks. Web unit/SSR: 26 passes with one optional private fixture skipped. Browser: 3 smoke and 4 mocked-transport tests passed. Tests are synthetic and do not include private input records.
- In a dedicated fictional-data hosted staging instance, actual Auth/PostgREST/RLS isolated assertions (39), local CP-SAT → hosted draft guarded assertions (36), and actual Chromium read-only owner, teacher and public guest routes passed. Public test link was revoked afterward. Exact staging endpoints, IDs, accounts, tokens and fixture-specific files are not part of this public repository.
- All 12 migrations (001–006 and 010–015) were verified in the isolated staging checkpoint. Apply them only to your own new dedicated database. Numbering gaps are intentional.
- Hosted scheduler gateway authentication and authorization were tested (401 anonymous, 403 teacher, 503 owner when scheduler configuration absent). The remote Python service itself remains unconfigured/unverified; local CP-SAT results were applied to hosted drafts. See docs/TEST_RESULTS.md and docs/STAGING_LIVE_RESULTS.md for limits.

## Remaining work
This is a substantial development checkpoint, not a certified commercial release. Configure your own isolated Supabase project, a hosted Python scheduler, and a freshly built frontend. Complete end-to-end Edge→solver→database verification, concurrency/load, import/export, backup/restore, durable generation jobs, finer roles, recurrence/advanced rules, substitution/exam workflows, scheduled/partial publication and private offline synchronization. See docs/FEATURE_STATUS.md. Do not overwrite published snapshots or point this application at another project's database.

## GitHub Pages deployment checkpoint — 2026-12-26 (IST)
- Public development repository: https://github.com/Rahul-gkp/ChronoPlan
- Live frontend: https://rahul-gkp.github.io/ChronoPlan/ (Chromium confirmed the configured sign-in screen).
- Source commit: 7f588be539b87a14cec6a71cfe83fc41e8baf6fc. Verification Actions run 51832122399 and Pages deploy run 51832122517 completed successfully.
- GitHub Pages builds automatically when frontend/shared code or the Pages workflow changes on main. Build-time public Supabase values are repository Actions variables; privileged credentials are not in source. The dedicated staging Auth site URL and exact redirect allowlist were configured for the hosted path and local development.
- Nested-path Chromium fixture passed (routing, scoped assets/service worker, password-reset redirect); deployed sign-in page loading was verified. Account creation/email delivery and logged-in workflows on the public URL have not been retested; prior authenticated staging browser workflows passed.
- Next development step: deploy the containerized Python scheduler to a compatible HTTPS host, configure the staging Edge Function's server-to-server credentials, and execute an isolated live generate → validate → save → approve/publish smoke test. GitHub Pages only serves the frontend; do not use this preview as a commercial production deployment.
