# GitHub V9 release branch

This branch contains the reviewed V9 source, not the bundled portable build. Live V8 remains unchanged. Run `npm --prefix apps/web ci` and `npm --prefix apps/web run build` before launching the standalone test lab from this checkout. V9 test evidence below reflects the local release package; production migration/deployment was not performed.

---

# V9 Academic Autopilot additions

- Isolated Test Timetable Lab: fictional edit/generate/validate/reset/export, no credentials or writes.
- Combined two-PDF import: reviewable weekday/date proposals, exact verified master suggestions, grouped missing-time corrections, reusable mapping. Uncertain cells remain unchecked.
- Autopilot setup: manager readiness, additive independent eligibility sets, reviewed historical targets and confirmed counts.
- Reviewed recurring-only templates and optional prior/template placement preferences; no exam reuse or publication without explicit review.
- Same-session teacher/student timetable change highlights.
- Existing V8 capabilities below are retained. Actual V9 verification is in V9-VERIFICATION.md; live V8 is not a V9 deployment.

---

# ChronoPlan V8.0 Ultra — Complete Feature Inventory

**Smart Auto Scheduler | Main and Logic Editions | release: December 2026**

This inventory covers the actual V8 software and its retained V5–V7 workflows. It is not a promise that every item in the original 46-section product concept is implemented. [USER_GUIDE.md](USER_GUIDE.md) gives step-by-step operating instructions. Menus and role permissions are drawn from the reviewed V8 code.

**Status key:** ✓ Included = functional software workflow (requires real setup/data/account where relevant); ⚙ Optional/configuration = implemented but must be configured separately; ◐ Limited = working scoped functionality, missing broader capability; — Not included = additional work, intentionally excluded, or not verified.

## Editions and live status

