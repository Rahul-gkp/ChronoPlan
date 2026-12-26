# V6 – Weekly master link and teacher invitations

Apply migration 023 to a dedicated staging database before deploying this frontend. It creates two private tables and scoped RPCs. Existing links, schedules and member accounts are not changed.

## Public master timetable

As an owner or academic manager, open Settings → Public weekly master timetable. The link starts disabled. Explicitly confirm enabling it; it is broader than batch sharing. It shows every student-visible session in the selected approved published week, even when individual batch links are disabled. Unpublished drafts, hidden sessions, notes, attendance reports and teacher contacts are excluded. Room names follow the room visibility flag captured when the version was published. Combined sessions appear once. Filter by branch/batch, change week, print the displayed week, or share the current week URL. On phones the days wrap into single-column cards.

Revoking the master link stops subsequent fetches and a newly enabled link receives a different token. There is no offline cache for this organisation-wide link, and the page clears its display when offline or unable to verify the token. Refresh occurs every 30 seconds. Previously copied, photographed or printed information cannot be recalled. Never publish sensitive data by placing it in a student-visible display name.

## Teacher onboarding

The organisation owner opens Members & roles → Teacher invitations. Choose an active, unlinked teacher, verify the teacher's email independently, and create an invitation. No email, password or invitation is sent automatically. Copy the instructions and one-time code immediately; only its hash is saved. Reissuing replaces the old code, and unused codes can be revoked. Codes expire after 72 hours.

The teacher creates an account at the ChronoPlan website with the exact invited email address, confirms it and signs in. On the workspace setup screen select Join with teacher invitation and paste the private code. Existing users can use the current organisation picker → Join / create organisation. Redeeming the code creates a teacher membership and teacher link atomically in the specified organisation; it does not change an existing administrative or other non-teacher role, reassign a linked teacher, or bypass Supabase email confirmation. The original owner-managed account UUID workflow remains available and now saves its teacher membership/link atomically.

The teacher can then view their personal published timetable and enabled batch links. Do not share teacher invitation codes publicly. If a code is lost, reissue it.

## Tests

From tests/db, install the pinned dependencies and run:

    npm ci
    node master-teacher-invite.test.mjs

Frontend route and grouping tests:

    cd apps/web
    npm ci
    npm test
    npm run build

The database tests use fictional local PGlite records with emulated Auth roles and hosted-style default grants. A live approval, email verification, publication, revocation, and real phone/desktop check still requires an isolated staging tenant. Do not use live staff contacts or publish a real timetable merely to test this release.
