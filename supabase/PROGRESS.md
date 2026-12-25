# Database work checkpoint

Completed migrations 001–006 and 010–015. Core normalized master data and resources, tenant RLS and versioned transactional scheduling, full-version hard conflict checks, atomic generation/import, revision/approval/publication/clone flows, immutable publication and revocable safe student links, notification and scoped teacher account/leave/status functions, academic calendar blocks, required settings/input guardrails.

Verification: actual isolated PGlite PostgreSQL engine with btree_gist, all 12 migrations and hosted broad-default-grant simulation = **71 checks passed**. Reproducible fixture and lockfile at tests/db/. No live Supabase deployment/auth/realtime or multi-process concurrency tested.

Known limits: only complete organization-week publication, date-specific availability and weekly offs (no recurring positive window database model), no granular branch manager edit scopes, no SaaS subscription enforcement, no persisted solver jobs/retry, no full substitution approval/future partial publication. See docs/DATABASE.md for migration order, exact RPCs and practical setup. Next checkpoint: live staging Supabase JWT/RLS and multi-process concurrent edit tests, then extend remaining modules without schema resets.

015 restores exact authenticated table/RPC allowlists (anonymous only public snapshot RPC), erases residual table privileges for PUBLIC/anon/authenticated, leaves platform and unrelated objects untouched, and safely moves btree_gist only into an existing extensions schema if the role owns it and has CREATE. Local test confirms unchanged exclusion constraint OID and successful scheduling/publication afterward.

## 020 priority 1 scheduling edits

Implemented atomic bulk updates/deletes with final authoritative validation, true rolled-back database preview, private revision-bound 50-step undo/redo for legacy and new manual edits, reusable immutable weekly templates with safe archive and shifted revalidated application. Locks/generation/review invalidate prior history; no published mutation. Dedicated broad-hosted ACL and functionality fixture passed 20 checks. Earlier fixture remained passing. No production/staging database mutation here. Exact RPCs and next authenticated validation step: docs/DRAFT_EDITING.md.