| Area | Main Edition | Logic Edition |
|---|---|---|
| Website | [Open Main](https://rahul-gkp.github.io/ChronoPlan/) | [Open Logic](https://rahul-gkp.github.io/ChronoPlan-Logic/) |
| Repository | [ChronoPlan](https://github.com/Rahul-gkp/ChronoPlan) | [ChronoPlan-Logic](https://github.com/Rahul-gkp/ChronoPlan-Logic) |
| Scheduling engine | Python/FastAPI + Google OR-Tools CP-SAT; trusted HTTPS worker required. | Supabase-native TypeScript bounded deterministic search; no Python/Railway hosting. |
| V8 gateway | scheduler-proxy | logic-scheduler-proxy |
| Academic data | Same current shared ChronoPlan Supabase database. | Same current shared ChronoPlan Supabase database. |
| Job queues | Separate Main durable jobs. | Separate native durable jobs and scoped RPCs. |
| Optimisation | CP-SAT constraint solver can return feasible, partial or other actual statuses; not every problem can be solved within budget. | Native search can return a validated feasible partial result; no guarantee of global optimum. |
| Core academic interface | Shared V8 functions. | Shared V8 functions. |

V8 retains prior modules and adds room/building controls, guided one-click generation, independent engine-safe weekly automation and session eligibility setup. Both deployments were verified active. Actual authorised Momentum generation/publication, hosted optional Cron, physical printer and real-device acceptance remain to be tested.

## 1. Workspace, appearance and administration

| Feature | Status | Where / notes |
|---|---|---|
| Independent multi-tenant app, first-organisation creation, organisation picker | ✓ | Email Auth/own workspace; separate academic data, no automatic demonstration records. |
| Email/password sign in and recovery | ✓ | Supabase Auth; confirmation/redirect/SMTP settings as applicable. |
| Simple teacher login ID and strong generated password | ✓ | Owner → Members & roles; linked teacher, securely provisioned with Supabase Auth. Replace/revoke; no email/OTP required for this managed route. |
| Email teacher invitations and manual account-ID linking | ✓ | Owner issues verified invitation with expiry; teacher signs in and joins; no auto mail sent by feature. |
| Role-based access | ✓ | Owner, academic manager, timetable operator, linked teacher; branch manager restricted by assignments. |
| Scoped branch workspace | ✓ | View/request only; published classes and safe resource directory limited to assigned branches. No unrestricted branch editing. |
| Viewer and other roles | ◐ | Restricted workspace; no general viewer data access dashboard or superadmin subscription console. |
| Member assignment/removal; teacher credential replacement and revocation | ✓ | Owner; historical user-linked requests/history not automatically transferred to a new identity. |
| Tenant branding | ✓ | Settings → Branding & appearance; app name, validated raster logo and contrast-checked colour. |
| Live overview clock and themed campus illustration | ✓ | Local time and approximate day-phase; not astronomical forecast. |
| Responsive desktop sidebar, mobile bottom navigation, More, dark/light, command palette | ✓ | Page navigation, responsive cards and tables. |
| English/Hindi UI | ◐ | Core navigation, selected scheduling/exam/portal controls; not universal translation. |
| Global search | ◐ | Page command palette and per-module search/filter; not universal indexed search across all records. |

## 2. Directory and constraints

| Feature | Status | Where / notes |
|---|---|---|
| Branches and branch directional travel | ✓ | Master data; hours, codes, active status; separate directional intervals. |
| Teachers, codes, aliases, optional contacts | ✓ | Verified teacher record with subject/batch/branch assignments, weekly offs, workload/break limits and substitution status. |
| Subjects and courses | ✓ | Configurable directory. No inferred subject from a code. |
| Batches | ✓ | Branch/course, size, operating days, daily class limit, assigned subjects. |
| Active/search/archive/restore teachers, batches, subjects and classrooms | ✓ | Preserves timetable/history references; archived resources not valid new assignments. |
| Room master, capacity and room policy | ✓ | Real room names/codes/branches/verified seats; room requirement setting guarded by readiness. |
| V8 building-aware room directory | ✓ | Filter/group by branch and building, distinct codes within branch, individual edits, historical snapshots retained. Building label is not separate inter-building travel solver. |
| V8 room range preview and setup | ✓ | Head Office 1–12 is editable default; choose actual branch/building and actual prefix/range. Existing matches retained. Blank capacity creates archived rooms until verified. Khajanchi separate, no guessed counts. |
| Flexible time slots and varying lecture durations | ✓ | Branch, start, end, days; actual timestamp overlap checks. |
| Configurable session types and colours | ✓ | Teacher/room/batch/blocks resources/workload/student-visible flags; regular/exams/extra/doubt/special types. |
| Teacher availability, weekly offs and leave | ✓ | Date-specific restriction/preference, optional branch, manager approved leave, workload/breaks/operating-day constraints. |
| Lecture requirements | ✓ | Weekly counts, durations, subject/branch, priority and required batch associations. |
| Combined batches | ✓ | One session with multiple batch associations and combined capacity; one combined requirement rather than independent duplicate classes. |
| Academic operating rules | ✓ | Manager bulk weekday/class limits, workload, offs/breaks, branch hours and generator slots, preview/apply/audit. |
| Academic calendar / holiday / maintenance | ✓ | Recorded blocking events with appropriate resource scopes; exams reserve assigned resources. |
| Advanced administrative master fields | ◐ | No complete academic-year/programme subscription machinery, room AV/equipment or universal recurring no-code exceptions/holiday solver for all requested variants. |

## 3. Timetable Studio and V8 intelligent scheduling

| Feature | Status | Where / notes |
|---|---|---|
| Daily academic planner and weekly timetable matrix | ✓ | Date/week/version selectors, chronological day cards, batch/resource views, branch/teacher/batch filters, teacher codes/names. |
| New/edit normalized class and manual scheduling | ✓ | Exact timestamps, session type, teacher(s), batch(es) and room(s), revision checks. |
| Drag/drop, touch move/resize and keyboard adjustment | ✓ | Review changes before committing. Locked and published records protected. |
| Multi-select / bulk edits, duplicate/clone functions | ✓ | Editable draft only, server preview/validation, atomic apply, explicit confirmed deletion. |
| Undo / redo and draft change history | ✓ | Bounded, revision-aware; cannot undo unrelated publication or overwrite another new revision. |
| Locks, block/exam preservation | ✓ | Both manual and generation paths enforce resource rules and lock protections. |
| V8 Session eligibility correction | ✓ | Inline missing batch-subject links; owner/manager only explicit confirmed verified mappings. Further subject/teacher/batch/branch/availability/room constraints preserved; clear server errors. |
| V8 one-click Generate Next Week | ✓ | Next Monday–Sunday in organisation timezone, readiness, current master/constraints, previous regular pattern preference, existing draft/lock/exam protection, duplicate-job guards and revision-guarded validated additions. |
| V8 manager review | ✓ | Coverage, missing targets/reasons, conflict findings, planned teacher workload, room/building allocation, locks and comparison to prior published week. Explicit incomplete-target review and manager publication. |
| V8 fill missing lectures and problem-slot repair | ✓ | Inspect existing draft and improve only intended coverage; no blind overwrite. |
| Advanced automatic scheduler and staged branch runs | ✓ | Actual engine for edition, full shared resources, up to three-stage passes, durable status/correlation, cancellation, review and validated result apply. |
| Alternatives / quality comparison | ✓ | Compare candidate components, targets and validation status; no false promise of optimal complete coverage. |
| Hard constraints and conflicts | ✓ | Teacher/batch/room timestamp overlap, availability/leave/off, eligibility, capacity, active resources, branch hours/days/travel, mandatory workload/breaks, exams/calendar blocks, current revision. Server validation and transaction-safe reservations protect committed plans. |
| Missing requirements and partial schedules | ✓ | Visible coverage and unplaced requirements, clear review; never silently relax rules. |
| Free-slot finder | ✓ | Locally screens candidate teachers/rooms and verifies precise class via server before explicitly adding to draft. Proposal one teacher/one room; multi-resource entries via Studio/exams. |
| Weekly templates and copy/revise plans | ✓ | Save/apply shifted sessions, archive, revalidate in new editable week. |
| V8 scheduled automatic weekly draft creation | ⚙ | One engine per org, weekday/time/timezone, claim once per week, skip existing timetable, durable run history, stale-input validation, targeted manager notification. Secure admin Cron required, OFF on current production at release. |
| Approved-leave repair automation proposal | ⚙ | Review-only workflow when existing dispatch setup enabled, validate and apply to draft. Never auto-adjust published class. |
| Extreme-scale solver/global guarantee | ◐ | No guarantee of all lectures assigned, arbitrary-minute universal search, automatic multi-room split, exhaustive exam optimisation or commercial load SLA. |

## 4. Academic operations and publications

| Feature | Status | Where / notes |
|---|---|---|
| Teacher leave requests and review | ✓ | Manager-approved availability update; not silent cancellation/publication. |
| Substitute teacher finder | ✓ | Eligibility/availability/workload/travel screening, exact draft validation and explicit apply. |
| Substitution management | ◐ | Actual finder/coverage and reviewed repair; not a full separate permanent substitution history/approval/SMS management suite. |
| Teacher availability and timetable change requests | ✓ | Teacher My requests, manager Staff requests, decision notes, history/withdrawal. Availability approvals create constraints; change approval means follow-up needed. |
| Branch-manager scope and requests | ✓ | View only assigned published branches, safe directories, upcoming-class requests. |
| Manual examinations and invigilation | ✓ | Exam session organiser with resource-blocking type, multiple batches/staff/rooms, preview/validate/apply/cancel, timetable and duty-list CSV/print. |
| Advanced examination optimiser/seating | — | No automatic global examination solver, individual seating map, per-room invigilator association or separate private exam instructions/numbering system. |
| Academic calendar events | ✓ | Calendar blocks and event data with appropriate resource scope. |
| Manager approval workflow | ✓ | Draft, under review, approved, published; operators can Send for approval; manager explicit Review & publish/Approve & publish. |
| Immutable published snapshots and versions | ✓ | Whole organisation week, previous publication replaced/archived only through normal lifecycle; draft revision created for later changes. |
| Scheduled / partial branch-specific publication | ◐ | Quick publication applies to entire selected week, NOT current branch filter. Draft automation does not automatically publish. |
| Version comparison and restore-to-new-draft | ✓ | Exact saved plan differences and validated manager clone/recovery; not a historical field-by-field audit of every master or actual class log. |

## 5. Teacher, student and reception experience

| Feature | Status | Where / notes |
|---|---|---|
| Teacher mobile-first personal portal | ✓ | Published own classes, day/week and date selection, current/next class, branch/batch/room, report status, leave/request history, print. |
| Teacher view of student-facing batch timetables | ✓ | Enabled public links with an actual published snapshot, not draft/hidden data. |
| Teacher requests & notifications | ✓ | Staff/leave decisions and class status reporting; no attendance inference. |
| Student batch timetable portal | ✓ | Login-free revocable unlisted token, week/date/day view, freshness, print; safe student-visible plan, no internal teacher contact/notes or draft data. |
| Public weekly master link | ✓ | Separate optional publication scope, revocable link, filter branch/batch and print; broader data disclosure requires manager authorisation. |
| QR for public batch and master links | ✓ | Locally generated enabled URLs; SVG download; no external QR service. |
| Public PIN/student account/enrolment | — | Not included; links are unlisted bearer tokens. |
| Branch reception live display | ✓ | Published student-visible current/upcoming classes, branch-scoped revocable URL, date/time, exams/cancelled classes and fullscreen refresh. |
| In-app notifications | ✓ | Scoped read state, lifecycle/availability/review and other actual supported events. |
| Optional web push reminders | ⚙ | VAPID/server dispatch + browser opt-in and permission; generic own published upcoming class only, best-effort. OFF until configured. |
| External WhatsApp / AiSensy / SMS / configurable notification integrations | — | Not included as a required or implemented external delivery workflow. |
| Installable PWA/app shell | ✓ | Static app shell, responsive interface and supported browser install. |
| Offline public batch snapshot | ◐ | Prior cached published batch data visibly stale while offline; recheck live access/updated time. No offline admin edits, private teacher cache or sync queue. Master/board fail closed if not verified. |

## 6. Import, export and analytics

| Feature | Status | Where / notes |
|---|---|---|
| Master CSV/XLSX import | ✓ | Templates, configurable mapping, preview, explicit row selection, invalid/duplicate review. |
| Normalized timetable rows / weekly matrix import | ✓ | Excel matrix/merged headers and explicit resource mapping; selected validated rows saved to editable draft. |
| Text PDF import and confidence/source review | ◐ | PDF.js text/grid extraction, candidate preview, source evidence and manual corrections. No perfect extraction or guaranteed OCR/scanned PDF; convert old .xls. |
| Import history / undo of arbitrary imports | ◐ | Review reports and atomic selected operations; not a universal versioned import rollback service. |
| Excel export | ✓ | Actual editable XLSX sheets, normalized session rows, matrix and optional branch sheets/legend. |
| Export designer | ✓ | Explicit version/scope, A3/A4 portrait/landscape, type/colour/name/code/label/title/footer/legend options, preview then browser PDF print or Excel. |
| PDF export | ✓ | Browser print / Save as PDF; verify preview/margins. No guaranteed original layout fidelity or arbitrary paper size. |
| Teacher workload reports | ✓ | Assigned/planned versus reported completed and cancelled sessions/hours; not payroll or attendance. |
| Classroom utilisation reports | ✓ | Occupied relative to configured branch operating hours, scope filters; interpret with actual closures separately. |
| Batch coverage / weekly requirements | ✓ | Weekly targets, matched sessions and missing requirements; plan metrics, not actual individual attendance. |
| Daily class reports | ✓ | Selected version/date/branch and reported status, scheduled vs confirmed distinction, CSV/print. |
| Reports and examination exports | ✓ | Scoped tables, filters and CSV/print; safe published student links remain separate. |
| Advanced commercial analytics | ◐ | Not complete monthly/annual/school-wide BI suite, all requested custom reports, benchmark/load certification. |

## 7. Data safety, deployment and maintenance

| Feature | Status | Where / notes |
|---|---|---|
| Tenant isolation and permissions | ✓ | RLS + explicit role/scoped RPCs, separate private and student-visible data, secure Auth; restricted roles not full editors. |
| Resource overlap, workload and transactional guards | ✓ | Existing reservations and validators, locks, optimistic revision/concurrency protection. |
| Audit trail | ✓ | Scoped write/publish/settings/rules/account changes recorded; not a full general-purpose audit-log/monitoring console in every role. |
| Version comparison / academic backups | ✓ | Owner redacted plan/master JSON download and same-organisation validated restore to new draft. |
| Automated academic snapshots | ⚙ | Owner enablement + separately authorised DB Cron; up to three bounded copies same project. Not complete disaster recovery. |
| Full disaster recovery | ◐ | Need separately managed DB/Auth/storage/secrets backup and restore practice; logical archive omits sensitive/operational state. |
| Migration and release workflow | ✓ | 30 ordered migration files through 039, tested shared schema, separate gateway names, environment examples, tests, lockfiles and GitHub CI/deployment instructions. |
| Main worker hosting | ⚙ | Docker/Python secure HTTPS worker or controlled local fallback; operating limits/cost depend on selected host. |
| Logic hosting | ✓ | Static website plus Supabase Auth/Postgres/Edge Functions; no external scheduler host or Python. Plan quotas still apply. |
| Multi-tenant SaaS commercial administration | ◐ | Tenant/role core exists; no full subscription-plan/billing/gateway/limits/platform superadmin/custom domain automation. |
| Biometrics, attendance payroll, unrelated software integration, external AI requirement | — | Deliberately absent; both editions standalone. No TeachPlan button or integration. |
| Production assurance | ◐ | Automated, synthetic and hosted rollback-only checks passed, both static deployments verified; real authorised-data generation, hosted Cron, physical device/print and recovery drills still needed. |

## 8. V8 release verification and migration record

- Main current guide/source checkpoint: `da45c56a295dabebdb6333082f0a373ae3162eb6`; reviewed product merge `0cbe7dc773563c3728cdc7352eb19cdbe3e2dd02`; [Main CI](https://github.com/Rahul-gkp/ChronoPlan/actions/runs/51986513911), [Main Pages](https://github.com/Rahul-gkp/ChronoPlan/actions/runs/51986513865).
- Logic current guide/source checkpoint: `fa58e668210a1c912a59098c0df291ece2571778`; reviewed product merge `e68b8168c4710dc93b8e5caa57752b344b44b5d3`; [Logic CI](https://github.com/Rahul-gkp/ChronoPlan-Logic/actions/runs/51986619042), [Logic Pages](https://github.com/Rahul-gkp/ChronoPlan-Logic/actions/runs/51986945622).
- Main 180 and Logic 197 frontend tests passed, one optional PDF skip per edition. Actual Main CP-SAT and Logic native SQL fixture solves/apply, shared migration 84 normal/89 hosted-style ACL checks, role/browser workflows passed; Python prior 34 unit + 6 integration. Hosted synthetic rollback fixture verified no persistent synthetic academic writes. 53 prior table row fingerprints/ACL/RLS remained unchanged. Exact live static assets and rendered login screens checked at 1440 and 390px. No real authenticated institution timetable generation or publication attempted for release validation.
- Shared current production has five latest files (`035_logic_shared_jobs.sql`, `036_v8_building_rooms.sql`, `037_v8_weekly_automation.sql`, `038_v8_weekly_context.sql`, `039_v8_session_eligibility.sql`) applied; **do not rerun** them. Fresh projects apply all 30 included migration files once in order. The current release does NOT contain migration 040.
- Optional weekly automated draft and push/backup Cron require separate configuration/authorisation; V8's newly introduced weekly Cron was not activated in production.

For every actual operating workflow, read [USER_GUIDE.md](USER_GUIDE.md). For maintainers, use [START-HERE.md](START-HERE.md) and [V8 Smart Scheduler guide](docs/V8_SMART_SCHEDULER.md) with [V8 weekly automation](docs/V8_WEEKLY_AUTOMATION.md), [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md), and focused prior module documentation in the ZIP. Older documents describe earlier milestones; the top V8 checkpoint takes precedence over historical release-status language.
