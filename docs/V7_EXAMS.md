# V7 Examination & Invigilation Planner

Available in both ChronoPlan V7 editions. It uses the same PostgreSQL scheduling tables, reservations, security policies, edit history and validation RPCs as Timetable Studio. There is no extra database, migration or scheduling service required.

## Setup

1. In Master Data, create an examination category with a recognizable name/code such as `Major test`, `MRTS`, `CRT`, `Mock test`, `Pre-board`, or `Examination`. Enable **Blocks resources**. Set teacher, classroom and batch requirements as appropriate; student-visible categories flow into existing published public timetable links. A generic Olympiad training session is not automatically classified as an exam; configure its examination type explicitly.
2. Configure active branches, batch operating days and strengths, classroom capacities, subject and teacher eligibility/branch associations. All normal workload and availability constraints still apply.
3. Open Timetable Studio and create the required weekly draft. To change a published timetable, clone/revise it as an independent draft first.

## Examination creation and revision

1. Open **Examination planner** from Scheduling and select the relevant draft/week. Branch and date filters affect the schedule list. They do not silently modify the selected resource assignments.
2. Select **New examination**, or **Edit** an existing unlocked, unreported draft examination.
3. Enter examination name/reference, blocking type, branch, optional single subject, date, exact start/end times, one or more batches, rooms and invigilators. Combined-subject exams can leave the subject blank. A single session reserves every selected batch, room and invigilator together; do not duplicate sessions.
4. Review total students and room seats. All rooms/batches must belong to the selected branch. Invigilators must be eligible for all participating batches and the selected subject (if any) and be available at that branch. The server also checks clashes, workload, travel, academic events, and approved leave.
5. Choose **Preview and validate examination**. It calls the existing transaction-safe `cp_preview_draft_edit` RPC. If conflicts occur, correct the proposed exam or resolve unrelated draft conflicts in Studio before proceeding. The preview changes no rows or reservations.
6. Review the actual proposed assignments. Choose **Apply examination to draft** only after validation passes. The `cp_edit_draft` transaction revalidates the entire draft and checks its expected revision. A concurrent edit, locked class or invalid resource blocks the write.
7. A scheduled draft examination can be explicitly marked Cancelled, previewed, and applied. Its reservations are released on successful commit only. Approved or published versions are not edited and remain visible to existing student links until the next reviewed revision is published.
8. Review/approve/publish normally in Timetable Studio. Draft examination edits participate in existing draft edit history, undo and redo.

## Reports

- Choose **Examination timetable** for the filtered schedule, or **Invigilation duty list** for one row per selected teacher/examination. Unassigned and cancelled duties are visible; they are not silently counted as completed.
- **Export CSV** exports the filtered table as editable spreadsheet-friendly CSV with stable English headings and formula-safe cells. **Print / PDF** prints the selected table and identifies its week, version/revision and filters. Browser print controls page size and margins.
- Hindi/English navigation and fixed examination interface labels follow the app language preference; names, titles, codes, CSV column identifiers and technical server validation errors are not translated.

## Boundaries

Manual examination planning and review are implemented; no new automatic global examination optimiser is claimed. A combined examination occupies all selected rooms and invigilators simultaneously. A teacher-to-specific-room duty mapping, seating allocation per student, separate examination numbering metadata and separate private examination instructions are not represented by this normalized session model. Exam reference/number can be included in its title; visible session titles may appear in published student timetables, so do not place private details there. No student account or login is required to see an already-published batch timetable.

Development verification: the domain validation tests cover exact UTC timestamps, combined room capacity, type eligibility, resource scope, locks, published and completed guards, cancellation, schedule filtering, CSV safety and fixed Hindi labels. The DB fixture exercises the existing authenticated draft preview and commit with real resource reservations, capacity rejection, overlaps, cancellation, stale revisions, locks, operator and cross-tenant permission checks. Run:

```sh
npm --prefix apps/web run test -- src/v7ExamUtils.test.ts
node tests/db/v7-exams.test.mjs
```

The tests use fictional data. Hosted Supabase deployment and staff/device workflows should be verified in separate staging before use.
