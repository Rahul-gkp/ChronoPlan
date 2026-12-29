# GitHub V9 release branch

This branch contains the reviewed V9 source, not the bundled portable build. Live V8 remains unchanged. Run `npm --prefix apps/web ci` and `npm --prefix apps/web run build` before launching the standalone test lab from this checkout. V9 test evidence below reflects the local release package; production migration/deployment was not performed.

---

# V9 update: Academic Autopilot

Read [V9 user and deployment guide](docs/V9_ACADEMIC_AUTOPILOT.md) first. The original V8 guide below documents the preserved modules; V8 live links and historical test status are not evidence of a V9 deployment.

---

# ChronoPlan V8.0 Ultra — Complete User & Administrator Guide

**Smart Auto Scheduler | Main and Logic Editions | December 2026**

This guide is for nontechnical timetable operators, academic managers, branch managers, teachers and owners. Installation and developer instructions are at the end. It describes the V8 release actually deployed, not the original product wish list.

- **Main Edition:** [Open website](https://rahul-gkp.github.io/ChronoPlan/) · [GitHub source](https://github.com/Rahul-gkp/ChronoPlan)
- **Logic Edition:** [Open website](https://rahul-gkp.github.io/ChronoPlan-Logic/) · [GitHub source](https://github.com/Rahul-gkp/ChronoPlan-Logic)
- Full module inventory and limits: [FEATURES.md](FEATURES.md). [START-HERE.md](START-HERE.md) is the technical package entry point.

## 1. Choose your edition

| Main | Logic |
|---|---|
| React website, Supabase database/Auth and a Python OR-Tools CP-SAT scheduling worker via a trusted HTTPS gateway. | React website, Supabase database/Auth and a bounded deterministic Supabase-native TypeScript scheduler. No Python or Railway is necessary. |
| Best choice when more intensive optimisation is required and an external worker is available. | Useful when avoiding an external worker/hosting dependency is important. |
| Gateway: `scheduler-proxy`. | Gateway: `logic-scheduler-proxy` in V8, including a fresh Logic project. |

Both current live websites intentionally share the same ChronoPlan database. They show the same organisations, real masters and published timetables; an authorised edit or publication on one affects both. They have separate generation queues. Do NOT generate/edit the same draft simultaneously in both sites; revision checks protect against stale writes. Neither solver guarantees all requested lectures fit or that its result is globally optimal. In particular, Logic has a bounded search/time budget.

**No integration with TeachPlan, GenWork, biometric attendance, payroll, student accounts or external AI services is included.**

## 2. Getting started, sign-in and roles

1. Open the website for your edition over HTTPS.
2. Select **Email sign in** and use your own existing email/password account, or use **Teacher login ID** with credentials issued by the organisation owner. Do not invent an account or reuse someone else's password.
3. Select your correct organisation in the workspace picker. If you are the owner of a new institute, choose **Create an organisation**, enter its name and unique lower-case workspace code, and save. No fake teachers, rooms or timetables are loaded.
4. A new staff member normally joins the existing organisation, not a separate one. Share your **Account ID** only with the verified owner for assignment, or accept an authorised teacher invitation. Use the account recovery option for email-based accounts if needed. Managed teacher IDs have no ordinary reset mailbox; ask the owner for replacement credentials.
5. On mobile use the bottom navigation and **More** to open the other allowed modules. On desktop expand the sidebar or use Ctrl/Cmd+K to search page names. Dark/light theme and English/Hindi controls are available; master names and some inherited forms/errors are not translated.

| Role | What to do |
|---|---|
| Owner | Organisation access, membership management, master data, schedule generation, rules, review/publication, settings and backups/recovery. |
| Academic manager | Manage academic setup, classrooms and teacher links, scheduling and manager review/publication, staff requests, public links and reports. Does not have owner-only member/backup controls. |
| Operator | Create/edit drafts, import, generate, validate, prepare proposals and send for approval; cannot approve/publish, edit manager-only master data or grant missing eligibility. |
| Branch manager | **Branch workspace** shows only expressly assigned branches' published sessions, safe directories and upcoming-class change requests. Cannot edit master data or draft schedules. |
| Teacher | **My timetable**, **My requests**, Notifications. Personal published schedule, reported class status, requests/availability, leaves and enabled public batch timetables. |
| Viewer / other restricted role | Restricted workspace access; ask the owner for an appropriate role. |
| Student / parent | Open an enabled public timetable URL or QR. No account/sign-in. |

### Owner: users and staff

Open **Members & roles**. Add the verified account ID and intended role. For teachers, link the exact active teacher master record.
- **Simple teacher login**: select an active, unlinked teacher, confirm identity and create a login. A random login ID and strong password appear once. Give them privately to that teacher; do not post in groups. The teacher uses the same ChronoPlan URL and Teacher login ID tab. Supabase Auth still securely handles sign-in behind the scenes.
- **Teacher invitations**: optional email-account path. Verify the teacher's email, issue a one-time invitation, share it privately, and have the teacher sign in with the confirmed invited email, then **Join with teacher invitation**. Unused codes expire after 72 hours; reissue/revoke if necessary. No automatic invitation email is dispatched by this feature.
- **Branch manager**: assign the role in Members & roles, then open **Staff requests** and grant only the correct branch(es). Without a branch assignment, no branch timetable is available. Revoke access where needed.
- To replace a lost managed teacher login, resolve pending requests first, then choose **Replace login**. Old identity-linked history remains as historical records; older requests or notifications may no longer appear in the replacement account. The teacher re-enrols push devices. **Revoke access** removes membership, not historic academic records. Archiving a teacher master record is not the same as revoking login access.

## 3. Overview and branding

Open **Overview** to see actual timetable and directory information. The local clock, campus illustration and morning/day/evening/night greeting follow the organisation time zone. This is a decorative phase, not an astronomical sunrise or sunset prediction. Select the correct week/day and filters; scheduled-now classes are not proof of actual teaching. Use the dashboard's **Generate Next Week** shortcut for V8 automation.

Owner/academic manager: **Settings → Branding & appearance**. Enter the desired app name, upload a PNG/JPG/WebP logo up to 2 MB, choose an accent preset and review **Save branding**. Defaults can be restored. Branding applies to this organisation's authorised workspace and published views, not other tenants. The underlying PWA remains ChronoPlan.

## 4. Master data — set up your institute once

Open **Master data** and choose the relevant category. Add or edit actual records, save each record, then save its relationships. Use real codes and names. Do not infer subject from a teacher code, or automatically merge similar teacher names. Existing records should be checked before importing again.

| Recommended setup order | Fields / actions |
|---|---|
| 1. Branches | Name, unique code, opening/closing hours, active status. Create/verify Head Office (Betiahata) and Khajanchi separately if not already present. Fill directional branch travel times in both directions based on real journeys. |
| 2. Subjects and Courses | Verified names and unique codes; set active status. Courses can be your own programmes. |
| 3. Batches | Name/code, branch, course, strength (actual student count), Operating days, Max daily classes. In saved batch, tick its verified **Subjects**. |
| 4. Teachers | Name/code, optional email/mobile, weekly offs, daily/weekly lecture and minute limits, consecutive-class limit, minimum break and Substitution eligible. After saving basic record, tick **Eligible subjects**, **Eligible batches** and **Assigned branches**. Add verified aliases where useful. |
| 5. Classrooms | Real branch, building name, code, room name and verified seating capacity; see section 5. |
| 6. Time slots | Label, branch, start, end and weekdays. Different teaching periods/durations are supported. Keep them inside operating hours. |
| 7. Session types | Name/code/colour, flags for teacher/room/batch required, blocks resources, counts workload, student visible. For ordinary generation use an appropriate regular teaching type with code `regular`. Explicitly configure exam and special types. |
| 8. Availability | Teacher, optional branch, exact start/end (IST as labelled), state: available, preferred, unavailable, reserved, approved leave. Do not enter fictitious availability. |
| 9. Lecture requirements | Branch, subject, **Weekly lectures**, **Duration (minutes)**, priority, selected **Combined batches**. Link at least the intended actual batch(es), even for a one-batch requirement. |

Use **Active / Archived / All** for teachers, batches, subjects and classrooms; archive an unused record rather than deleting it and retain timetable history. Restore only when verified. Archiving a batch disables its live public link until restoration; existing immutable snapshots are retained. Other categories may use active/inactive status or guarded deletion; referenced records should not be deleted blindly.

**Scheduling rules** is the bulk rule editor for batch days/limits, teacher weekly offs/workload/breaks, branch hours and generation slot rules. Select affected records and proposed values, preview actual impact on saved schedules, read affected conflicts and explicitly confirm a fresh matching preview before applying. Changes are audited; old publications are not silently rewritten. Use allowed exceptions/updated rules deliberately rather than weakening mandatory validation.

**Important:** A teacher must be eligible for the specific subject, every selected batch and the branch. A batch's own subject list and teacher's subject list are distinct. Weekly targets only count correctly matched requirement-linked sessions. An availability or leave restriction is not a class assignment.

## 5. V8 classroom setup — Head Office Rooms 1 to 12, Khajanchi and buildings

Do not assume room capacities or names beyond what your institute confirms. There were no new production room records seeded by V8 deployment.

1. **Master data → Classrooms → Set up a room range**.
2. Choose **Room setup branch** = your actual Head Office branch. Enter its actual **Building name**. **Room name prefix** can be “Room”; use a distinct **Room code prefix**, e.g., `HO-A-`, if appropriate. Room codes are unique within a branch.
3. Keep **First room number** = 1 and **Last room number** = 12 for the stated Head Office range. Change either for other buildings.
4. Enter **Verified seats per room (optional)** only if the value is correct for every room in the range. Otherwise leave it blank. This creates archived, non-schedulable rooms with capacity unknown, not fictional seats.
5. Click **Preview rooms**. Check the branch/building, names/codes, retained existing rooms, and proposed count. Click **Confirm create N rooms** only when correct. Existing matched rooms are retained; the range tool does not overwrite/delete them.
6. Open **Archived** or **All**, edit each actual capacity and building, save, then restore the room if appropriate. Check the right code and branch. A referenced room cannot silently move branch. To increase/decrease count, add/restore or archive individual rooms or set up an additional range.
7. Repeat with the Khajanchi branch and its actual building names, room ranges and capacities. Do not guess how many rooms Khajanchi has. Repeated room numbers across buildings need different codes within the branch.
8. Use **Branch filter** and **Building filter** to inspect the directory. Unknown capacities display as not verified.
9. Verify actual active batches' strengths, active rooms that fit each relevant group and combined requirements. Then **Settings → Scheduling preferences → Require classroom allocation → Save scheduling settings**. If setup is incomplete, read each readiness issue and correct it. Do not enable room enforcement before verifying the data.

A building is a grouping and display label, not a separate travel-time constraint; inter-branch travel, room capacity, blocking events and resource overlap are still enforced. All batches on a combined lecture/exam need enough actual total seats. The auto solver does not automatically split a class across several rooms.

## 6. V8: one-click Generate Next Week

### Before starting

- Verify master relationships, actual strengths and capacities, valid slots, weekly targets, subject/teacher eligibility, allowed days, workload and travel rules.
- In **Academic calendar**, record real holidays, maintenance and blocked events. A calendar event only reserves resources when configured to block the correct resource scope.
- Save known examinations for the intended draft first if you want an existing examination protected. Check approved leave, weekly offs and other unavailable intervals. Existing locked classes/exams are not overwritten by generation.
- Confirm the correct week; “next week” is the next Monday–Sunday according to the organisation time zone, not the week you happened to open. For a different week, work in Studio or Multi-stage generation.
- Only one editor/engine should work on this version at a time.

### Generate, review, improve

1. On **Overview**, click **Generate Next Week**, or access the same action from the Scheduling sidebar. Check the displayed Monday–Sunday dates and readiness. Use **Configure master data** or **Review missing master data** where issues arise.
2. If rooms are not required yet, deliberately choose **Configure rooms** or **Continue without automatic rooms**. Only continue without rooms if that is acceptable to your organisation; it will not provide a complete room allocation.
3. Once ready, click **Generate Next Week** if prompted. A new draft is prepared when no nonarchived week version exists. If there is an editable draft with classes, choose **Fill missing lectures**; existing sessions are preserved. If there are multiple versions or an active job, automatic selection is blocked: inspect Studio rather than creating a duplicate.
4. Keep the page open during staged generation. Main uses CP-SAT; Logic uses bounded native search. Both check current records, leave, availability, workload, dates, branch travel, capacity and real overlaps. Last week's published regular placements are a soft preference, not a blind copy. Old exams are not automatically cloned. **Stop generation** where necessary. Unfinished durable jobs remain inspectable in Studio.
5. Review the result: actual saved sessions/draft, coverage, **Missing lecture targets**, reasons, conflict findings, teacher workload/planned hours, room allocation by building, locks and comparison to the prior published week. A solver result can be feasible yet incomplete. Missing lectures must not be silently treated as completed.
6. Click **Edit or lock classes in Studio**, **Review and repair problem slots**, or **Open in Timetable Studio**. Correct input data where needed and generate/fill missing lectures again only after the current job ends. Use the finder for individual hard-to-place classes.
7. Return to **Generate Next Week** and **Reload review**. If there are unresolved missing targets, either solve them or explicitly acknowledge that the reviewed plan may be incomplete. A manager still uses **Review & publish** and confirms publication. Operators submit for approval. No timed or one-click generation publishes automatically.

All successful additions are server-validated and applied in one revision-guarded edit. An intervening edit or incompatible result rejects the apply; reload and retry with fresh context. Existing draft rows, locks and immutable publications are protected.

### Optional detailed generation

**Timetable Studio**: choose draft and the week; **Auto generate** supports filling/repair and alternatives where the engine provides them. Review status, candidate/quality details, unmet requirements and validation before applying. **Multi-stage generation** lets you choose branches and passes (up to three), then start generation, review stage results, **Validate combined proposal** and **Apply to draft**. Full shared-resource context still includes teachers across other branches. Do not assume a branch filter limits publication scope. A partial answer is not proof mathematical infeasibility.

## 7. Optional scheduled weekly automatic drafts

This is in addition to the one-click button. **The production Cron trigger is OFF/not installed by the V8 release.** Saving panel settings alone does not start a hosted scheduler.

1. Manager opens **Timetable Studio → Intelligent scheduling automation → Automatic weekly drafts**.
2. Choose exactly one engine for this organisation: **Logic / Supabase native** or **Main / OR-Tools**. Select a weekday, time and IANA trigger timezone, e.g. Friday 18:30 Asia/Kolkata. Confirm actual room/teacher master readiness.
3. Enable and save the schedule; the platform administrator must separately configure secure Cron for the installed engine(s) following [docs/V8_WEEKLY_AUTOMATION.md](docs/V8_WEEKLY_AUTOMATION.md). Do not put a secret in a browser or GitHub public source.
4. When configured, the due tick claims one run per organisation/week, skips a week that already has a timetable, queues a draft, searches, validates and saves a successful result as **Draft** only. Owners/managers receive in-app status/missing-lecture information. It never publishes without manager approval.
5. Check actual run history and retry/resolve failure or stale data. A queued run can be cancelled separately; disabling settings stops future runs, not an already claimed run. Changing engine affects future weeks, not a claimed week. Enabling V8 weekly replaces that organisation's legacy V7 weekly trigger (history and leave-repair proposals retained).
6. Never run two competing weekly engines or repeatedly create the same draft. A large Logic run may be incomplete/time out; use staged manual generation to improve coverage. Cron invokes metered platform services; verify availability, quota and potential cost before enabling.

## 8. Manual timetable creation and editing

1. Open **Timetable Studio**. Select the Monday of the intended week/version or create an editable draft. Use the **Daily academic planner** (day cards/date strip), or switch to weekly batch matrix, teacher/room/examination and other supported views. Filters help inspect the plan.
2. Choose **New session**. Set actual date, start/end, session type, branch, subject, teacher(s), all affected batches and appropriate room(s). If a combined lecture really serves F1 + F3 or another pair, select both batch records in **one** session (do not create two overlapping independent records). Check the linked lecture requirement where relevant.
3. Review all eligibility messages. **Save session** only after the setup is correct. Locks protect intentional sessions/exams. You cannot directly mutate a published plan.
4. To move a class, use card/cell edit, mobile Quick edit, or the drag/move/resize handles in arranging mode. Confirm exact times and review server findings before saving. Keyboard move/resize controls are also available.
5. For multiple sessions, **Select sessions** (or Select visible) → **Bulk edit** → select change → **Preview and validate** → apply reviewed changes to draft. Explicitly confirm deletion only for selected intended rows. Locked or incompatible changes must be resolved normally.
6. Use **Undo draft edit / Redo draft edit** where available. History is bounded and revision-aware; another user's edit, a lock or generation may invalidate it. Do not expect undo to rewrite a publication.
7. Run conflict validation. Check teacher, batch, room overlap, capacities, travel, unavailable teachers, working days, exam or calendar blocks and lecture requirements. Critical conflicts prevent normal publishing. Missing coverage can be a warning; resolve before publication whenever possible.
8. Under Manage, **Weekly templates** can save a reusable week, apply shifted sessions to another draft, or archive the template. Revalidate actual current conditions. Copy/revise an earlier timetable as a new draft, not a blind replacement.

### Fix BATCH_SUBJECT (the mobile session error)

“BATCH_SUBJECT: Subject is not assigned to this batch” means the chosen subject is not linked to at least one selected batch. It is a valid safeguard, not a need to bypass the server.

**In V8 session editor:** inspect the highlighted missing batch–subject links. An owner/academic manager can review the exact subject and selected batch(es), explicitly confirm only the missing verified links and then separately **Save session**. Nothing is inferred from teacher codes. The teacher must still be eligible, available and assigned to the branch and all selected batches. An operator sees guidance but cannot grant new eligibility.

**Master-data alternative:** close the editor → Master data → Batches → select actual batch → tick the verified **Subjects** → for a combined class repeat for every batch. Then Master data → Teachers → check **Eligible subjects**, **Eligible batches**, **Assigned branches**, availability and workload. Return to Studio, refresh if necessary and save. Server error text remains inline in V8. Do not randomly assign courses/subjects or remove validation.

## 9. Academic operations, staff requests and exams

**Leave / substitutions:** Teachers use their own portal to request leave. Manager opens **Academic operations → Teacher leave approval** and verifies dates/reason. Approved leave affects availability; it does not cancel or edit public classes. Select the intended draft and inspect **Sessions affected by recorded unavailability**. Open **Substitute teacher finder** (Review coverage / Replace teacher, as available), choose affected session/teacher, evaluate eligible alternatives, validate exact replacement and apply to draft only. If published, create a reviewed revision first. A leave-repair automation proposal (when configured) is reviewed in Studio, not silently applied/published.

**Staff requests:** Teacher uses **My requests** to submit a future dated availability interval or request timing change, replacement coverage or cancellation review for an upcoming published assigned class. Add clear details, check request history and withdraw pending requests when appropriate. Manager opens **Staff requests** (Staff requests & branch access), selects pending/all and adds a decision note. Approved availability creates a real dated constraint. A change request approved for follow-up is not an applied timetable change; manager must edit/review/publish through normal workflow. Branch manager requests are scoped to assigned branches. In-app submission/decision notifications require no external provider.

**Examination planner:**
1. Make a recognized resource-blocking exam session type in Master Data (Major test, MRTS, CRT, Mock test or actual required name; enable Blocks resources and the appropriate student-visible/required flags).
2. Open **Examination planner**, choose editable weekly draft, then **New examination** or edit an unlocked eligible exam.
3. Choose title/reference, category, branch, date, start/end, optional subject, all participating batches, actual rooms and invigilators. All assignments reserve the resources simultaneously; total seats must cover students. Use a real subject if required and check all invigilators' eligibility.
4. **Preview and validate examination** → review capacity and overlaps → **Apply examination to draft**. Mark cancellation explicitly, preview, apply; published exam changes require revision approval.
5. View **Examination timetable** or **Invigilation duty list**, with branch/day filters, **Export CSV** or **Print / PDF**. This is manual examination planning with full resource checks, not a global automatic exam optimiser, student seating map or individual invigilator-to-room assignment.

**Academic calendar:** Add date/time event, actual category and chosen branch/teacher/batch/room scope where appropriate; indicate whether it blocks resources. Verify holidays, maintenance, tests and special sessions before generation. Do not use an ordinary lecture to represent a blank or unavailable slot.

**Free-slot finder** (Free resource finder): select a version/week/date, branch, resource-blocking type and duration; optional subject, teacher, room, combined batches, seats or exact time. **Find free resources → Inspect resources**. Candidates are screened, not reserved. For an editable draft choose actual teacher/room and **Verify exact class in draft**. Only after valid preview click **Add verified class to draft**. If data changes, recheck. Finder proposes one teacher and one room; use Studio/Exam planner for multi-resource classes.

## 10. Approval, publication and safe revisions

Normal lifecycle: Draft → Under review → Approved → Published; later revision or archived history. The quick manager workflow is:

1. In Studio choose the exact saved draft and week, click **Review & publish**. Opening it makes no changes. Server checks current revision, full organisation week, every branch including omitted previous branches, cancellations/active counts and conflicts. Review all weekly targets separately, including V8 incomplete-schedule acknowledgement when necessary.
2. If authorised and satisfied, click **Approve & publish timetable** or **Publish timetable** if already approved. The whole organisation's selected week is published, not merely the branch/day/batch filter you see. Ordinary critical conflicts prevent publication; the quick path refuses an accidental blank draft.
3. Operators use **Send for approval**. Original individual lifecycle controls in Manage are still available for authorised roles. A manager makes the final decision.
4. Before sharing, open published views and verify correct date, branches, classes/exams/rooms and visibility. Changes since preview or a newer publication cause the server to reject stale confirmation. Reload and re-review. Never repeatedly click publication after a lost response without checking the current published state.
5. For changes to a published week, create a new draft/revision, edit and revalidate, then approve/publish that version. Existing snapshots are immutable and historical changes auditable. Use **Version comparison** to compare saved versions, see added/removed/changed sessions and, as owner/manager, clone a previous archived/published version back into a new validated draft. Historical actual logs not cloned; new constraints still apply.

## 11. Reports, importing and exporting

### Reports

- **Reports (Academic reports):** select saved version/branch/day, inspect Teacher workload (scheduled vs confirmed), Classroom utilisation (occupied hours relative to configured operating hours), Batch requirements (weekly targets and matched sessions). A scheduled class does not mean it was taught. Utilisation is an operational estimate; inspect recorded calendar closures separately.
- **Daily class report:** owner/manager selects version/date/branch/status. Shows confirmed completed, reported cancellation/timing request, scheduled cancelled, upcoming/in-progress unconfirmed and awaiting confirmation. Combined session counted once; not biometric attendance. Export CSV or print.
- **Version comparison:** compare latest saved timetable versions; ambiguous repeats may appear as added/removed rather than verified move.

### Import centre

Use original Excel/CSV when possible. Create/verify relevant master data first.
1. Select destination (branches, teachers, batches, classrooms, subjects, courses, availability, weekly lecture requirements, or timetable sessions), download empty CSV template, upload own file.
2. Supported CSV/XLSX (20 MB, 12,000 rows per sheet, 250 columns). Convert old binary XLS to XLSX/CSV; formulas only use stored cached values. Select sheet/header and inspect mapping. For timetable rows use editable Monday-start draft, one session per row with real branch, date/time, type, subject and resource codes. Separate combined codes with + or ;, do not duplicate sessions.
3. Use editable preview, source evidence / Compare source, select/fix valid rows, exclude invalid/duplicate/uncertain rows. Exact aliases must be verified; never infer subject eligibility or merge similar names. For PDF/text grid or landscape/matrix use supplied parser, select actual layout/header and inspect original area/cell. Every candidate begins unchecked. Assign missing fields and **Verified & include** only after manual review; editing clears verification. Scanned PDFs can require manual transcription. Explicit X marker is not automatically a lecture.
4. Confirm import into master records/draft only after reviewing selected rows. Timetable requires server validation and expected revision; resolve setup conflicts/stale edits, then re-run preview. Check actual saved rows in Master Data/Studio and download review/error CSV. No automatic import publication, general OCR guarantee, perfect PDF reproduction or production import rollback service.
5. Teacher directory import doesn't assign subjects/batches/branches; do so after verifying. Rooms/strengths/capacities still need setup. Do not reimport the same roster blindly.

### Export designer

Open **Export designer**. Select saved week/version (draft/old marked INTERNAL COPY), filter branch/batch/teacher, choose **Session list** or **Weekly batch matrix**. Configure A3/A4 paper, portrait/landscape, font, size, colours, header/footer, codes/names, teacher/room/status/cancelled labels, legend and optional Excel branch sheets. Inspect preview.
- **Print / Save as PDF** opens the browser print dialog. Choose Save as PDF, correct size/orientation and review before printing. Background graphics/browser footer options may affect results. Physical printer results need checking.
- **Download Excel** creates real editable XLSX including a normalized session sheet for matrix layouts; optional branch sheets and legend. Use CSV for supported reports. No claim of pixel-identical original PDF rendering.
- Student handoff should use published public links, not internal draft exports.

## 12. Teacher, student and reception access

**Teacher:** sign in with own approved account and choose **My timetable**. Choose week, Day/Week and date strip. Inspect next/current class, branch, batch, subject, time and classroom. **Batch timetables** lists only organisation-enabled public links with a published snapshot; open the student-facing version. Report actual completion/cancellation/timing only through the portal controls; it does not silently change publication. Submit leave or **My requests**, and view notifications. No shared owner password.

**Student/parent:** no sign-in. Manager publishes approved schedule, then **Settings → Public batch links → Enable / get link** for selected batch. Use Copy/Open. **Show QR code** → **Download QR (SVG)** for the enabled link. Scan with a phone camera. The page shows student-visible published classes for that batch and date/updated time, Day/Week and print. Verify in signed-out browser before distributing. Anyone with the unlisted link can access it; **Disable** to revoke future access. A copied/printed schedule cannot be recalled. Archived batch link unavailable until restoration.

**Master public timetable:** in Settings open **Public weekly master timetable** and explicitly enable if wider disclosure is authorised. It shows approved published student-visible whole-week records even for batches without individual links; filters and QR are available. It is broader than a batch link, not an admin account. Disable if no longer authorised. It clears when access cannot be verified.

**Reception board:** manager opens **Reception board**, chooses branch, enables branch display link, copies/open on authorised reception/smartboard device and chooses Fullscreen. Board shows current/upcoming published student-visible classes, local time and exam/cancellation information, refreshing periodically. Never share unrestricted drafts/private contact details. Revoke board link when display access is no longer needed; old screenshots/prints cannot be recalled. A valid board may be empty when there are no remaining published classes.

## 13. Notifications and offline use

**Notifications** displays scoped in-app events and read status. Teacher leave/staff request decisions, publications and configured weekly drafts can generate notifications. In-app functions need no email/WhatsApp/external provider.

Optional web push: only after platform admin configures VAPID/secure Cron dispatch, an individual supported HTTPS browser/device can opt in through **Notifications** and choose reminder lead time 5–60 minutes. Generic upcoming personal published class reminders only; not all alerts or drafts. Device permission and delivery are best effort. Disable/revoke on device; signing out detaches reminders. See [docs/PUSH_BOARD_TEACHER_LINKS.md](docs/PUSH_BOARD_TEACHER_LINKS.md). Do not assume hosted push is active.

PWA/app shell may be installed through supported browser install or Add to Home Screen controls. A previously loaded public batch schedule can display a visibly stale snapshot offline. Check updated time when back online. There is no safe private teacher schedule cache, offline draft write or offline approval/publication; a connected session and server validation are necessary. Public master and board must confirm active link, not rely on stale cached organisation data.

## 14. Owner backup and recovery

- **Backup & recovery** (Academic backup & recovery): download timestamped logical academic JSON. Keep encrypted privately. It omits contact information, credentials, Auth accounts, link/invite tokens, push device data and other operational logs. It is NOT a full database disaster-recovery backup; academic names, plans and availability remain sensitive. Never put backup material into a public repo.
- To recover a single schedule in the same organisation, select archive and saved version, **Preview & validate**, then explicitly **Create recovered draft**. Fresh IDs and current constraints are validated, no other version overwritten. Resource IDs must exist, organisation/timezone must match. Archive loading bounded (20 MB; up to 3,000 versions, 50,000 sessions; restore up to 2,000 sessions/5 MB) and malformed or mismatched archive rejected. Review/publish recovered draft normally.
- Optional daily/weekly same-project logical snapshot retention (up to three bounded copies) requires owner setting and separately configured Cron. Off by default. Keep off-project secure project recovery plan, database/Auth/Storage backup and restore exercise where authorised. See [docs/V7_BACKUP_HISTORY.md](docs/V7_BACKUP_HISTORY.md).

## 15. Weekly routine for Momentum

| When | Action |
|---|---|
| Before generating | Check actual HO and Khajanchi room capacities/buildings, approved leaves and offs, upcoming exam/calendar blocks and verified batch-subject-teacher links. |
| Prepare next week | Use Generate Next Week; review readiness and actual Monday–Sunday dates, fill missing lectures and preserve locked classes. |
| Review | Check all branches, teacher workload, room assignments, missing targets, conflicts and changes from previous week. Correct or repair only needed slots. |
| Publish | Operator submits; manager explicitly reviews and approves/publishes. Verify public links and individual teacher views signed out/signed in appropriately. |
| During week | Manage valid absence/substitutions and revised drafts; teachers report actual status, manager checks Daily class report. |
| End of week | Export required reports, compare versions and save an encrypted private academic backup. |

## 16. Troubleshooting

| Problem | Check first |
|---|---|
| Setup/configuration screen | Portable build is intentionally unconnected. Developer must rebuild with correct PUBLIC Supabase URL and anon/publishable key; never insert secrets. |
| Login no organisation / inaccessible role | Wrong app mode or account, wrong organisation, email not confirmed, missing membership/teacher link or branch scope. Verify with owner; do not create a duplicate institute. |
| BATCH_SUBJECT | Verified batch-subject mapping required for every selected batch; use V8 inline manager confirmation or Master Data, section 8. |
| Cannot restore a room / require allocation | Capacity and actual student strength missing, no fitting active room, combined seats inadequate. Verify before enabling. |
| Missing weekly targets | Create verified linked requirements with actual counts/durations, correct subject/teacher mapping and enough valid time/resources. |
| Generation unavailable | Check Settings → Scheduler connection → Check connection and backend setup. Main needs trusted worker; Logic V8 needs isolated native Edge function and 035–039. |
| Duplicate/active job or stale revision | Reload, inspect exact version and existing job, resume/cancel intentionally. Do not create another draft or replace a previous publication blindly. |
| Invalid public link | Enable authorised link, confirm token/organisation/active batch/published week; check site URL including repository base; disable/reissue if needed. |
| Optional reminders/weekly Cron not running | Separate admin configuration plus owner schedule/device opt-in are required. Check run history and credentials server-side; never expose them. |
| Old website after release | Refresh, then hard-refresh or install-update through browser. Check network and V8 footer; do not delete caches containing unsaved work indiscriminately. |

## 17. Developer installation, hosting, upgrade and verification

For technical maintainers only. This package includes reviewed source, migration SQL, templates/examples, Edge Functions, tests, lockfiles, GitHub workflows and a portable unconfigured frontend build. **It does not contain production records, authentication secrets or recovery keys.** Use isolated staging before affecting real data. See the current [V8 deployment/operator guide](docs/V8_SMART_SCHEDULER.md) and [START-HERE.md](START-HERE.md); use older docs for supplemental procedures, not outdated migration counts.

### A. Fresh project or existing system?

- Fresh independent application: create dedicated Supabase project, verify its region/plan and credentials, use your own test accounts. Apply every included numbered migration **once in ascending order** (30 files: 001, 002, 003, 004, 005, 006, 010, 011, 012, 013, 014, 015, 020, 021, 022, 023, 025, 026, 028, 029, 030, 031, 032, 033, 034, 035, 036, 037, 038, 039). Gaps in numbers are intentional. Both packages contain identical common SQL migrations. No 040.
- Current shared live system: 035 and 036–039 are **already applied**. Do not rerun or reset database. For other old installations inspect actual migration history, schema, permissions and backup first; apply only missing reviewed migrations. If recorded Supabase names/timestamps differ from local numeric names, reconcile history before CLI db push.
- Secure fresh encrypted independent backup, permissions and rollback plan before any live upgrade. Never use db reset remotely or drop tables to solve an update.

| Latest migration | Purpose |
|---|---|
| 035_logic_shared_jobs.sql | Isolated Logic native jobs/queue/RPCs. |
| 036_v8_building_rooms.sql | Room building grouping, range preview/setup, capacity and room-required guard. |
| 037_v8_weekly_automation.sql | Single-engine settings and durable weekly run ledger, draft-only apply, notifications. |
| 038_v8_weekly_context.sql | Restricted full next-week context, avoids relying on truncated browser pages. |
| 039_v8_session_eligibility.sql | Manager-only exact verified missing batch-subject mapping, without weakening constraints. |

### B. Backend

Read [docs/V8_WEEKLY_AUTOMATION.md](docs/V8_WEEKLY_AUTOMATION.md), applicable edition README, and deployment docs. Install supported Supabase CLI and sign in, initialise only if necessary and link the **intended staging project** (confirm project ref). Deploy only individually named functions with the approved configuration; no wholesale replace/prune.

Main only: host supplied `apps/scheduler/Dockerfile` Python/OR-Tools service on a compatible HTTPS worker host or secure local PC/tunnel. Configure `SCHEDULER_MODE=durable`, shared random internal worker token, callback URL to the project's scheduler-proxy, public callback API key, job/time limits. Secrets stay server-side. Set Supabase Edge `SCHEDULER_URL` and internal token; check worker /health. Deploy `scheduler-proxy` from Main. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) and [Main-only Windows/local worker guide](https://github.com/Rahul-gkp/ChronoPlan/blob/da45c56a295dabebdb6333082f0a373ae3162eb6/docs/V6_SCHEDULER_FALLBACK.md) for worker/Windows setup; only Main contains this Python worker.

Logic only: no external worker or Python hosting. Deploy `logic-scheduler-proxy` from the Logic source and use `VITE_SCHEDULER_FUNCTION=logic-scheduler-proxy`. **Do not deploy Logic's old standalone scheduler-proxy over Main in the existing shared database.** This is retained in Logic source for earlier compatibility, not the V8 gateway.

Both: deploy shared `teacher-access`, `push-config` and `push-dispatch` when using their functions. Follow approved gateway configuration (explicit JWT/application auth checks, `--no-verify-jwt` only for reviewed functions with own auth; never expose service-role keys). Normal Auth email/password and exact app redirect URLs; verify teacher ID flow in isolated staging. Do not replace Main redirects when adding Logic. Push, weekly Cron and backup Cron remain optional/off until configured and separately reviewed.

### C. Local website

Install Node.js 22+ (verify pinned tooling), npm, Git and the chosen backend developer tools. Open package root and copy `apps/web/.env.example` to `apps/web/.env.local`. Set only your intended public values:

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_PUBLIC_ANON_OR_PUBLISHABLE_KEY
# Logic Edition only:
VITE_SCHEDULER_FUNCTION=logic-scheduler-proxy
```

Never place service-role, scheduler token or database credentials in Vite/browser variables. Run:

```sh
npm --prefix apps/web ci
npm --prefix apps/web run dev
npm --prefix apps/web run build
```

Open address shown by Vite for development; serve the build over authorised static hosting/HTTP(S), not by double-clicking index.html. The portable unconfigured build deliberately displays setup instructions until rebuilt with correct public project settings.

### D. GitHub / static hosting

Source repositories are separate. For eligible project preview/testing, GitHub Pages → GitHub Actions source. Configure public Vite repo Actions Variables, including Logic gateway variable. Correct base path (e.g. /ChronoPlan/ or /ChronoPlan-Logic/), nested routing/404 redirect and Auth allowed URLs must match exact actual origin and trailing slash. Use provided workflow; Main main-branch deploy and Logic manual dispatch differ, non-main refs do not publish. For commercial SaaS, use an appropriate licensed static hosting service (Pages restricts commercial SaaS hosting; see [GitHub terms](https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features)). A static build does not create Supabase tables, deploy Edge functions or run Python.

Deploy reviewed dependencies in order: verified backup → only missing SQL → separately named compatible Edge gateways → reviewed frontend. Worker need not be replaced when unchanged; verify /health. Do not enable paid resources/optional scheduled triggers without approval. Keep prior frontend source/deployment and tested database recovery separately; don't blindly roll back SQL.

### E. Acceptance and release facts

- Current Main source checkpoint: `da45c56a295dabebdb6333082f0a373ae3162eb6`; deployed product merge `0cbe7dc773563c3728cdc7352eb19cdbe3e2dd02` (Main Pages run 51986513865).
- Current Logic source checkpoint: `fa58e668210a1c912a59098c0df291ece2571778`; deployed product merge `e68b8168c4710dc93b8e5caa57752b344b44b5d3` (Logic Pages run 51986945622).
- Both exact V8 product deployments and CI passed; Main 180 frontend test passes and Logic 197 passes (one optional PDF test skipped each), shared SQL migration/ACL, engines, fixtures and browser checks verified. Actual root/static assets and rendered desktop/mobile login screens verified; hosted rollback-only synthetic safeguards passed; 53 old tables' data/ACL/RLS preserved. No real school timetable generated or published as part of deployment verification.
- For your own rehosting run `npm --prefix apps/web run test`, production build, pinned `tests/db` dependencies and provided test instructions; Main Python unit/integration, Logic native gateway/solver tests and Chromium E2E. CI workflows and [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md) provide exact results. Test a fictional two-branch organisation and restricted roles, room archive/restore, capacity/combined classes, leave and travel, Generate Next Week, missing target/review, stale revision, draft publication, signed-out links/QR, real print and restore recovery. Test real authenticated generation/publication and optional Cron/push with authorisation before depending on them; these remain unverified for actual Momentum records.

**Version rule:** Preserve the last tested state, use new additive migrations for later changes, and never invent setup data or bypass hard scheduling/security constraints.
