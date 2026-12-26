# ChronoPlan V7 — quick timetable approval

Apply ordered migration `034_v7_easy_publish.sql` after the existing V7 migrations, then deploy the updated frontend to a disposable staging project. This feature does not create or publish any live timetable during development.

## Owner or academic manager: two clicks

1. Open **Timetable Studio**, choose the correct saved version and week, then select **Review & publish** on the visible approval card (above planning controls). The dialog opens in read-only mode and automatically asks the server to validate the current version. It displays total planned/active/cancelled sessions, all branch coverage including omitted previously published branches, and whether this publication would replace a previous published week.
2. Once the server preview is clean, explicitly choose **Approve & publish timetable** (from draft or under review) or **Publish timetable** (from approved). The whole week is published only after this confirmation; opening/closing the review makes no writes.

The publication applies to the entire organisation's selected week, not the current branch, batch or day filter. Decreases in branch session counts are highlighted. Public batch links/teacher views will reflect the publication according to existing sharing rules. Conflict-free validation is not a guarantee of weekly lesson target fulfillment; review target coverage separately. The quick path refuses an accidental blank draft; the existing individual stage controls remain available for an intentionally empty week.

## Operator

The visible card provides **Send for approval** on an editable draft, invoking the ordinary validated Submit for review RPC. It does not approve or publish. A manager must finish the timetable. The original individual lifecycle controls (Submit for review, Approve, Publish, Return to draft) under Manage remain available to authorized roles.

## Safety

- The preview and quick publication RPCs require an owner or academic manager on the server.
- Exact timetable ID and revision, and the currently published version ID/revision if any, are checked under the organisation write lock. If another user changes the draft or current publication, recheck before confirming.
- The single commit RPC calls the existing review, approve and publish functions inside one transaction. Their validation, revision bumps, approval permissions, snapshots, reservations, archival, audit and notification behavior are preserved. A final transition failure rolls back earlier transitions and replacement archival; no partial approval occurs.
- Existing published/archived versions remain immutable. Teacher/student access stays as before; no account or public-link creation is involved.
- If a network interruption prevents the browser confirming a result, reload the workspace before trying again. The exact revision and previous publication guard prevent duplicate or unexpected publication.

## Verification

`node tests/db/v7-easy-publish.test.mjs` runs the real PGlite migration and synthetic database workflows, including role denial, stale revisions, conflict-after-preview revalidation, final-stage failure rollback, immutable replacement, all remaining stage combinations and blank-draft guards.

`npm --prefix apps/web run test -- ReviewPublishDialog Studio.test` covers role-sensitive rendering, initial disabled confirmation and revision/coverage request checks.

`CHROMIUM_PATH=/path/to/chromium node tests/e2e/v7-easy-publish-mocked.cjs` exercises a mobile Studio through strictly mocked Supabase transport; the browser is never connected to real data. Actual hosted end-to-end acceptance must still be separately performed on a disposable project before rollout.
