# Studio, operations, reports and timetable portals

## Implemented
- Weekly batch matrix dynamically derived from entries; contiguous combined batches share one visual cell. Branch/resource filters, weekly timeline, teacher, room and examination views; teacher codes/names; density; full-screen table; sticky headers and time column.
- Add/edit, duplicate unsaved entry, native desktop drag-and-drop to a new day/time (opens review; never commits silently), flexible durations, multi-resource sessions and examination blocks. Existing immutable versions are read-only; lock/unlock dedicated RPC. Stale revision captured in editor, solver result bound to version as well as revision.
- Real review/approval/reopen/publish/clone calls via database migrations; validation RPC lists conflicts with session-review action.
- Asynchronous scheduler progress/cancel, correct unmet requirement and quality display.
- Editable Excel workbook with branch sheets, print-to-PDF (A4/A3, portrait/landscape; large matrix split into manageable batch column groups).
- Deterministic substitute screening, server validation of proposed complete draft, explicit application to same revision. Manager teacher leave approval, examination listing and affected leave sessions. Examination types must be configured as resource-blocking.
- Workload, batch requirement and room utilisation reports, CSV exports. Latest actual status is separated from scheduled status; completion is session-level, not individual teacher attendance. Room utilisation denominator uses configured branch hours, not room maintenance availability.
- Public timetable from safe published snapshot RPC, refresh every 30 seconds, share, print and clearly stale offline copy in IndexedDB (public sanitized snapshot only). Online inactive response deletes cached copy.
- Authenticated teacher portal from owner-linked teacher RPC, personal published timetable, scheduled-now/next, report status separate from published timetable, leave request/history, personal print excluding leave details. Teacher leave reason and notes never enter public snapshot.

## Tests
- Strict isolated typecheck of Studio / teacher / public / operations / reports and utility tests passes.
- Vitest studioUtils: seven tests passed (IST conversion, 80-minute move, Monday timezone, boundary overlap, combined workload, actual-status distinction, merged room intervals, substitution screening; some tests cover multiple assertions).
- Full integration requires Supabase + deployed scheduler credentials. Root/other agents own integration migration checks and full build. No production database or browser account used.

## Unfinished / limitations
- Native HTML drag-and-drop desktop, not dnd-kit or touch drag/resizing; mobile can use edit form. No bulk grid editing, persisted undo/redo, keyboard grid navigation, day lock, virtualized cells, or advanced customisable PDF export.
- Whole-organisation week publication only per DB contract; no partial scope, schedule future publication or side-by-side version comparison.
- Substitution candidates screened and validated before applying in current draft; no dedicated persistent substitution requests/approval/history or automatic replacements into published versions. Teacher leave manager explicitly reviews and creates new draft revision if needed; no silent cancellation.
- Examination category listing reuses resource-blocking sessions; not separate exam entity/invigilator workflow.
- Reports current selected version, not multi-month historical rollups; no formal teacher workload attendance assertion.
- Public links use random token (not PIN), no custom-domain/public logo support in these components. Public offline cache may be stale until online; explicit warning. Teacher offline snapshot deliberately not stored to avoid leaking prior user's private timetable on shared browser.
- Three additional SSR component checks passed (empty state, combined cell/80-minute interval, under-review approval action). Total Studio-related tests: 10 passing.
- Full project production build also passed once (1650 modules, 21.91s Vite; ExcelJS/PDF chunks above 500KB; no build errors). Final root build should be rerun after final integration changes.
- Normalized Excel export uses importable codes and explicit Date / Start / End / Branch / Batches / Subject / Teachers / Rooms / Session type / Title / Scheduled status columns, with Actual status and Teacher names display columns; first worksheet canonical.

