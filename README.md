# ChronoPlan V7.0 Ultra — Main Edition (Python + OR-Tools CP-SAT)

Independent timetable and academic scheduling for Indian coaching institutes and schools. Uses the existing independent Python/OR-Tools scheduling service and durable authenticated Supabase Edge gateway. The solver implementation is retained; the shared staged controller orchestrates branch jobs.

**Begin with [START-HERE.md](START-HERE.md).** Both editions use the same Supabase schema, academic UI and public batch timetable workflow. Student access needs no student login.

- [V7 features and operator workflow](docs/V7_FEATURES.md)
- [Deployment and safe upgrade instructions](docs/V7_DEPLOYMENT.md)
- [Current tests / remaining checks](docs/V7_TEST_RESULTS.md)
- [Development progress](PROJECT_PROGRESS.md)
- [Administrator guide](docs/ADMIN_GUIDE.md) and [teacher guide](docs/TEACHER_GUIDE.md)
- Focused docs for rules, examinations, staff requests, reports, backup/history and export designer.

No integrations with TeachPlan, GenWork or external AI models. Existing V6 live deployments are untouched. This archive is a local tested release candidate, not a production certification.

## Customization update candidate

See [operator guide](docs/V7_CUSTOMIZATION_USER_GUIDE.md), [deployment checklist](docs/V7_CUSTOMIZATION_DEPLOYMENT.md) and [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md). The live V7 release remains unchanged until this candidate is staged and explicitly deployed.
