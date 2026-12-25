# Import Centre guide

Imports are independent of any existing academic software. Create the branch, subjects, batches, teachers and verified relationships needed for the import first. For timetables, create an editable Monday-start weekly draft in Timetable Studio. The Import Centre never publishes.

## Normalized CSV / XLSX

1. Choose the destination: branches, teachers, batches, classrooms, subjects, courses, teacher availability, weekly lecture requirements or timetable sessions.
2. Download the empty CSV template to see the accepted fields. Upload your own CSV/XLSX (20 MB; 12,000 rows per sheet, 250 columns). Legacy .xls must be saved as .xlsx or .csv; ExcelJS does not read legacy binary .xls. Formula cells are read from cached values; formulas are not executed. Choose the original workbook where available.
3. Choose the worksheet and header row. Check the auto-mapped columns and map every required field. Build the editable preview. Invalid or duplicate rows are shown with reasons. Uncheck rows you deliberately do not want to import; fix selected invalid rows before committing.
4. Review names, codes, branch and subject. Teacher imports create the directory only; teacher subjects, batches and branches must be assigned explicitly in Master Data. Similar names are not merged. Names/codes must resolve uniquely, with case-insensitive whitespace-normalized matching. Batch and classroom codes are scoped to the selected branch. A teacher's exact verified alias is allowed.
5. For a session row, use one actual lesson or examination per row, with exact date, start, end, branch, session type and resource codes. Separate multiple codes with `+` or `;`. Example: a genuinely combined lecture for BATCH-A and BATCH-B is one row with `BATCH-A+BATCH-B`, not duplicate rows. Do not group adjacent codes just because they are identical. Date accepts YYYY-MM-DD or DD-MM-YYYY. Start/end are IST. A teaching session needs an explicit verified subject; it is never inferred from the teacher code.
6. Select only approved records, confirm import and commit. Master rows are inserted in one table operation rather than blindly overwritten. Lecture requirements (including combined batches) use an atomic RPC. Timetable rows are validated using the deterministic scheduler validation endpoint, then saved atomically using expected-draft-revision and PostgreSQL validation. If the draft changed meanwhile, refresh the workspace, revalidate and import into the updated draft.
7. Open Master Data or Timetable Studio and confirm the saved records. Download the review report CSV for errors/source notes.

## Spreadsheet matrix / PDF review

For a weekly Excel matrix, select the matrix format and the header row containing the time and batch columns. The parser uses explicit TIME headers, date labels and merged-cell ranges. A normalized row export is preferable if the source is irregular.

For text PDF, use the timetable importer (not a master import). PDF.js extracts selectable text and rectangular grid lines on the user's device, groups text fragments, and identifies date/time bands and batch headings. The supported weekly landscape timetable layouts can have two time columns with varying period lengths, split headings and special merged cells.

Every extracted matrix/PDF item starts unchecked. The original cell text, candidate time, heading and review notes remain visible. Some cells have uncertain dates, headers, subscript aliases, merged boundaries or times; they must be corrected. Use the mapping tools to assign verified branch, subject and session type to otherwise blank fields; replace an exact source heading/alias with a verified code. Edit remaining rows individually, then check “Verified & include” only after inspecting each source cell. Editing a manually reviewed cell clears confirmation. Unselected blank cells are not interpreted as classes; explicit X markers remain review items, not ordinary lectures. Configure a distinct blocked/no-class session type before including them.

The app does not assume that a shared teacher code means the same subject, that examination or special-session columns belong to a particular branch, or that separate adjacent classes should be merged. Special sessions with ambiguous time notation should be corrected against the original; no AM/PM is silently assigned. Scanned PDFs require external OCR or manual conversion (OCR is not included). Coordinate extraction is a best-effort review tool, not guaranteed complete or exact PDF conversion.

## Verification and limitations

- Unit tests cover CSV quoting, date and time normalization, duplicate detection, exact aliases, combined batches, capacity, invalid eligibility, draft isolation, manual confirmation, spreadsheet merged cells, and formula-injection-safe review CSV.
- Private sample layout inputs were exercised in development, but their files, extracted row counts and source details are deliberately excluded. Review every candidate; synthetic public tests cover the generic parser.
- Original PDF fixtures may be retested locally through `CHRONOPLAN_PDF_FIXTURES` (pipe-separated local paths) with `npm test -- src/pdfLayout.test.ts`; they are optional, private, and skipped in a fresh checkout. Synthetic tests are always runnable.
- Draft and requirement commit paths are transactional; master imports write a single table. No source file is stored on a third-party service. Import screen offers preview cancellation and transaction rollback on failure, but a full persistent import-job history and one-click rollback of a successful import are not yet implemented. Audit logs exist for draft/requirement transactions. Do not mistake review candidates for actual scheduled classes.
- Production Supabase/Edge credentials were not provided to test a live import. Run staging imports with fictional records, check audit/duplicate behavior, then use approved production data.
