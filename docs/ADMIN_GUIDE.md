# Administrator and timetable operator guide

This is a staged workflow for a **new empty organisation**; use fictional names and records until acceptance testing is complete.

## First setup

1. Sign in and create an organisation with your own name and URL slug.
2. In Master Data, create a branch (code, operating hours) and academic subjects/courses as needed.
3. Create batch names/codes, student strength, working days, branch, eligible subjects and limits. Create classrooms with room name/code and real capacity. Configure slots with weekdays and exact start/end times. Do not assume a teacher code determines what they teach.
4. Create teachers and explicitly link each teacher to the subjects, batches and branches they may teach. Set weekly offs, availability intervals and workloads. Use available/preferred/approved leave states carefully.
5. Configure a regular teaching session type with code `regular` and the appropriate teacher, batch, room and resource flags; configure other types (examination, doubt class, extra class) separately where applicable. Exam invigilators and occupied rooms/batches must be represented as actual resource associations.
6. Configure lecture requirements with subject, branch, duration, weekly count and batch associations. A combined class should use one requirement linked to all combined batches, not multiple copies of the same lesson.

Use fictional records for initial testing. No institution directory or rule templates are shipped. Resolve any duplicate teacher names, branch ambiguity, aliases and weekly-off days before importing authorized records. Never import the same roster blindly twice.

## Responsive planner navigation

The updated interface uses a compact desktop icon rail and a mobile bottom navigation bar. Overview, Timetable Studio, Master data and Reports have direct mobile shortcuts; open **More** for the remaining permitted modules. Expand the rail or use the page command palette (Ctrl/Cmd+K on desktop) to see menu names. The contextual dashboard panel shows live data-derived academic information, not an AI assistant.

The **Daily academic planner** is now the default timetable view. Pick a week/version, select a date from the week strip or date field, and use branch/batch/teacher filters to focus the agenda. Sessions are ordered by exact times and grouped by morning, afternoon and evening. Tap/click a card to inspect or edit an authorised draft session. Mobile uses a vertically scrolling agenda and compact **Manage** and **Filters** controls rather than requiring a wide desktop spreadsheet. Switch the Timetable view to **Weekly batch matrix** for the familiar complete batch timetable and matrix print layouts. Existing teacher, room and examination views and exports remain available.

## Create and edit a timetable

1. Open Timetable Studio and choose a Monday start date. Create a draft for the week.
2. Use New Session to select actual timestamps, session type, eligible teacher, all concerned batches and required classroom(s). Save. The UI cannot override backend checks.
3. Drop a session onto a different day to edit its date, then review and save. Locked sessions should not be silently changed. Use validation to check for conflicts; review both critical conflicts and missing requirements.
4. Connect the scheduler (see [deployment](DEPLOYMENT.md)) and select Auto generate. The CP-SAT job finds assignments subject to configured rules. Review its actual status, unscheduled requirements and warnings. A shortage is not proof that the timetable is impossible under every possible manual arrangement. Apply only a fresh result to the same draft revision.
5. If a teacher becomes unavailable, add the approved leave interval first and revalidate the draft. Assign a genuinely eligible alternative teacher or move the lesson; review the result again. Do not silently cancel classes or override a mandatory rule.
6. Submit for review. Only authorised managers should approve/publish a conflict-free schedule. Published versions are not editable in place. Create a new draft or revision, revalidate and obtain fresh approval for later changes.

## Give staff access

Ask the staff member to create their own account and share only its account UUID. Use Organisation members to add a role. For teachers, link the correct verified teacher record. Test their account in a separate browser before giving access; do not impersonate them or share owner credentials. Branch-manager and viewer access remain restricted where branch-specific permissions are not implemented.

## Exports and public handoff

- Use Excel export for editable timetable cells. Use the print/PDF option and check the page preview before printing. Verify dates, shifts, merged combined batches, exam blocks and readability; no automatic perfect-reproduction claim is made for supplied PDFs.
- Before sharing any public batch link, verify it in a signed-out browser, check the correct batch/version only appears, and confirm that no teacher phone/email, unpublished entries or internal notes are visible.
- When moving to the following week, use the same master data and copy or create a new draft. Do not overwrite a published week. Re-check current teacher leave, room availability, special sessions and timetable requirements.
- Use approved and scheduled status consistently. A class being on the timetable is not evidence that the teacher completed it.

For the exact remaining workflow limitations see [PROJECT_PROGRESS](../PROJECT_PROGRESS.md) and [TEST_RESULTS](TEST_RESULTS.md).