## Day Planner Pro-inspired redesign (2026-12-26)
- Daily Academic Planner is default on desktop/mobile: selected-day strip with accessible full dates, previous/next day controls, date picker, chronological morning/afternoon/evening timeline, exact local start/end times, batch codes, teacher name/code toggle, subject, room and examination/draft/locked/cancelled/actual-status labels. Tap opens original session review/editor; dragging on day strip and existing matrix still opens review, not immediate writes.
- Real selected-day summary derives scheduled sessions, summed class time, branch/exam counts and scheduled-now/up-next from filtered records. No synthetic analytics/AI controls.
- Weekly batch matrix, weekly timeline, teacher/classroom/exam views remain accessible through View selector. Print current day or switch to matrix for week print; Excel still exports filtered week. Generation apply can select earliest newly-added date when no new entry lies on the currently selected day.
- Version controls, create/clone, generation/cancel, validation, approval/publish and locks retained with existing RPCs and revision safeguards. Mobile filter drawer has accessible controls, keyboard escape/focus return, focus loop, responsive single-column editor.
- Academic operations now uses responsive coverage/leave/candidate/examination cards and real metrics, preserving leave approval and substitute validation rules.
- Strict TypeScript check passes; 13 targeted Vitest tests passed (7 utility, 3 existing Studio tests including explicit matrix view, 3 new planner tests). Full-browser responsive verification delegated to QA agent using mocked fixtures. No database writes performed by this redesign.
- On phone-width screens with an existing version, version/create/clone, auto-generation, review/publication and export controls now appear in a single accessible Manage timetable bottom sheet, not ahead of the day agenda. New session and Validate remain directly visible above a compact View/Manage/Filters row. Enterprise version controls remain visible and more compact on desktop. First-draft setup is never hidden. Latest strict TypeScript and all 13 focused tests passed after this change.

## Priority 1 scheduling workflows
- Multi-select across filtered views and selected dates. Locked sessions cannot enter selection. Select visible, clear and bulk move by minutes/day, replace teacher/room assignment, change session type or delete. Complete transaction is previewed via rollback-based `cp_preview_draft_edit` and explicitly applied via `cp_edit_draft`; deletes require separate confirmation.
- Revision-aware Undo/Redo state and actions; history refreshes after every draft revision. Publication, generation and lock boundaries are handled by the server; no optimistic local history.
- Arrange mode adds real touch/pointer handles (5-minute vertical snap; horizontal day displacement for move; resize changes duration). Keyboard arrows or tap-to-edit alternative. Proposal shows exact before/after and must pass server validation and explicit apply. Card-body scrolling remains normal; only handles suppress touch scroll.
- Conflict centre offers deterministic candidate teacher/room/time alternatives using actual master data, resource overlap, capacity, availability, eligibility, branch travel and event screening. All proposals require authoritative server preview; unrelated hard conflicts may also need a combined draft edit. Substitute teacher workflow uses same authoritative preview and transactional apply.
- Weekly template save/list/apply/archive UI uses manager/editor-scoped RPCs; append shifted fresh sessions, never silently overwrite, and server validates entire result.
- Durable scheduling job list/resume, fill/alternative/repair generation options and alternative selection. Repair proposals are not additive and must explicitly list removals; client protects original locked entries and requires atomic review/validation before saving.
- No live DB data or publishing during UI work.

### Checks
- Strict TypeScript `tsc --noEmit`; 20 focused Vitest tests (7 draft edit/touch/repair/alternative tests, 13 existing planner/Studio utilities and rendering tests) passed.
- `tests/e2e/priority1-studio.cjs`: isolated local mock-RPC Chromium test using actual CDP finger input. **360px** finger drag move +10 minutes and resize +15 minutes both opened explicit review → server preview → apply; Undo restored original. **390px** selected two sessions, committed one atomic bulk request, Undo/Redo worked, deletion apply remained disabled until the explicit checkbox; cancelling preserved both sessions. Both widths had no viewport overflow/page errors. Fixed mobile dialog header width after first test. Runs with `CHROMIUM_PATH` if using system/extracted Chromium; defaults to Playwright Chromium. No actual Supabase traffic.
- UI limitations: local alternative screening is intentionally conservative and not final validity; the server validates all constraints. Native desktop drag still uses review editor; touch gestures use dedicated controls, not arbitrary card-body drag. No undo across immutable publication/lock boundaries.
