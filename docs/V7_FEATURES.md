# ChronoPlan V7.0 Ultra — Academic Automation Edition

This is the separate V7 source release. Both editions contain the same new academic workflows and database migrations. No student login, account or enrollment system is included: the existing published batch and master links stay accessible without login. QR codes are generated locally from enabled links. Published snapshots remain immutable.

## What changed

| Module | Working V7 behavior |
|---|---|
| Multi-stage generation | Select a current draft, branches and up to three passes. Each stage is a durable generation job containing full shared-resource context and all prior proposed sessions. A correlation UUID rejects accidentally adopted concurrent jobs. Review explicit missing targets, validate the combined additions against PostgreSQL and apply once as an undoable draft edit. No auto-publish. |
| Prepare next week | Atomically create the Monday-start draft only if no nonarchived version exists. Existing automatic weekly scheduling and reviewed leave-repair remain. |
| Operating rules | Manager bulk weekdays and class limits, weekly offs/workload/breaks, branch hours and generation slot rules. Rollback-only preview checks affected timetable versions; require fresh matching preview and explicit impact confirmation; write actual scheduling constraints with audit. |
| Exams | Normalized multi-batch, multiple invigilator/room draft exam sessions, review preview, capacity/conflict/lock protections, branch/day filters, exam and invigilation CSV/print. |
| Staff requests | Linked teachers request availability and timetable changes. Managers review; approval of availability creates real scheduling restrictions; accepted change requests require deliberate scheduling follow-up. Owner assigns/revokes branch manager scope. |
| Branch desk | Assigned-branch published schedules and safe teacher/classroom/batch directories; branch-specific review requests. No broad master or draft editing access. |
| Finder & daily reports | Screen teacher/classroom candidates with date, subject, batch, capacity, travel, overlap and workload; authoritative draft validation/explicit apply. Daily actual versus scheduled class status, cancellation reports, date/branch/status and CSV/print. |
| Version comparison | Compare exact saved versions, show added/removed/changed classes, clone a prior published/archived version into a new validated draft. |
| Backup | Owner-only redacted JSON logical archive, preview and recover one schedule into a new validated draft, optional database Cron daily/weekly snapshots, three bounded copies, private download, optional off-project backup script. |
| Export designer & QR | Filter explicit saved version and resource scope; adjustable print/PDF layout (A3/A4 portrait/landscape, typography, colours, legend, footer) and genuinely editable XLSX; local QR for enabled batch/master public URLs. |
| Language | English/Hindi toggle for core workspace navigation, staged generation, examination planner and principal published/teacher portal controls. Existing master data names are not translated; not every inherited form/error or new admin control is translated yet. |
| Existing V6 | Timetable Studio, teacher/student portals, bulk/touch edit and history, imports, approved-leave repair, optional push notifications/reminders, reception board, templates, approval and publication retained. |

## Important boundaries

- The exam planner reserves resources through the ordinary transactional draft validation. It is manual, not a global examination optimiser or per-room invigilator/seating assignment system. No separate exam metadata/instructions store has been invented.
- Branch managers have scoped read and change-request access, not unrestricted writes. Requests do not silently cancel or modify a published timetable. Complete academic workflow remains manager-reviewed.
- Automatic academic backup is off until explicitly enabled and the project administrator configures Supabase Cron. Its copies share the database; it is **not** complete disaster recovery. Auth, storage, credentials and master reconstruction require a separately tested backup/recovery procedure. No public backup storage.
- Reports distinguish scheduled and class status confirmed by staff; no biometric attendance, payroll, student account or unrelated academic integration.
- A partial schedule is not mathematical proof of infeasibility. Never relax a hard constraint automatically or publish without review.
- Hosted V7 deployment and actual Momentum data, device push, physical PDF print and backup/recovery are not verified by local code tests. Follow the test guide before switching an existing deployment.

## User workflow

1. Owner signs in and verifies master data and branch manager access. Existing V6 published schedules need not be recreated.
2. In **Scheduling rules** preview and confirm actual days/times/workloads. In **Staff requests**, review any availability or change requests. In **Examination planner**, save reviewed exam blocks in the intended draft.
3. In **Multi-stage generation**, create next week's draft or choose an editable one, select branches and passes, start search and keep the page open. Review stage results and missing lectures; **Validate combined proposal** and **Apply to draft**. Interrupted durable jobs can be inspected in Timetable Studio; no partially processed plan is auto-saved to the timetable.
4. Fine-tune with **Free-slot finder**, Studio and Academic operations. Revalidate, approve and publish. Share batch link/QR through Settings; students open it without login. Staff use their linked dashboard or branch desk.
5. Review daily reports, compare versions and export via the designer. Owner downloads private backups and optionally configures recurring same-project snapshots.

See the focused module guides in the docs directory for actual controls, security and limitations.
