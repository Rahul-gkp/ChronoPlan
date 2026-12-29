# GitHub V9 release branch

This branch contains the reviewed V9 source, not the bundled portable build. Live V8 remains unchanged. Run `npm --prefix apps/web ci` and `npm --prefix apps/web run build` before launching the standalone test lab from this checkout. V9 test evidence below reflects the local release package; production migration/deployment was not performed.

---

# ChronoPlan V9.0 Ultra — Academic Autopilot

**Upload. Generate. Review. Publish.**

This is an upgrade to the existing independent V8 application. Main continues to use Python/OR-Tools CP-SAT through the existing Main scheduler gateway; Logic continues to use the Supabase-native TypeScript solver. Both share the V9 frontend features and compatible common SQL. Do not replace the Main gateway with the Logic one. No TeachPlan or student accounts are required.

## 1. Try the Test Timetable Lab without any setup

1. Open the unpacked portable application via an HTTP local server (see START-HERE). On the sign-in or database setup page select **Try Test Timetable Lab**. Signed-in editors may also choose **Test Timetable Lab** from the sidebar. No database, password or Railway service is required for this lab.
2. Select **From** and **To** dates (1–31 days), or choose This week/Next week. Default targets schedule 60 fictional lectures in a complete eligible week.
3. Expand **Editable fictional starter rules**. Edit demo branches, rooms, durations, batch strengths, working days, teacher subject/batch/campus eligibility, weekly offs, workloads and weekly lecture targets. The intentionally editable starter values do not represent Momentum facts.
4. Click **Generate Test Timetable**. Use the seed for reproducible results, or **Regenerate (new seed)** for an alternative. The bounded desktop/browser test solver enforces overlaps and configured constraints, with unmet targets shown separately. It is not the production CP-SAT or Supabase engine.
5. Review the coverage and session table. **Add test session** or Edit; only valid changes are accepted. Remove test entries, print from the browser if helpful, or download a watermarked **TEST CSV**. Clear/reset only the fictional data. The lab is transient; reloading or leaving it resets its state. The test CSV is not a production import template.
6. Return to ChronoPlan. No test records, dummy rules, public links or notifications are ever saved in the academic database by the lab.

## 2. First-time actual academic setup (manager/owner)

1. Sign into the existing organisation. Open **Autopilot setup**. Check the master readiness findings, and use the linked Master data and Operating rules screens. Missing data is not fabricated.
2. Verify Teacher names/codes/aliases, branch(es), subjects and eligible batches. In the assignment matrix, choose the exact records and preview the links to be added. The V8 data model stores independent subject, batch and branch eligibility sets; the UI previews their cross-product implications, not a tuple-specific restriction. Confirm only genuine eligibility. Use Master data for deliberate removal/correction. If a multi-table operation fails, reload and verify the completed links before retrying.
3. Verify batch subjects, operating days/student strengths; configure branch hours, actual travel time, rooms/buildings and capacities. Head Office 1–12 are a configurable range, not a core hardcoded count. Use the existing room range tool. Khajanchi room count and all capacities must be confirmed; do not invent data.
4. Historical suggestions show observed weekly regular lectures only when the latest published source and actual subject/teacher/batch/branch eligibility can be verified. Missing subject fields, ambiguous teacher codes and exceptional exam/doubt events are not silently converted into recurring requirements.
5. Enter confirmed weekly lecture counts, duration and priority per subject and batch/group. Preview and save only approved actual targets. New target inserts reuse the existing scoped transaction, and existing count/duration edits check the expected prior values. Correct missing time slots, weekly offs and approved leaves using Master data/Operating rules before generation.

## 3. Import the Momentum weekly matrix PDFs or Excel

