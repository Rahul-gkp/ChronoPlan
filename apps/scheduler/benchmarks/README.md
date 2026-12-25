# Synthetic benchmark results

Measured in the shared development environment on 2026-12-25, while other development tasks ran. These are single observed runs, not an SLA. Use `weekly.py` to reproduce; the JSON files retain the exact output.

| Dataset | Target lectures | Generated | Hard conflicts | Limit | Wall time | Solver status | Result source |
|---|---:|---:|---:|---:|---:|---|---|
| 24 batches, 16 teachers, 4 rooms | 96 | 96 | 0 | 10 s | 10.176 s | timeout | validated deterministic incumbent |
| 250 batches, 128 teachers, 36 rooms | 1000 | 98 | 0 | 20 s | 20.398 s | timeout during model construction | validated deterministic incumbent |

The second run illustrates a real scale limitation, not successful full schedule generation. For deployment, use narrower generation scope or a longer time limit and inspect unmet requirements. Production-scale solver optimization and persistent queueing remain incomplete. The classroom pools reduced large-fixture room choices from 324,000 to 54,000 compared with the preliminary unpooled model, but the short time budget still did not reach mathematical search. Time can include a small final validation/cleanup overhead.

### Priority 1 free-staging limits (isolated development machine)
With the intended Render model caps (3,000 occurrences, 18,000 choices, max 30 s), the synthetic 24-batch fixture scheduled 96/96 lectures in 10.035 s, actual CP-SAT feasible, 0 hard conflicts. The 250-batch/1,000 target fixture stopped explicitly at the configured occurrence cap in 0.604 s, with status error, 0 new sessions and 1,000 unmet. This is intentionally not a claim of large-scale generation or Render performance. Exact outputs: `priority1-staging-small.json`, `priority1-staging-stress.json`.
