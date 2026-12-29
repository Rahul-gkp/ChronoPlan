# GitHub V9 release branch

This branch contains the reviewed V9 source, not the bundled portable build. Live V8 remains unchanged. Run `npm --prefix apps/web ci` and `npm --prefix apps/web run build` before launching the standalone test lab from this checkout. V9 test evidence below reflects the local release package; production migration/deployment was not performed.

---

# V9.0 Ultra — Main Edition verification

**Local development release; not deployed.** The original V8 live site and actual Supabase records were not changed. Both editions share an identical additive 040 migration and the core V9 modules; original edition-specific scheduling engines and configuration are retained.

| Check | Status | Evidence |
|---|---|---|
| Exact baseline V8 source archive | PASS | SHA-256 and ZIP CRC matched original Library release |
| TypeScript and production Vite build | PASS | Built in 25.67s after typecheck; large existing chunk warning |
| Full frontend Vitest with both actual local PDFs | PASS | 210 passed, no skips |
| New isolated Lab engine | PASS | 8 unit/SSR tests, default 60/60 target, zero validated conflicts; stress 1000-target bounded partial 736/1000, 264 reported unmet |
| Production portable Lab desktop + 390px actual Chromium 158 | PASS | Generate 60/60, confirm validation, download TEST filename, regenerate, clear and return; no external requests, no browser errors |
| V9 setup | PASS (unit/SSR) | 6 tests including role-gated render, assignment/cross-product preview, incomplete setup, verified historical targets |
| Main/Logic engine | PASS | 40 Python solver and API/integration tests passed |
| SQL migration / existing protection | PASS | 85 checks plus five verified-template fixture groups; separate hosted-style ACL run 90 checks |
| V9 template scope / preview / stale guard | PASS | 5 local PGlite fixture groups; unauthorized/cross-tenant/archived/exam/leave rejected, preserved prior template and locks |
| Mocked logged-in browser workflow | PASS | 9 scenarios, review prior/template explicitly, draft-only generation, locks, stale jobs, approval/publication on fictional API |
| Real two-PDF browser intake with fictional master fixtures | PASS | Both uploaded, 368 + 74 items, date proposal applied, zero items selected/written, setup route displayed |
| Teacher/student same-week update detection | PASS (unit) | 4 tests for stable semantic equality, changed times/rooms, removals and cancellation |
| Live actual admin/teacher sign-in, real record import, generation and publication | NOT RUN | Requires a verified staging setup and complete Momentum inputs; no live writes authorised/performed |
| V9 production changes | NOT RUN | No GitHub push or Supabase migration deployment |

## Actual PDF extraction evidence

- Both 28 Dec 2026 – 3 Jan 2027 source PDFs inspected by the actual bundled PDF.js parser. 368 morning/evening and 74 pre-foundation review items, **442** total—not a verified class count. All begin unselected. 169 morning/evening date proposals aligned printed weekdays to the confirmed Monday; 106 morning/evening and 19 foundation X markers. 28 + 7 incomplete or ambiguous time ranges require explicit human review. No subject, branch or room data is invented. Unknown aliases remain unresolved. The two uploaded PDFs are not included in distributable archives.
- Exact verified master code mapping is safe only when unique; subject suggestion requires one common verified subject for all participating teachers/batches. The PDF source does not provide actual classroom capacities or batch strengths.

## Remaining before real automatic operation

1. Review the PDF candidates against the original source and map real subjects, teacher assignments, branch, missing times and weekly lecture targets. Verify actual room capacities/strengths and required constraints.
2. Back up the intended database, test additive migration 040 in staging and test real authenticated preview/import → manager template → generation → draft review → publication → student links. Don't use the test lab's fictional values as institutional facts.
3. Individual live student batch links must be enabled after approved publication. Optional hosted cron and push remain separate configuration. No V9 requirement claims a fully unattended PDF-to-production path or production readiness.
4. The lab solver is local, bounded, transient and cannot publish. Real engines remain authoritative server-validated. User-facing change highlighting compares same-session fetches, not full server revision history.
