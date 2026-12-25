# New scheduling and operations tools

This applies to the Priority 1 development branch after its migrations and compatible frontend are released. Existing deployed workspaces and published timetables remain independent.

## Edit a draft efficiently

Open **Timetable Studio** and select an editable draft. Use **Select sessions**, select cards (or use Select visible), then **Bulk edit**. Choose the change, check its scope and **Preview and validate**. Review entries and real server findings before **Apply ... changes to draft**. For deletion, explicitly confirm the selected rows. Preview rolls back all database changes. The applied edit is atomic; if a hard conflict remains, nothing is committed.

Use **Undo draft edit** / **Redo draft edit** after a confirmed edit. History is revision-bound and never bypasses permission, locks, availability or hard conflicts. If another person, generation, lock or review changes the version, history may reset or become unavailable. Only drafts are mutable. On touch screens, enter arranging mode and use the move/resize handles; release to open reviewed changes rather than immediately writing. Keyboard move/resize controls are available. Confirm the time and check conflicts before saving.

For conflicts, review the conflict centre and candidate alternatives. Real master data/eligibility is necessary, and server validation is authoritative. A repair proposal is not automatically accepted.

## Templates and scheduling jobs

From Studio's management controls, open **Weekly templates** to save a reusable version, apply its shifted sessions to another editable week after review, or archive the template. Existing immutable publications are not rewritten. Use generation mode Fill remaining requirements, Generate alternatives, or Repair proposal only after the Python service is configured. Review returned results, unmet lecture requirements and quality/validation; select one alternative. A repair preview requires manual review and atomic apply. Durable jobs retain status/cancellation and remain bound to the original draft revision.

The scheduler uses native OR-Tools and must run on a compatible HTTPS container host. Staging Free instances have limited resources and may sleep. See DEPLOYMENT.md; do not claim generation is operational before an authenticated live end-to-end test succeeds.

## Teacher dashboard and published timetables

A teacher must create their own account and be linked to the correct active teacher record by the organisation manager. **My timetable** continues to show the teacher's own published classes, next/current class, week/day views, report status and leave. The **Batch timetables** section lists the organisation's explicitly enabled, currently published public batch links. Select a batch to open its original student-facing published schedule. Teachers cannot use this directory to see drafts or private contact data.

Students can open an enabled public batch link without owner login. The manager first reviews, approves and publishes the intended timetable, then creates the specific batch link. Revoking the link stops live access. Do not share an unpublished or incomplete timetable.

## Reception board

An owner or academic manager opens **Reception board**, selects a branch and enables its display link. Open the generated link on the authorised reception display, then use Fullscreen. The board shows the local academic clock and student-visible published current/upcoming classes, exams and cancellation information, refreshing regularly. Know that anyone who has the unlisted bearer link can view its published branch display. Disable it if access is no longer wanted; the board should clear schedule content when access is invalid or stale. It never displays unpublished drafts or contact details.

## Reminders and web push

After the push Edge functions, VAPID keys and opt-in dispatch cron are configured, open **Notifications** in a supported browser, explicitly enable reminders and grant that browser's permission. Choose the reminder lead time (5–60 minutes) and subscribe the device. A linked teacher receives only generic reminders for their own upcoming published assigned classes. There is no automatic subscription, no push for drafts and no teacher contact information in the push message. Disable the device or sign out to detach it; browser permission can also be removed in browser settings. Delivery is best effort, may be delayed or suppressed, and requires compatible browser/device settings and connectivity. See PUSH_BOARD_TEACHER_LINKS.md for admin setup; no configured delivery is claimed before real-device testing.

## Release scope and limits

All new database changes are migrations, not a replacement schema. Approved existing versions remain immutable; real data should not be used as an experimental test fixture. Complete live verification after approved migration and Edge deployment. Dedicated full exam/invigilation administration, persistent substitution approvals/history, broader no-code rule builder and commercial operational certification are still future work.
