# Web push reminders, reception boards and teacher public links

Migration: `022_push_board_teacher_directory.sql`. Apply it to a dedicated
ChronoPlan database after 021 and the earlier migrations. It creates separate
private consent/queue tables and board link records without editing existing
published schedules or changing prior data. This feature is independent of the
Python scheduler and does not require AI services.

## Reception / kiosk board

1. A manager opens Organisation settings and enables a reception-board link
   for a branch. Open/copy the unlisted, branch-specific
   `board/<organisation-slug>/<random-token>` URL. Use the full URL including
   any GitHub Pages base path. Anyone with that bearer link can view the
   published branch board; do not share it outside the intended audience.
2. The board queries `cp_public_board(slug,token)` for **current and upcoming
   entries in that branch through the organisation's local day** from the
   immutable, student-visible, currently published version. It never reads a
   draft, a hidden session or another branch's entries. Teacher names are the
   public names captured at publication; personal email/mobile, internal
   session title and source notes are not returned. Room names are included
   only when public visibility allowed them at the time of publication.
3. A valid board can show no entries when no timetable has been published or
   no classes remain today. Use its full-screen control on the reception
   display. Reconnect and refresh to see changes.
4. Disable the token in Organisation settings to revoke access. Re-enabling
   creates a different token. Invalid, disabled and wrong-org links return
   the same unavailable response. The manager-only link list and audit log
   never expose another organisation's links.

## Teacher dashboard and batch schedules

A teacher must have a membership with role teacher **and a linked active teacher
record**. The private teacher portal remains the authoritative source for their
own published classes. `cp_teacher_public_links(o)` lists **only active
deliberately enabled public batch links with a currently-published snapshot**
inside their organisation. The chosen week is current if available, otherwise
the nearest future or latest past published week; the link opens the indicated
week. Archived versions, disabled links and unrelated organisations are not
returned. A manager must enable each public batch link explicitly.

## Web push reminders: deliberately disabled until configured

In-app notifications continue to function without these secrets. Browser push
is optional and requires HTTPS (or a supported localhost development origin),
a browser with Push API + service worker support, an explicit permission gesture
and backend setup. On iOS, Web Push generally requires installing the PWA on
the home screen. Browser permissions and network/provider availability cannot
be guaranteed by the application.

The first release delivers **upcoming published classes assigned to a linked
active teacher** only, not all in-app alerts, unpublished slots, student bearer
tokens, arbitrary WhatsApp/SMS or organisation-wide announcements. Each device
opts in separately for each organisation and chooses 5–60 minutes lead time
(default 15). Maximum 10 consenting devices per member per organisation.
The lock-screen message is generic (upcoming class and local start time);
personal names, contact information, internal notes and batch/subject details
do not appear in push payloads.

### 1. Prepare server secrets privately

Use one dedicated VAPID key pair for this installation. Generate it privately,
for example with the Web Push package CLI (do not copy the private key to the
frontend, a repo, or a shared chat):

```sh
npx web-push@3.6.7 generate-vapid-keys
openssl rand -hex 32
```

In Supabase Edge Function secrets, set:

| Secret name | Purpose |
|---|---|
| `CHRONOPLAN_PUSH_ENABLED` | `false` initially; `true` only when ready to dispatch |
| `CHRONOPLAN_VAPID_PUBLIC_KEY` | URL-safe unpadded public key from the same generated pair |
| `CHRONOPLAN_VAPID_PRIVATE_KEY` | Matching private key; never exposed to client |
| `CHRONOPLAN_VAPID_SUBJECT` | Real operator contact, e.g. `mailto:notifications@your-domain.example` |
| `CHRONOPLAN_PUSH_CRON_SECRET` | Independent random secret ≥32 characters, no whitespace; only cron calls know it |

Supabase provides `SUPABASE_URL`, `SUPABASE_ANON_KEY` and
`SUPABASE_SERVICE_ROLE_KEY` to the Edge runtime. Never add the service role key
or VAPID private key to a VITE variable or public GitHub Pages assets. Keep any
local secrets file outside the repository or in an already ignored private
file. Rotating the VAPID application-server key requires browsers to explicitly
unsubscribe/re-enrol because PushManager binds subscriptions to that key.

