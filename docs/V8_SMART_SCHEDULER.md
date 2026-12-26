# ChronoPlan V8.0 Ultra — Smart Auto Scheduler

**V8 is live on both editions.** Reviewed migrations 036–039 are present in the existing shared Supabase project, separately named gateways are active, and actual deployed assets were verified. Existing academic rows and permissions were preserved; no room data was seeded, no scheduling Cron was enabled, and no real timetable publication was attempted. For future upgrades use a new release branch and verify staging before deployment.

## 1. Configure rooms by branch and building

- Open **Master Data → Classrooms**, and use **Set up a room range**. Choose Head Office, enter its actual building name, keep the default first/last room numbers 1 and 12, and supply a distinct code prefix (for example HO-A-) if appropriate. Preview and confirm. This is an optional setup utility, not hard-coded institute data.
- For Khajanchi, choose that branch and enter the real building name, first and last room numbers and appropriate distinct prefix. Create further ranges for other buildings. Codes are unique per branch; room names can repeat across buildings when code prefixes differ.
- Set seating capacity only after verifying it. Leaving capacity blank creates archived rooms with capacity unknown, NOT schedulable. Edit each capacity and restore the room once verified. Existing rooms matched by code or name are retained and never overwritten by bulk setup.
- To increase a building's room count, use an additional range or add the individual room. To decrease it, archive a classroom rather than deleting it, preserving history and publication records. Assign existing rooms to a building through the edit form; a referenced room cannot be silently moved to another branch.
- Verify current batch strengths, all required room capacities, combined-batch capacities and active branch room lists. Only then turn on required room allocation in Settings. Unknown capacities and branches without adequate rooms must be resolved first.
- Room identities stay separate by UUID. A building is a display/grouping label, not a new constraint for inter-building travel. Existing branch travel, capacity, maintenance/calendar blocks and no-double-booking constraints still apply. Old published snapshots are not regenerated.

## 2. Generate Next Week

1. In Master Data configure verified teacher-subject/batch/branch eligibility, subject-wise weekly lecture targets and durations, active session types, time slots, operating days, availability, leaves, weekly offs, workloads, batch strengths and travel times. Add current examinations/closures/calendar blockers before generating.
2. Open Overview and click **Generate Next Week**. The controller uses the organisation timezone to select the coming Monday–Sunday. It uses all current active branches, checks inputs and existing work, and prepares a draft only if feasible setup exists and no other nonarchived version already covers the week.
3. If automatic classroom allocation is off, explicitly choose whether to continue without it or configure the actual rooms first. An unverified required lecture is shown as missing, never invented or force-scheduled.
4. The worker uses the previous published week's pattern as a soft preference, not a blind clone. It fills eligible missing sessions, leaves existing manually edited and locked sessions untouched, and respects current constraints. Existing examinations and calendar blockers are protected; old examination entries are not blindly copied to the next week.
5. Main runs the existing OR-Tools CP-SAT worker; Logic uses the native Supabase search with a bounded budget. The staged controller combines branch proposals, validates the whole draft on the server and applies successful additions in one revision-guarded edit. A concurrent edit or conflicting result is rejected. Logic is not guaranteed to find an optimum; either edition may leave lecture targets unmet.
6. If a draft already exists, review and fill only missing lectures; another active job or multiple versions prevents automatic selection. To recover an interrupted job, open Studio, inspect its state, and cancel or resume it before retrying. A published week is never overwritten by generation.

## 3. Review, approve and publish

The next-week review contains coverage and missing-lecture reasons, conflict findings, workload and planned hours, room allocation by building, locked sessions, actual saved entries, and exact weekly-pattern comparison to the prior published week. Counts are scheduled plans, not teacher attendance.

Managers can open the exact draft in Studio, lock or edit classes and review/repair only problem slots. An operator can submit for approval; a manager must explicitly review and approve/publish the validated whole week using the existing two-step flow. Missing targets require acknowledgement in the V8 review; critical conflicts block normal publication. No generator or scheduled runner automatically publishes.

Public student and teacher access remains the same. Both editions share one academic database when configured for coexistence, so a published revision or manual timetable edit appears in both sites.

### Fix missing subject mappings without leaving Studio

The session editor displays teacher and batch eligibility, missing mappings, branch scope, weekly offs and current unavailable periods before saving. A manager can explicitly review a missing subject link for the selected active batch(es) and confirm the exact mapping; operators cannot grant eligibility. All remaining teacher/room/availability constraints still pass through the server validator. Nothing is inferred from codes, granted automatically, or saved as a timetable until the operator clicks Save session. Server validation failures remain visible in the editor with a refresh option.

## 4. Optional scheduled generation

See [V8 weekly automation guide](V8_WEEKLY_AUTOMATION.md). A manager selects exactly one engine per organisation, weekday, local time and trigger timezone. Saving a schedule does not create a hosted Cron job. Optional server Cron dispatch must be explicitly configured after deployment.

The scheduler atomically claims at most one run per organisation/week regardless of engine, skips existing timetables rather than overwrite, applies a valid result only to an unchanged empty draft, notifies owners/academic managers in-app, and never publishes. Worker failures or stale master data remain visible for review. Disabling weekly automation stops future runs; cancel a queued run separately. V8 weekly enablement replaces that organisation's legacy V7 weekly trigger, without deleting its history or leave proposals.

## 5. Safe upgrade

- On the existing shared project, 035 and 036–039 are already applied. Do not rerun them. For an older V7 installation, inspect recorded migrations before applying only the missing files once in sequence. Both V8 repos contain identical common migration files. New independent projects apply all included SQL files in numeric order; 035 provides separate native job storage.
- `036_v8_building_rooms.sql`: building column, scoped room range preview/apply and verified room policy guard; historical records retained.
- `037_v8_weekly_automation.sql`: optional per-organisation engine choice, durable due-run ledger, manager review notifications, dedup and worker guards. Disabled by default; no scheduled Cron registration.
- `038_v8_weekly_context.sql`: editor-scoped read-only next-week planning snapshot. It uses current master records and previous published entries to avoid relying on truncated browser query pages.
- `039_v8_session_eligibility.sql`: manager-only exact missing batch-subject linkage RPC, no automatic eligibility or weakened session constraints.
- Keep Main's endpoint **scheduler-proxy** (Python service bridge). Use Logic's separate **logic-scheduler-proxy** (native). For standalone fresh Logic, use this isolated endpoint for V8 and build with `VITE_SCHEDULER_FUNCTION=logic-scheduler-proxy`; the old standalone native scheduler-proxy remains for V7 manual compatibility only. Never deploy over Main with Logic code.
- Preserve current auth URL configuration, tenant permissions, existing published data and credentials. Do not expose server keys to frontend builds or repo files. Configure optional Cron only after successfully testing both gateway versions and the database migration in isolated staging.
- After explicit owner approval, deploy in dependency order: reviewed database migration, updated named gateway(s), then frontend releases. Existing Main branch auto-deploy and Logic manual Pages publish rules differ; Pages jobs are blocked on non-main refs. A non-main branch push is not a deployment.
- Test on a dedicated fictional organisation: Head Office range 1–12, separate Khajanchi rooms, room capacity and combined blocks, teacher leave and workload, one-click generation, review and explicit publish, same-week cross-engine dedup, stale edit protection and tenant isolation. Full real data/hosted cron/real account acceptance remains unverified until explicitly staged.

Historical V7 features, custom branding, teacher login, six timetable views, exports, public links, examination planning and backups remain available.
