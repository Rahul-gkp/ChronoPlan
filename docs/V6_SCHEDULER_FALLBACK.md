# V6 scheduler connection check and cloud/local fallback

This is a server-managed extension to the existing durable Supabase gateway. The GitHub Pages frontend, Supabase login/database and published timetables remain independent of which Python worker executes a generation job.

No database migrations are needed for this module. The current single-worker deployment remains compatible when the optional fallback is absent.

## 1. Trusted backend configuration (platform administrator)

In the dedicated project's **Supabase Edge Functions → Secrets**, configure:

| Variable | Meaning |
|---|---|
| SCHEDULER_URL | Existing primary scheduler HTTPS origin, e.g. the Railway service hostname (without /health). |
| SCHEDULER_FALLBACK_URL | Optional second trusted HTTPS origin, e.g. the hostname of a named Cloudflare Tunnel connected to your Windows PC. |
| SCHEDULER_PREFERRED_BACKEND | Optional primary or fallback; defaults to primary. |
| SCHEDULER_INTERNAL_TOKEN | Existing strong private token shared by the Edge gateway and both trusted workers. Do not put it in the frontend or in Git. |

Both workers need the same durable callback configuration and token already used by the current hosted scheduler. The callback URL is the dedicated project's /functions/v1/scheduler-proxy, and its callback API key is the public anon/publishable key, never service-role. Only use DNS hostnames that you control and trust; the gateway forwards an internal bearer credential and minimized academic scheduling inputs. Do not use third-party endpoints. Public HTTPS origins only, with no credentials, query, path, explicit non-default port, redirect or numeric/private host aliases. The existing primary-only explicit development HTTP exception is not suitable for production.

Do not set these destinations in a browser, in tenant settings, or in a static frontend environment variable. Browser input is never used as the outbound destination. The platform setting applies to the entire deployed gateway, not one organisation.

## 2. How automatic fallback works

1. If one worker is configured, the existing single-worker direct dispatch/cold-start behavior is unchanged.
2. When both are configured, the gateway probes /health in preferred order, with a bounded timeout. A valid durable OR-Tools process is considered ready. Probes carry no credentials.
3. It sends **one** generation POST using the already claimed authoritative Supabase attempt lease, to the selected worker. A validation call likewise selects one ready worker.
4. If a generation POST is interrupted or its delivery is ambiguous, it is **not** replayed on another worker under the same lease. When the database lease expires, a new claimed attempt may try the alternate ready worker. Existing bounded attempts, draft revision checks and stale callback rejection still apply. The current DB lease is five minutes. Both workers may consume compute across separate attempts; only the authoritative lease can record a result.
5. If both are unavailable, the stored job remains retryable within its existing lease/attempt limit. Validation returns unavailable. A manager can cancel or monitor the job; no draft is modified by a failed request.
6. Cancellation is durable first; the same canceled job/lease is then sent as a best-effort stop to both configured workers since availability may have changed. Unrelated workers cannot stop a different lease.

A sleeping primary can take longer than the 10-second probe timeout. With fallback enabled, the local worker can be chosen if it is ready while the primary wakes; if neither responds in time, wait for the lease retry or cancel and start a later generation. Health checks can wake cloud workers. Choose **fallback** preference when your local scheduler should be used first. Never initiate a destructive reset or alter a published timetable to switch hosts.

## 3. Windows launcher (one-time prerequisites)

Use 64-bit Windows, Python 3.12 with the Python launcher, Git, and installed cloudflared if you want the launcher to start a tunnel. Obtain the existing shared internal token from your own protected host configuration, plus the correct project's public anon/publishable callback key and callback URL. Never send those secrets to anyone or copy the Supabase service-role key. If an old token cannot be recovered, coordinate token rotation on all backends and the gateway; do not independently generate mismatching tokens.

Clone the current reviewed ChronoPlan branch, then open the repository's apps/scheduler directory and double-click **Start-ChronoPlanScheduler.cmd**. It executes Start-ChronoPlanScheduler.ps1 with your ordinary Windows account. The first run prompts for configuration; you can choose to save encrypted values locally with Windows DPAPI. The saved configuration is outside the repository in your user's local application-data folder and can only be decrypted by that Windows account on that Windows machine. Do not distribute it. Subsequent launches reuse the saved settings and dependencies. The Python worker listens on loopback only, port 8080; no inbound firewall or port forwarding changes are needed.

Choose one tunnel mode:
- **quick**: temporary trial only; cloudflared prints a random HTTPS hostname each start. Verify /health, then set the trusted SCHEDULER_FALLBACK_URL to that current hostname. Do not rely on Quick Tunnels for continuous production operation.
- **named**: use an existing locally managed Cloudflare Tunnel and enter its name/UUID. Configure its stable hostname and local destination in advance; the launcher starts the connector. Keep its credentials private.
- **external**: the connector is managed separately (e.g. an existing named Cloudflare Windows service). The launcher starts only Python.

For a durable fixed hostname, configure a named tunnel on a domain you own, route its published application to http://127.0.0.1:8080, and use the fixed HTTPS origin as the server-managed fallback. See [Cloudflare's named tunnel setup](https://developers.cloudflare.com/tunnel/get-started/). If a tunnel requires interactive browser login, the existing gateway will not be able to call it; keep the worker's own authentication and arrange service-to-service access before introducing additional access policies.

To change the saved configuration, open PowerShell in this directory and explicitly run the reviewed launcher:

    .\Start-ChronoPlanScheduler.ps1 -Configure

The launcher does not bypass Windows execution policy. If the policy blocks scripts, follow your organisation's policy; after reviewing the file, you may use a PowerShell session that permits trusted local scripts. No Windows Administrator privileges should be required.

The launcher installs the declared scheduler dependencies when first needed, starts a single-worker Python process, checks local durable readiness, and starts the selected tunnel where applicable. Close it with Ctrl+C only after active jobs finish. It stops its own managed child processes, not an external connector. Keep the PC awake, powered and online during generation. With both backends configured the gateway can use the other host when the local one is not ready.

## 4. Verify (no real schedule mutation)

- Local http://127.0.0.1:8080/health should return status: ok, engine: OR-Tools CP-SAT, mode: durable, durableConfigured: true.
- Verify the HTTPS origin /health and that unauthenticated POST /v1/validate returns 401. Do not expose the private scheduler token.
- In ChronoPlan, an authorised manager opens **Settings → Scheduler connection → Check connection**. This is an explicit diagnostic rather than an automatic polling loop. It shows ready, unavailable, unconfigured and not-durable-ready results for both slots, along with the configured preference and time of the last real check. No hostnames, token or private worker response body appear. The result is not proof that worker authentication or a scheduling job succeeds; run a fictional draft generation.
- On an isolated test organisation/draft, generate with valid prerequisites, observe current job status, validate/review and save the result to the test draft only. Test with primary unavailable and fallback ready, and then with both unavailable.
- Do not enable or publish real schedules simply to verify fallback. Do not cancel or alter active real generation jobs while changing the configuration.

If you only want the old Railway behavior, remove the optional fallback/preference secrets (keeping the primary URL and shared token). No database change or data restoration is needed. A local worker needs a functioning internet connection to the hosted Supabase gateway and Cloudflare connector.

## Verification status

Gateway behavior is covered by isolated mock tests including role checks, URL rejection, redacted health results, preflight selection, one dispatch per lease, new-attempt alternate selection, and best-effort cancellation. The Windows launcher was not run on a real Windows PC in development; review and verify on your own workstation before relying on it. Changing any live gateway secrets, launching a real tunnel, or cutting over hosts is a separate deployment step.
