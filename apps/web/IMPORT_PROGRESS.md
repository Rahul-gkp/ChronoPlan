# Import checkpoint

Implemented:
- XLSX and CSV parsing, workbook sheet/header selection, alias mapping, normalized row templates, merged matrix extraction, editable paginated preview, review CSV export.
- PDF.js rectangular-grid/text candidate extraction, candidate confidence, source coordinates, exact mapping replacements, verified defaults, explicit per-row inclusion. Both real PDF layouts reviewed locally; none shipped.
- Master duplicate detection and bulk insert, requirements RPC, timetable deterministic preflight plus atomic expected-revision database save.
- Operator sees timetable import only.
- Unit tests and private fixture tests; source data excluded.

Remaining: full persistent account-level import history, rollback of committed batches, native legacy XLS and OCR, exhaustive special-cell extraction, full live Supabase/browser workflow tests. Detailed guide docs/IMPORT.md.