1. Create/select an editable Monday-start draft in **Timetable Studio** for the actual source week. For 28 December 2026 – 3 January 2027, use Monday 2026-12-28. Do not target or modify a published version.
2. Open **Import centre → Timetable sessions**. Select both Morning-to-Evening and Pre-Foundation PDFs together (up to two selectable-text PDFs, 20 MB combined). Excel/CSV uses the existing workbook/matrix mapper separately. The importer does not support OCR or guess scanned text.
3. Review the original cell and source evidence. Every extracted item initially remains unchecked. The Smart Import controls propose corrected dates using the printed day and selected Monday; deliberately apply the proposals and verify date discrepancies. Known exact master mappings can suggest branch, teacher/batch code and a uniquely shared verified subject. Unknown or ambiguous codes stay unresolved. Save reusable exact replacement mappings in this browser for the current organisation if useful.
4. Correct grouped incomplete time patterns only when the actual time range is known. X/no-class markers, free, cancelled and special sessions remain distinguishable review items; do not turn X into lectures. Confirm the genuine branch, date, time, resource and session type; select reviewed items. Compare source evidence and leave uncertain items excluded. Room allocation must be configured/validated if required.
5. Run the existing authoritative preview/validation, then import selected rows into the editable draft. It will not publish automatically. Duplicate/stale/conflicting edits are rejected. If information remains unverified, correct the master records first; don't fill made-up subjects or capacities.
6. Use Timetable Studio and its Template Manager to review the imported recurring ordinary lectures. Save a verified recurring-only template against the current version, excluding prior exams, cancellations and old locks. Legacy full templates can be manually reviewed separately. The source PDF is not bundled in the release to preserve the actual organisation's privacy.

## 4. Real next-week generation

1. Open **Generate Next Week**. Check readiness and desired week. Choose current verified rules alone, or deliberately review a previous published regular pattern / saved regular template to use as a soft placement preference (not a blind clone). Existing locks, examinations, availability, teacher qualification, workloads and capacity rules remain mandatory. Confirm preferences before generating; the real engines use the same existing validation and revision guards.
2. Review draft coverage and missing requirements; edit/repair individual conflicts, compare versions and inspect teacher workload and rooms. Use the existing staged generation where appropriate. No engine can guarantee a complete or optimal answer if requirements are infeasible.
3. Operator submits; owner/academic manager selects **Review & publish** only after review. Published snapshots are immutable. No automatic publication by test mode or generation.
4. In Settings → Public batch links, enable the intended links. Check actual publicly available student schedule, QR and PDF/print. Teachers use personal timetables and may access enabled student batch views. When the same displayed week changes during a live refresh, teacher/student views highlight new or changed entries and count previously removed/changed entries; this is a same-session comparison, not a persistent private teacher history or proof a user read the update.

## 5. Developer setup and release safeguards

- Use the existing locked dependencies (`npm --prefix apps/web ci`; Node 22+). Build `npm --prefix apps/web run build`; run `npm --prefix apps/web test`. Existing V8 user/deployment guide remains useful for unchanged modules. The portable build is intentionally unconfigured and includes the isolated Test Timetable Lab. On Windows, with Node.js 22+ installed, double-click `START-TEST-LAB.cmd` and open the printed localhost URL. For an alternative quick local run from project root: `python -m http.server 8080 --directory builds/portable-root-unconfigured`, then open `http://127.0.0.1:8080/#test-lab`. In Windows use `py -m http.server ...` if Python is installed. For developer runtime `npm --prefix apps/web run dev`.
- Existing configured V8 projects: do not reset or re-import real directory data. Back up, check the actual schema/migration history, and stage the common additive `040_v9_verified_templates.sql` after existing 036–039. It adds role-gated regular template creation, scoped reference read, and draft preview RPC. Existing data/ACLs stay intact. Use the same one migration in the shared project, not twice across editions.
- Fresh project: apply all included numbered migrations in ascending order, including 040, after verifying the target is independent and correct. Deploy the appropriate existing scheduler gateway and its dependencies as described in the V8 guide. No new paid service is required by the V9 frontend. Do not put secrets into static builds.
- Live deployment requires a verified staging workflow and explicit release approval. Keep the prior source/build and independent database backup. A frontend rollback must be compatible with additive migration 040; do not blindly revert database history. No production schema, repository branch, hosting or timetable changes are included in this local build.
- Read `PROJECT_PROGRESS.md` and `V9-VERIFICATION.md` for actually performed tests and remaining limitations. Keep the current V8 URLs as-is until a verified deployment is approved.
