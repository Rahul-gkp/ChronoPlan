# Web shell checkpoint

- React/Vite responsive app shell with light/dark theme, desktop navigation, mobile bottom navigation, organisation selector, Ctrl/Cmd+K page finder, loading and error states.
- Authentication: Supabase email/password signup, password signin, verification flow, reset link and recovery password handling, sign out; private workspace only after membership role verification.
- New organisation creation backed by cp_create_organization; empty data and persisted-record onboarding checklist; invitee can copy the existing auth account UUID for owner linking. Company roles branch before loading editor data; unsupported branch-manager/viewer scope is explicitly restricted.
- Integrated master directory, timetable studio, academic operations, calendar (operator read-only), import centre (operator timetable-only), reports, notification inbox, settings, owner member management, teacher-specific RPC portal and anonymous token-based student page.
- Dashboard reports actual data only; current version filtered by date/branch/course/batch/teacher, published preferred, draft clearly labelled, no inferred attendance or completed status, explicit actual-completion counts, weekly requirement coverage and teaching-hour projections.
- Organisation room-requirement setting and manager-only public-link controls. No service-role credentials stored in web.
- PWA manifest, two app icons, production service worker precaches static app shell, same-origin hashed assets only. Private remote data and auth/API responses deliberately not cached; public snapshot handling belongs to separate public page. Offline private editor unavailable to prevent invalid writes.
- Cloudflare SPA _redirects for deep routes. Visible missing-environment screen. Frontend uses VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY; real Supabase credential deployment remains unverified.

Tests: Dashboard.test.ts 3 passed (IST dates, current published version preference, schedule vs actual status). Preview routes/assets HTTP successful per QA. Browser visual/e2e not verified because Playwright browser absent; no live auth or external deployment attempted.

## Browser/staging verification follow-up
- Added mocked browser workflow cases for draft creation, explicit manual teacher/batch/subject assignment, optimistic revision checks, generation/apply transport and review/approve/publish; anonymous published route and linked-teacher routing; signup requiring confirmation and password reset request.
- Fixed verified Studio edit form accessible-name ambiguity with explicit aria-labels on subject, branch, session-type and status select controls.
- Chromium runtime became available through a separate QA-only packaged installation. Configuration and authenticated UI tests can now run in an actual browser. The authenticated workflow still uses intercepted synthetic Supabase responses; it is not a live Supabase integration test.
- Added an explicit opt-in network-restricted staging read-only browser smoke command under tests/e2e, with exact frontend/Supabase origins, fictional account/organisation scope, optional published link and private sentinel checks. The missing-config guard rejects execution; no live credentials or staging endpoint were supplied. See tests/e2e/README.md.

## GitHub Pages preparation (source-only)
- Configurable Vite base path, root-preserving auth redirects, base-aware public links/router, custom GitHub Pages 404 route restoration before auth initialisation, manifest-relative paths and installation-specific static/public cache scope.
- Added Pages publishing workflow (official configure-pages base output; public Supabase URL/key read from repository Actions variables, no committed values) and docs/GITHUB_PAGES.md. No source repository or live hosting was created in this prep.
- Verified dedicated root and nested TypeScript/Vite production builds, 29 web tests passed/1 optional PDF skipped. Actual Chromium simulated nested Pages custom 404, public timetable rendering, subpath asset/PWA worker, and recovery redirect passed against fictional transport. Real GitHub Pages deployment and backend configuration remain a separate step.
