# ChronoPlan V8.0 Ultra — Main Edition (Python + OR-Tools CP-SAT)

**Smart Auto Scheduler release branch; not deployed.** The [live V7 site](https://rahul-gkp.github.io/ChronoPlan/) remains unchanged. This branch adds a simplified next-week generator, branch/building classroom management, and review-only scheduled weekly drafts. [See the V8 operator and deployment guide](docs/V8_SMART_SCHEDULER.md) before enabling automation.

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

No integrations with TeachPlan, GenWork or external AI models. The live V7 deployment remains untouched. This branch is a release candidate, not a production certification.

## Retained V7 customization documentation

See [operator guide](docs/V7_CUSTOMIZATION_USER_GUIDE.md), [deployment checklist](docs/V7_CUSTOMIZATION_DEPLOYMENT.md) and [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md). These guides describe the earlier V7 customization release; use the V8 guide above for the new candidate.
