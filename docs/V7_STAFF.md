# V7 staff workspace and scoped branch access

Both ChronoPlan editions use the same database migration, `028_v7_staff.sql`, and React components. No external worker, notification provider, or student account is needed for these features.

## Owner: assign a branch manager

1. Ask the person to sign up and share their existing account UUID with the owner.
2. In **Members & roles**, choose the **Branch manager** role and save the account.
3. Go to **Staff requests & branch access**, select the branch manager UUID and grant an active branch. Repeat for additional branches if needed.
4. Branch-manager accounts cannot view organisation-wide master data or drafts, or apply timetable/master changes. The Branch timetable desk shows only assigned branches' published sessions, assigned active teachers and batches, and classroom names/capacity/status, without teacher contacts. The account can request a change for an upcoming published class. It cannot assign itself more branches.
5. Revoke branch access in the same panel. Removing the member or changing the role away from Branch manager clears their branch assignments; reassigning their role later does not restore previous scope. Inactive branches are immediately excluded.

This is intentionally a scoped **view/request** role, not a branch editor. Classroom master changes are still performed by an authorized academic manager. No permissions are granted through direct browser table access. All scope enforcement is server-side.

## Teacher: Availability & requests

- A teacher must already be linked to an active teacher record through V6 invitation/linking.
- Select a week to see the actual recorded date-specific availability and upcoming published classes. Submit an availability interval (Available, Preferred, Unavailable, Reserved) for all assigned branches or a specific eligible branch. Intervals must start in the future, be at most 31 days long and end within the coming year. Time inputs use the organisation time zone. A manager must approve the request before it affects scheduling. Existing weekly-off rules, leave approval and personal timetable/actual class-completion workflows remain in their existing modules; Approved leave cannot be requested through this availability form.
- Select an upcoming published class assigned to that teacher and request a timing change with proposed dates, replacement coverage, cancellation review, or another concern. Include an actionable reason.
- Review decision notes in **My request history**. Pending requests can be withdrawn; approved/rejected requests remain in history. Only the most recent 250 records are shown, pending first.

## Academic manager/owner: review

- Open Staff requests & branch access. Choose pending or all requests and add a review decision note before approving or rejecting.
- Approving availability actually saves a date-specific interval in the existing `teacher_availability` table consumed by both scheduling engines and validators (without duplication if the exact interval already exists). The manager sees the count of overlapping published sessions to review. Approval never modifies, republishes, cancels or substitutes a class.
- Approving a timetable change means **accepted for follow-up**, not that the change happened. The manager must perform any proposed change via the existing Studio draft/preview/validation/approval workflow, including creating a new revision if the timetable was published. A stale/replaced published session cannot be approved; reject and ask the requester to submit a new request against the current published session.
- Requester receives an in-app notification on decision; managers receive an in-app notification on submission. No external messages are sent by this module. Rejection does not change availability or sessions.

## Security and verification

New private tables are RLS-enabled and explicitly revoke browser direct privileges (including permissive Supabase automatic default grants). Authenticated RPCs check exact tenant, role, active teacher link or branch assignment. Owner-only assignment, organisation transactional lock, current session/role checks and explicit decision notes prevent silent changes. A request never modifies an existing published snapshot. Student public links remain independent of these authenticated staff routes.

Run `node tests/db/v7-staff.test.mjs` from the repository root against installed PGlite dependencies. Tests use entirely fictional roles and records. A dedicated live Supabase browser test is still required before production.