### 2. Deploy separate Edge Functions

After applying the migration, deploy from the project root:

```sh
supabase functions deploy push-config --project-ref YOUR_DEDICATED_PROJECT_REF --no-verify-jwt
supabase functions deploy push-dispatch --project-ref YOUR_DEDICATED_PROJECT_REF --no-verify-jwt
```

These functions intentionally perform their own request checks:

- `push-config` authenticates the caller's access token using Supabase Auth
  `getUser`; it returns only `{state, configured, publicKey}`, never private secrets. V6 verifies that the configured P-256 private key derives the advertised public key, and distinguishes disabled delivery, invalid credentials and a mismatched key pair. Older frontends remain compatible. `ready` verifies settings only, not cron or provider acceptance.
- `push-dispatch` allows **POST only** with an exact independent
  `X-Chronoplan-Dispatch-Secret` header; it uses a private service-role client
  and never accepts access tokens from public browsers as dispatch authority.
  Missing or disabled VAPID/cron configuration makes dispatch unavailable
  without claiming or delivering any reminders. Responses contain aggregate
  counts only; provider endpoints, keys and payload details are not logged.

Leave `CHRONOPLAN_PUSH_ENABLED=false` until all migration, tenant/ACL and
browser permission checks pass. No actual delivery was attempted by the local
fixtures. A matching real VAPID pair, actual supported browser and explicit
user opt-in are still required for an end-to-end staging delivery test.

### 3. Configure one-minute cron (optional; requires explicit deployment)

Enable Supabase Cron (`pg_cron`), `pg_net` and Vault on the dedicated
ChronoPlan project if available. Store the Edge base URL and the same cron
secret as private Vault secrets named `chronoplan_push_base_url` and
`chronoplan_push_cron_secret`. The base URL is
`https://YOUR_PROJECT_REF.supabase.co` without trailing slash. Prefer the
project's Vault secret-entry UI; do not paste real secret values into a shared
SQL console or publish them in a migration.

As database administrator, inspect first to avoid a duplicate scheduled job:

```sql
select jobid, jobname, schedule, active from cron.job
where jobname = 'chronoplan-push-dispatch';
```

Before scheduling, check that each required Vault name exists exactly once
without selecting its secret value. Check that untrusted API roles do not
have read privileges on the decrypted Vault view or pg_net request queue:

```sql
select name, count(*) from vault.secrets
where name in ('chronoplan_push_base_url','chronoplan_push_cron_secret')
group by name;

select r as role,
       has_table_privilege(r, 'vault.decrypted_secrets', 'SELECT') as can_read_vault,
       has_table_privilege(r, 'net.http_request_queue', 'SELECT') as can_read_pending_http
from (values ('anon'), ('authenticated')) roles(r);
```

