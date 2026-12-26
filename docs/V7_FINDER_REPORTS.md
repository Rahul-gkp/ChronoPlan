# V7 resource finder and daily class report (both editions)

These are private workspace tools. The finder and report use the existing normalised sessions, master resource memberships, and Supabase validation. Student logins are not introduced.

## Find a free teacher or classroom

1. Open **Free resource finder**. Choose a timetable version for the desired week.
2. Pick a valid date in that week, active branch, resource-blocking session type, desired duration, and optionally an exact start time. Leaving start time empty searches the configured starts for that branch/week day, only if the whole duration fits in that slot and the branch's operating hours. A custom time need not align to an existing slot.
3. Optionally filter a specific subject, teacher or room; select every batch attending a combined lecture and/or enter minimum seats. The search checks shared teachers against all branches in the selected schedule version, real timestamp overlaps, positive/negative dated teacher availability, weekly off, active master eligibility, daily/weekly workloads, consecutive lessons and minimum breaks, directional travel, batch operating days and capacity, blocking exams/calendar events, and room occupancy.
4. Click **Find free resources**. These results are *locally screened candidates*, not verified bookings. Each row lists potential teachers and classrooms separately; zero available candidates is not an assertion of universal infeasibility.
5. Select **Inspect resources**, then choose teacher and classroom from the result. For a concrete class, select the real subject and all relevant batches in the initial search. In an editable draft, an authorised editor clicks **Verify exact class in draft**. This calls the real `cp_preview_draft_edit` RPC (nested rollback), with the precise entries and expected draft revision. If the server finds any hard conflict, the proposal is blocked, including unresolved conflicts elsewhere in the draft.
6. **Add verified class to draft** appears only after a successful preview. It calls the normal revision-checked atomic `cp_edit_draft` RPC and revalidates on commit. Preview is not a reservation: until commit, the result may go stale. It never writes an approved or published timetable, and the public weekly snapshot will remain unchanged until normal review/approval/publication.
7. Published/read-only versions are useful for screening; create/select an editable draft to verify or insert a class.

The finder selects one teacher and one room for a concrete class proposal. Multi-room/co-teacher allocation is available through the original Studio (and exam planner), rather than being silently generated in this finder. No external optimisation service is needed. Results concern one selected version, not every alternative draft combined. Master or schedule changes require a fresh search; no candidate is marked server-verified without the actual RPC.

## Daily class completion report

1. Open **Daily class reports**. Choose the relevant version (published defaults if present), date and optional branch.
2. Metrics and rows are derived from selected timetable entries, counted once per normalised class even when it involves multiple teachers or combined batches. Each row lists times (organisation timezone), subject, teachers, batches and rooms.
3. Distinguish:
   - **Scheduled cancellation**: the session itself is cancelled in the selected version.
   - **Confirmed completed**: latest visible teacher report or the confirmed-completed schedule status.
   - **Reported cancellation** / **Timing change requested**: latest teacher report, not an approved change to a published timetable.
   - **Awaiting confirmation**: time elapsed with no latest status; no inference of actual delivery.
   - **In progress (unconfirmed)** / **Upcoming (unconfirmed)**: scheduled time only, not evidence that class ran.
4. Manager-only status logs are governed by existing tenant RLS. Daily reports are intended for owner/academic manager; if an operator opens the component, it explicitly shows scheduled-only records without trying to infer absent actual status. A status logged by a co-teacher is session-level reporting; this is not a biometric/individual attendance record or dispute resolution.
5. Select a status filter to inspect exact rows. Overview metrics remain date/branch scoped. Download **CSV** for spreadsheet analysis (including version/date/scope metadata, spreadsheet formula protection), or **Print / PDF** through the browser print dialog. No private contacts or teacher notes are embedded in the output.
6. A draft/review/archived version is clearly marked; use the applicable published version for an official current timetable report. Earlier/current statuses are not generated artificially.

## Verification

`npm --prefix apps/web test -- src/v7FinderReports.test.ts`

Fictional unit tests cover combined capacity, date/slot/branch constraints, teacher eligibility/weekly offs/workload, directional travel, cancelled reservations, dated availability crossing midnight, targeted holiday/examination/room events, exact candidate construction and draft-only guard, disjoint reported versus scheduled cancellation, and CSV escaping. No migrations or live data writes are needed for these tools. Actual hosted browser checks and permission testing remain part of the release acceptance checklist.
