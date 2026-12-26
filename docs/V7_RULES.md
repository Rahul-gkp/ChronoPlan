# V7 Operating rules (both scheduling editions)

**Purpose:** make recurring operating constraints easier to configure in bulk, without creating a disconnected rule record that the scheduler never reads. The V7 rule builder updates the existing organisation-specific master data used by Python/OR-Tools in the main edition, TypeScript in Logic Edition, and PostgreSQL's final validation.

## Manager workflow

1. Sign in as an organisation owner or academic manager and open **Operating rules**.
2. Choose one rule type:
   - **Batch operating rules:** days when a batch can have classes and its maximum daily class count. Filter by branch/course.
   - **Teacher workload & weekly offs:** recurring weekly offs, maximum daily/weekly lecture count, maximum daily teaching minutes, maximum consecutive lectures and required minimum break. This is global for each selected teacher, including all existing branch assignments.
   - **Branch operating hours:** actual earliest and latest allowed time for any scheduled session at that branch.
   - **Generation slot rules:** update candidate slot days and the start/end of existing variable-duration flexible slots. These constrain automatic generation, not otherwise valid manual periods within branch hours.
3. Search/select existing records. The selection list explicitly shows hidden selections from previous filters; a rule can update 1–100 records at a time. Unselected master records are unchanged. Enter only fields you want to change.
4. Choose **Preview rule changes**. Review exact old/new values, and current/future timetable conflict counts. The server calculates a real proposed database configuration inside a rollback-only preview transaction. It does **not** save the changes and never modifies a timetable or publication.
5. If new findings or unusable slots are present, resolve or explicitly acknowledge the review requirement. The preview checks up to 20 affected current/future non-archived versions and reports if additional versions were not checked. Historical timetables are excluded from this preview scope. All subsequent normal draft/save/review/publication validation remains active.
6. Choose **Apply reviewed rule changes**. If the rule, target records, relevant timetable version or detected impact changed since preview, apply is rejected; generate a fresh preview. Every successful apply creates one organisation-scoped audit event `operating_rule_applied`.
7. Review conflict results in Timetable Studio, rerun automatic generation against the new settings, and create an approved revision if an existing published timetable requires changes. Published schedules are **never silently rewritten**.

### Important details

- Weekdays are Monday (1) to Sunday (7). Choosing a day pattern **replaces** the existing pattern. Teacher weekly offs can be cleared by choosing the change checkbox and leaving all days clear; batches and slots require at least one day.
- Use Teacher Availability/Leaves and Academic Calendar for date-specific restrictions and holidays. This builder does not claim to implement an arbitrary Boolean rule language or all future date-specific exception types.
- Branch hours and teacher/batch constraints are hard rules already enforced by both schedulers and `cp_validate_version`. Slot windows determine generation candidates; if a slot falls outside branch operating hours, the preview explicitly warns about it (manual scheduling is not falsely marked invalid simply because its time is not an existing slot).
- The UI shows the impact of the proposed configuration on existing current/future non-archived versions, evaluated against current master data. It does not edit their session rows. A published snapshot might conflict with newly changed rules and therefore need a manager-approved new draft/revision.
- Preview/apply serializes through the existing organisation write lock. Direct master data changes, schedule edits, and reviewed apply are checked for stale preview as far as the exact targets and reviewed results are concerned.
- Existing authorised managers can continue editing individual master records; this wizard adds transactional preview/review/audit for bulk rule edits.

## Deployment

Apply non-destructive migration `026_v7_rules.sql` after all V6 migrations, before deploying the new UI. Test in a fresh dedicated Supabase project. Only the reviewed manager RPC is granted to authenticated callers; role and organisation checks happen inside it. Anonymous and non-managers cannot preview/apply, and private projection helpers are not executable by browser roles.

Run the isolated checks from project root (Node 22+):

```
npm --prefix tests/db ci
node tests/db/v7-rules.test.mjs
npm --prefix apps/web ci
npm --prefix apps/web run test -- src/v7Rules.test.ts
```

No hosted SQL execution or real institution records are required for the tests.

Local verification on Node 24.24.0: all 10 PostgreSQL/PGlite assertions and all 6 Vitest rule-helper tests passed. Hosted Supabase and real browser use still require the staging acceptance check.
