# GitHub V9 release branch

This branch contains the reviewed V9 source, not the bundled portable build. Live V8 remains unchanged. Run `npm --prefix apps/web ci` and `npm --prefix apps/web run build` before launching the standalone test lab from this checkout. V9 test evidence below reflects the local release package; production migration/deployment was not performed.

---

# V9.0 Academic Autopilot

This source checkpoint extends the verified V8 edition. Start with [V9 guide](docs/V9_ACADEMIC_AUTOPILOT.md), the isolated test lab, and [V9 verification](V9-VERIFICATION.md). No V9 production deployment is included.

---

# ChronoPlan V8.0 Ultra — Main Edition (Python + OR-Tools CP-SAT)

**Smart Auto Scheduler V8 is live:** [Open Main Edition](https://rahul-gkp.github.io/ChronoPlan/). Verified deployment uses reviewed migrations 036–039 and the existing shared database. [V8 operator guide](docs/V8_SMART_SCHEDULER.md) and [deployment checkpoint](PROJECT_PROGRESS.md) explain the next-week generator, branch/building rooms and optional review-only automation. No live Cron was enabled.

Independent timetable and academic scheduling for Indian coaching institutes and schools. Uses the existing independent Python/OR-Tools scheduling service and durable authenticated Supabase Edge gateway. The solver implementation is retained; the shared staged controller orchestrates branch jobs.

**Begin with [START-HERE.md](START-HERE.md).** Both editions use the same Supabase schema, academic UI and public batch timetable workflow. Student access needs no student login.

- [V8 Smart Auto Scheduler guide](docs/V8_SMART_SCHEDULER.md)
- [Optional weekly automation and deployment](docs/V8_WEEKLY_AUTOMATION.md)
- [V7 features and operator workflow](docs/V7_FEATURES.md)
- [Deployment and safe upgrade instructions](docs/V7_DEPLOYMENT.md)
- [Current tests / remaining checks](docs/V7_TEST_RESULTS.md)
- [Development progress](PROJECT_PROGRESS.md)
- [Administrator guide](docs/ADMIN_GUIDE.md) and [teacher guide](docs/TEACHER_GUIDE.md)
- Focused docs for rules, examinations, staff requests, reports, backup/history and export designer.

No integrations with TeachPlan, GenWork or external AI models. The V8 deployment is live. Real institution account and schedule acceptance remain to be verified.

## Retained V7 customization documentation

See [operator guide](docs/V7_CUSTOMIZATION_USER_GUIDE.md), [deployment checklist](docs/V7_CUSTOMIZATION_DEPLOYMENT.md) and [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md). These guides describe the earlier V7 customization release; use the V8 guide above for the new candidate.
