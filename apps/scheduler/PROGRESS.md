# Scheduler implementation checkpoint

## Implemented
- Google OR-Tools CP-SAT (no LLM): weekly requirement/time occurrence variables, separate teacher and room choices, optional fixed intervals / NoOverlap, cumulative pools for identical unreserved rooms. Concrete room assignments are independently validated. Different room availability, reservations, equipment and capacity prevent pooling.
- Hard constraints: actual timestamp overlaps, branch hours, active subjects and eligible teacher/batch/branch combinations, weekly off, leave and positive availability windows, combined-batch capacity, teacher min break/travel matrix, daily and weekly workload, exact consecutive touching workload sessions, teacher/batch/room resource reservations, immutable existing session preservation and exam blocking sessions. Calendar events may block a branch, all branches, or explicit resources, with branch-scoped targeted events restricted to that branch.
- Optional recurrence and classroom maintenance windows via scheduler request extensions. Date-specific positive teacher windows override recurring positive ones for that date; negative unavailable/leave/reserved windows always deny.
- Existing matching manual regular lectures count toward requirements once. Generated IDs are unique by draft, even when the same academic week is generated twice.
- Configurable heuristic quality score and components: coverage, workload balance, daily subject distribution, teacher idle time, branch travel, classroom seat efficiency, preferred availability, stability. Components with no supporting data are marked non-applicable and excluded from score. CP-SAT objective prioritizes weighted lecture coverage before soft terms. Previous-week stability hints are optional; existing entries remain fixed.
- Deterministic independently validated incumbent warm-starts CP-SAT. On a search/model-building timeout without a solver solution, a valid incumbent can be returned as feasible with solverStats.solverStatus='timeout' and solutionSource='deterministic_incumbent'; never described as CP-SAT optimum. solverStats also reports candidate counts, wall time and search counters when available.
- Typed bounded FastAPI schemas, server-to-server token and organization-scoped job reads/cancel. Coarse phase progress, cancellation event and stop_search polling; two concurrent jobs per organization, bounded global queued/running jobs. Revision echoed for optimistic database apply.

## Verification
Run from apps/scheduler:
```bash
../../.venv/bin/python -m pytest -q
PYTHONPATH=. ../../.venv/bin/python benchmarks/weekly.py 24 10
PYTHONPATH=. ../../.venv/bin/python benchmarks/weekly.py 250 20
```
22 scheduler unit tests passed (one pytest dependency deprecation warning). Synthetic fixtures only; no private or production data. Final benchmarks: 24 batches/16 teachers/4 rooms, 96/96 hard-valid lectures in 10.176 s (CP-SAT timeout, validated incumbent); 250 batches/128 teachers/36 rooms, 98/1000 hard-valid lectures in 20.398 s (model-build timeout, validated partial incumbent). Both report zero hard conflicts. See benchmarks/README.md and JSON for exact outputs. A feasible result is not proven optimal. Timeout/partial coverage is expected on broad or highly constrained datasets; review missing lecture requirements.

## Remaining / not production-verified
- Service queues and result retention are in-process only (lost on restart; one instance required for consistent polling); persistent durable jobs and multi-instance routing remain future work.
- Scheduler preserves all supplied existing sessions; unrestricted automatic conflict repair, multi-alternative optimisation, exam auto-generation and complex recurring template selection are not implemented in engine. Exams/events are hard blocks. Exact complete database persistence of recurrence, room availability and custom weights must be wired where not yet supported by the web master model.
- Candidate-based scheduling uses configured slot starts and durations, not arbitrary minute-by-minute start enumeration. Room allocation generates one adequate room per regular lecture; multi-room exam/manual entries can be validated but automatic multi-room splitting is not implemented.
- Travel is checked conservatively between every same-day blocking teacher assignment; a complete directional travel matrix is needed. No overnight sessions. Nonblocking workload sessions count toward daily/weekly totals but not contiguous blocking-session runs.
- Quality classroom component measures occupied seat capacity efficiency, not room-available-hours utilization. Generation time limit covers model/search with best-effort cancellation, but final validation, model cleanup and serialization can add overhead.
- Independent final validation and tests passed on fixtures; no live Supabase or Cloud Run deployment or large production dataset test.

## Priority 1 checkpoint (26 December 2026 IST)
- New explicit durable worker mode and tenant/draft/revision-scoped Supabase generation_jobs migration 021. Scoped Edge persists request/lease before dispatch, restores existing private titles, stores terminal callback results, supports bounded retry after lease expiry, and records cancellation/stale revisions. Worker receives minimal solver fields and public API key plus scheduler token, never service_role. Memory mode is explicitly local and disabled by default on unconfigured hosts.
- Fill remains default; alternatives produce up to three distinct independently validated proposals under divided time budget; repair preview removes only unlocked, uncompleted regular requirement-linked conflicted entries, never locked/manual/exam entries, and flags explicit review. No implicit database edit.
- Render-compatible portable Docker + Free-only Blueprint, single process, model/payload/queue/time limits, optional callback key must be public. No cloud account or paid resource created. See docs/DEPLOYMENT.md.
- Verified 35 combined Python tests (including durable callback/idempotency, repair and alternatives), 19 isolated PGlite durable job assertions and 10 mocked Edge gateway assertions. These are isolated, not a live remote deployment or actual Render capacity test.
- Limitations: durable request/results persist in Supabase, not active solver process. A lost attempt is redispatched after lease expiry by an authorized poll; no always-on queue daemon, no guarantee of zero cold-start delays. Free resource caps explicitly deny oversize model, and large-scale/production throughput remains incomplete. Actual hosted Edge-to-worker-to-DB callback path must be validated with fictional staging records before use.
