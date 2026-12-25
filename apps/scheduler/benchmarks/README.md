# Synthetic benchmark results

Measured in the shared development environment on 2026-12-25, while other development tasks ran. These are single observed runs, not an SLA. Use `weekly.py` to reproduce; the JSON files retain the exact output.

| Dataset | Target lectures | Generated | Hard conflicts | Limit | Wall time | Solver status | Result source |
|---|---:|---:|---:|---:|---:|---|---|
| 24 batches, 16 teachers, 4 rooms | 96 | 96 | 0 | 10 s | 10.176 s | timeout | validated deterministic incumbent |
| 250 batches, 128 teachers, 36 rooms | 1000 | 98 | 0 | 20 s | 20.398 s | timeout during model construction | validated deterministic incumbent |

The second run illustrates a real scale limitation, not successful full schedule generation. For deployment, use narrower generation scope or a longer time limit and inspect unmet requirements. Production-scale solver optimization and persistent queueing remain incomplete. The classroom pools reduced large-fixture room choices from 324,000 to 54,000 compared with the preliminary unpooled model, but the short time budget still did not reach mathematical search. Time can include a small final validation/cleanup overhead.
