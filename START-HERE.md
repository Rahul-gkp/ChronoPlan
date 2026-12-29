# GitHub V9 release branch

This branch contains the reviewed V9 source, not the bundled portable build. Live V8 remains unchanged. Run `npm --prefix apps/web ci` and `npm --prefix apps/web run build` before launching the standalone test lab from this checkout. V9 test evidence below reflects the local release package; production migration/deployment was not performed.

---

# V9.0 Academic Autopilot — start here

Read [V9 Academic Autopilot](docs/V9_ACADEMIC_AUTOPILOT.md) for the new workflows, including a no-login local fictional Test Timetable Lab. Read [V9-VERIFICATION.md](V9-VERIFICATION.md) for the test status. The V8 instructions below are historical baseline references. Do not deploy the V9 frontend against production until additive migration 040 and its staging checks have been approved.

---

# Start here — ChronoPlan V8.0 Ultra: Main Edition (Python + OR-Tools CP-SAT)

**[V8 is live](https://rahul-gkp.github.io/ChronoPlan/).** For a fresh installation or future changes, follow this guide and use separate staging data. The existing project already has migrations 035–039; do not rerun them.

## V8 setup

1. Read [V8 Smart Scheduler guide](docs/V8_SMART_SCHEDULER.md), then use an independent Supabase test project or a reviewed schema-only clone. Do not test new features on real schedules.
2. The existing shared live project already has migrations 035–039. Do not rerun them. Fresh projects apply every present numbered migration once. Both repositories contain identical common database migrations.
3. The Main gateway is `scheduler-proxy`; the separate native gateway is `logic-scheduler-proxy`. Never replace the Main gateway with Logic, never change Main's URL or existing Auth redirect entries, and never run two weekly engines on the same organisation/week. A fresh Logic installation needs the isolated endpoint and 035 for shared-mode V8 automation.
4. Configure only your own public Vite project URL and anon/publishable key in `apps/web/.env.local`; server credentials remain server-only. For shared-mode Logic use `VITE_SCHEDULER_FUNCTION=logic-scheduler-proxy`.
5. Run `npm --prefix apps/web ci`, then `npm --prefix apps/web run dev` or `npm --prefix apps/web run build`. Run the verification workflow and the fixture-only tests.
6. Test room setup, next-week generation, manager review, one-engine scheduled draft generation and publishing with fictional records. Cron remains disabled until a separately reviewed configuration is applied. Never assume the app or a draft is ready based only on a solver success status.

Retained V7 documentation: [features](docs/V7_FEATURES.md), [administrator guide](docs/ADMIN_GUIDE.md), [teacher guide](docs/TEACHER_GUIDE.md), [customization guide](docs/V7_CUSTOMIZATION_USER_GUIDE.md), and [development progress](PROJECT_PROGRESS.md).