The privilege checks should both be false for each untrusted role. pg_net
temporarily stores the decrypted secret header in its request queue. If the
checks reveal unexpected access, review inherited/explicit grants with the
database owner and restrict those sensitive objects before continuing; avoid
broad privilege changes to unrelated schemas. See the [Supabase scheduling
guide](https://supabase.com/docs/guides/functions/schedule-functions) for
this warning. Never share a query result containing actual headers.

If none exists and both Vault secrets are present, use the guarded job below.
It skips HTTP invocations entirely when credentials are missing or ambiguous,
or no active linked teacher has opted in. It does not enable delivery on its
own. This guard reduces idle Edge invocation usage, especially in a new
organisation with no consenting devices. A tenant with consenting teachers
can still invoke once a minute; account for your project's quotas.

```sql
select cron.schedule(
  'chronoplan-push-dispatch',
  '* * * * *',
  $job$
    with settings as materialized (
      select max(decrypted_secret) filter (
               where name = 'chronoplan_push_base_url') as base_url,
             max(decrypted_secret) filter (
               where name = 'chronoplan_push_cron_secret') as cron_secret
      from vault.decrypted_secrets
      where name in ('chronoplan_push_base_url','chronoplan_push_cron_secret')
      having count(*) filter (where name = 'chronoplan_push_base_url') = 1
         and count(*) filter (where name = 'chronoplan_push_cron_secret') = 1
    )
    select net.http_post(
      url := settings.base_url || '/functions/v1/push-dispatch',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'X-Chronoplan-Dispatch-Secret', settings.cron_secret
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 90000
    )
    from settings
    where settings.base_url ~ '^https://[a-z0-9]+[.]supabase[.]co$'
      and length(settings.cron_secret) between 32 and 256
      and settings.cron_secret !~ '[[:space:]]'
      and exists (
        select 1
        from public.push_consents c
        join public.organization_members m
          on m.organization_id = c.organization_id and m.user_id = c.user_id
         and m.role = 'teacher'
        join public.teacher_user_links l
          on l.organization_id = c.organization_id and l.user_id = c.user_id
        join public.teachers t
          on t.organization_id = l.organization_id and t.id = l.teacher_id
         and t.active
      );
  $job$
);
```

When an older job already exists, inspect and replace that one job through
the administrator's approved change workflow rather than creating another.
With the guard, a quiet installation does not call the Edge Function; its
cleanup and queue housekeeping resume when an eligible consent exists (with
no consents, the jobs cascade away). If a paused installation retains old
ineligible consents, review them and use the documented revocation workflow.

Cron submits the request asynchronously; check the Edge Function aggregate
results/logs rather than treating a pg_net request ID as delivery confirmation.
Equivalent private scheduling infrastructure can POST once per minute using
the same scoped header, without Supabase cron or a public client. Never
schedule this function from a user's browser.

Enable server delivery only when ready for an authorised test on one
consenting test teacher/device. A normal cron tick queues only upcoming,
assigned, published sessions whose start is within that device's lead
window. It then claims at most 20 due jobs, sends with four-way bounded
concurrency, checks fresh consent/publication immediately before delivery, and
stops retrying when the class starts. Expiry is capped at the actual start
or 15 minutes, whichever is sooner. Retry at most three claims; 404/410
removes the dead device's consents. No private-network/unknown hosts or redirects
are followed. SQL and the sender independently allowlist browser provider
HTTPS domains (Google FCM, Mozilla Autopush, Apple Web Push, Microsoft WNS).
An HTTP 2xx means accepted by provider, not guaranteed display on a phone.

### 4. End-to-end staging device checklist (requires separate authorization)

The setup above does **not** deliver a test by itself. Keep delivery disabled
until the owner approves an isolated staging fixture and one consenting
device. Use no real institution data and no real teacher contact details.

- With delivery disabled, sign in as a fictional linked active teacher. Open
  Notifications. Confirm the panel says delivery is paused, shows the
  browser permission/worker separately, and does not prompt or enrol
  automatically. The in-app inbox still works. Confirm an unauthenticated
  config request is rejected, wrong cron secret is forbidden and valid
  secret with delivery disabled returns unavailable without claiming jobs.
- Verify the consent and reminder tables are not directly readable by
  browser roles. Check the one cron job is active, and that its guarded
  query submits no HTTP request while no eligible consents exist.
- Configure the complete matching VAPID key pair and matching independent
  cron secret. Correct any invalid-key diagnostic; do not bypass it.
  The provider status says **Not verified here**, even after setup.
  Observe actual delivery separately. The panel never runs a test notification.
- For the authorized test only, publish a fictional teacher's scheduled
  class far enough ahead to complete setup (e.g. 10 minutes), with no other
  consenting accounts in the isolated project. Set `CHRONOPLAN_PUSH_ENABLED`
  true and enable the guarded cron. Open the production HTTPS frontend in a
  supported browser (on iOS use the installed Home Screen app).
- Click Enable class reminders, approve the browser permission, choose a
  lead within the class window, refresh and verify the linked device/key
  status. Close the tab while remaining signed in. Observe at most one
  generic upcoming-class notification containing local start time only,
  before the class. Verify clicking it opens the teacher timetable, not
  a public link or an unrelated account. Record provider acceptance
  separately from actual display. Do not capture endpoint or credential
  values in screenshots or reports.
- Verify a revoked device does not receive subsequent reminders: disable
  for the workspace, refresh, and schedule another fictional class; the
  private queue must not claim that device. Sign out and confirm current
  device detach. If testing key rotation, use a second throwaway key pair,
  observe the stale-key diagnostic before any enable attempt, then detach
  the device and re-enrol only if explicitly approved.
- For rollback, pause delivery and unschedule the one cron job. Revoke the
  test device and remove/archive fictional test records according to the
  staging plan. Do not automatically activate or send on the live
  organisation. A real provider acceptance/display result remains open
  until this checklist is actually completed.

Review aggregate queue counts without exporting private device details:

```sql
select state, count(*) from public.push_reminder_jobs group by state;
select count(*) as consenting_devices from public.push_consents;
select jobname, schedule, active from cron.job
where jobname = 'chronoplan-push-dispatch';
```

These are administrator diagnostics, not public RPCs. A `sent` row means
provider acceptance; it does not promise OS notification display.

### 5. Revoke, sign out and pause

Users can disable the current browser's consent for just one organisation.
Other consenting organisations on that same physical browser keep their own
settings; when none remain, the subscription can be unsubscribed in the browser.
Sign-out detaches the current physical endpoint from that account and its
organisation consents; deleting a membership cascades its consent. Provider
expiry also invalidates a device. The private queue has foreign keys to the
consents; revocation invalidates already-claimed jobs upon the next delivery
check. A provider request already in flight at revocation cannot be recalled.

To pause server-wide delivery, immediately set
`CHRONOPLAN_PUSH_ENABLED=false` and disable the one scheduled cron job:

```sql
select cron.unschedule(jobid)
from cron.job where jobname = 'chronoplan-push-dispatch';
```

Workers use a two-minute leased claim with `SKIP LOCKED`; due jobs are
unique by organisation/member/device/UTC start minute, including republished
unchanged class starts. The displayed minute key deliberately avoids duplicate
reminders if cloning removes fractional seconds. Sent jobs are not requeued
for unchanged time. A worker crash after provider acceptance but before
recording success can cause an at-least-once provider retry; the stable
notification tag is intended to replace that reminder on the device rather
than stack duplicate notifications. Exactly-once provider delivery cannot
be guaranteed. Old queue records beyond 30 days are pruned on dispatcher runs.

## RPC/API contract

| RPC (authenticated unless stated) | Purpose |
|---|---|
| `cp_set_board_link(o,b,enabled)` / `cp_list_board_links(o)` | Manager-only branch bearer creation, revoke/list |
| `cp_public_board(slug,token)` | Anonymous safe current/upcoming published branch snapshot, or null |
| `cp_teacher_public_links(o)` | Linked active teacher only; same-org enabled batch links |
| `cp_push_status(o,endpoint)` | Own device/organisation state, no endpoint or key returned |
| `cp_push_subscribe(o,endpoint,p256dh,auth_key,minutes)` | Explicit opt-in/update current device lead |
| `cp_push_unsubscribe(o,endpoint)` | Revoke own current device's consent in one organisation |
| `cp_push_detach_device(endpoint)` | Remove own current physical endpoint from all its orgs |
| `cp_push_queue_due`, `cp_push_claim_due`, `cp_push_job_payload`, `cp_push_finish` | Private service-role worker only |

## Isolated verification

From the project root after installing the test fixture dependency:

```sh
node tests/db/push-board.test.mjs
node --test tests/db/push-policy.test.mjs
```

Synthetic PostgreSQL checks use simulated hosted default grants:
tenant/role isolation, board scope and revocation, hidden/draft/contacts/room
redaction, teacher directory, subscription ownership/consent, HTTPS provider
validation, service-only queue, one claim and dedup on republish, per-org
revocation, expired devices, cancelled classes, retry backoff and stale-lease
rejection. Policy tests cover endpoint and secret validation, cryptographic
VAPID pair validation, TTL/status categories, mock-only network
routing with redirects disabled. No provider network requests, real push key
installation, live database changes, cron creation or Edge deployment were
performed by these tests.

      and length(settings.cron_secret) between 32 and 256
      and settings.cron_secret !~ '[[:space:]]'
      and exists (
        select 1
        from public.push_consents c
        join public.organization_members m
          on m.organization_id = c.organization_id and m.user_id = c.user_id
         and m.role = 'teacher'
        join public.teacher_user_links l
          on l.organization_id = c.organization_id and l.user_id = c.user_id
        join public.teachers t
          on t.organization_id = l.organization_id and t.id = l.teacher_id
         and t.active
      );
  $job$
);
```

Cron submits the request asynchronously; check the Edge Function aggregate
results/logs rather than treating a pg_net request ID as delivery confirmation.
Equivalent private scheduling infrastructure can POST once per minute using
the same scoped header, without Supabase cron or a public client. Never
schedule this function from a user's browser.

Enable server delivery only when ready for an authorised test on one
consenting test teacher/device. A normal cron tick queues only upcoming,
assigned, published sessions whose start is within that device's lead
window. It then claims at most 20 due jobs, sends with four-way bounded
concurrency, checks fresh consent/publication immediately before delivery, and
stops retrying when the class starts. Expiry is capped at the actual start
or 15 minutes, whichever is sooner. Retry at most three claims; 404/410
removes the dead device's consents. No private-network/unknown hosts or redirects
are followed. SQL and the sender independently allowlist browser provider
HTTPS domains (Google FCM, Mozilla Autopush, Apple Web Push, Microsoft WNS).
An HTTP 2xx means accepted by provider, not guaranteed display on a phone.

### 4. Revoke, sign out and pause

Users can disable the current browser's consent for just one organisation.
Other consenting organisations on that same physical browser keep their own
settings; when none remain, the subscription can be unsubscribed in the browser.
Sign-out detaches the current physical endpoint from that account and its
organisation consents; deleting a membership cascades its consent. Provider
expiry also invalidates a device. The private queue has foreign keys to the
consents; revocation invalidates already-claimed jobs upon the next delivery
check. A provider request already in flight at revocation cannot be recalled.

To pause server-wide delivery, immediately set
`CHRONOPLAN_PUSH_ENABLED=false` and disable the one scheduled cron job:

```sql
select cron.unschedule(jobid)
from cron.job where jobname = 'chronoplan-push-dispatch';
```

Workers use a two-minute leased claim with `SKIP LOCKED`; due jobs are
unique by organisation/member/device/UTC start minute, including republished
unchanged class starts. The displayed minute key deliberately avoids duplicate
reminders if cloning removes fractional seconds. Sent jobs are not requeued
for unchanged time. A worker crash after provider acceptance but before
recording success can cause an at-least-once provider retry; the stable
notification tag is intended to replace that reminder on the device rather
than stack duplicate notifications. Exactly-once provider delivery cannot
be guaranteed. Old queue records beyond 30 days are pruned on dispatcher runs.

## RPC/API contract

| RPC (authenticated unless stated) | Purpose |
|---|---|
| `cp_set_board_link(o,b,enabled)` / `cp_list_board_links(o)` | Manager-only branch bearer creation, revoke/list |
| `cp_public_board(slug,token)` | Anonymous safe current/upcoming published branch snapshot, or null |
| `cp_teacher_public_links(o)` | Linked active teacher only; same-org enabled batch links |
| `cp_push_status(o,endpoint)` | Own device/organisation state, no endpoint or key returned |
| `cp_push_subscribe(o,endpoint,p256dh,auth_key,minutes)` | Explicit opt-in/update current device lead |
| `cp_push_unsubscribe(o,endpoint)` | Revoke own current device's consent in one organisation |
| `cp_push_detach_device(endpoint)` | Remove own current physical endpoint from all its orgs |
| `cp_push_queue_due`, `cp_push_claim_due`, `cp_push_job_payload`, `cp_push_finish` | Private service-role worker only |

## Isolated verification

From the project root after installing the test fixture dependency:

```sh
node tests/db/push-board.test.mjs
node --test tests/db/push-policy.test.mjs
```

Synthetic PostgreSQL checks use simulated hosted default grants:
tenant/role isolation, board scope and revocation, hidden/draft/contacts/room
redaction, teacher directory, subscription ownership/consent, HTTPS provider
validation, service-only queue, one claim and dedup on republish, per-org
revocation, expired devices, cancelled classes, retry backoff and stale-lease
rejection. Policy tests cover endpoint and secret validation, cryptographic
VAPID pair validation, TTL/status categories, mock-only network
routing with redirects disabled. No provider network requests, real push key
installation, live database changes, cron creation or Edge deployment were
performed by these tests.
