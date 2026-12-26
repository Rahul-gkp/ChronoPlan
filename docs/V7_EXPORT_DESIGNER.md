# V7 timetable export designer and student QR

Available to timetable workspace editors in both V7 editions; no student accounts.

## Design an export (administrator / manager / operator)

1. Open **Export designer** from the workspace navigation. Choose a week and an actual schedule version. Drafts and historical versions are labelled **INTERNAL COPY**; export does not publish anything.
2. Use branch, batch and teacher filters. These intersect, and a combined lesson stays one record in the session list. Choose **Session list** for a compact schedule or **Weekly batch matrix** to group equal timestamp intervals by batch. Combined lessons appear in affected batch columns; sessions without batches have an explicit matrix column. A wide batch matrix splits into paper-width groups.
3. Set A4 or A3, portrait/landscape, font family and size, a colour theme (including session-type colours), full names or codes, title and footer. Optional teacher/classroom/status labels, cancelled sessions, legend, and extra branch sheets (Excel only) are under design controls.
4. Inspect the preview. **Print / Save as PDF** uses the browser print dialogue (Chrome/Edge: choose Save as PDF). Confirm the selected paper/orientation and allow background graphics if the browser overrides colours. Turn off browser-generated headers/footers if desired. Printed footer text appears at the end of each matrix group; page numbering can be enabled by the print dialogue.
5. **Download Excel** creates a real editable XLSX: rows/cells, styled header, wrapped text, frozen headings, page setup, and filtered session-list tables. Matrix exports also include an editable normalized session-list worksheet; optional branches each get their own session-list worksheet. The workbook has a legend when enabled.

The designer uses the records and current resource titles visible to an authorized editor, not a separate historical publication snapshot. Do not share an internal edition publicly. No teacher email, phone or alias lists are exported. Teacher-facing statuses distinguish scheduled and reported actuals (not individual attendance). For a safe student version, use the published public links as before. Printing is browser-native: custom paper sizes are A4/A3; no claim of pixel-identical Excel/print pagination or automatic perfect printing for very long free-text titles.

## Give students a timetable QR code

1. Publish the approved timetable, then Settings → Public batch links → enable the relevant batch.
2. **Show QR code** appears only for a currently enabled server-returned public link. Open the code and choose **Download QR (SVG)** if you want to print or share it. Students scan it with their phone camera and open the same login-free public timetable.
3. The optional public weekly master link has its own QR, visible only when separately enabled. This is broader than a batch link, so use with the same privacy caution.
4. Revocation still happens through the existing link settings; a printed QR is only a link, not an offline student database. Old codes stop resolving future published fetches when that token is revoked. Copy/print cannot be recalled, and a cached previously loaded timetable is governed by existing stale-cache behaviour.

QR generation runs locally using the vendored MIT qrcode-generator 1.4.4; no QR network service or third-party analytics, and no new backend migration. It encodes the exact same-origin URL including GitHub Pages repository base path. Private/admin URLs, external sites, board URLs, query/fragment/credential URLs are rejected by the QR component.

## Verification

`npm --prefix apps/web test -- --run src/v7Exports.test.ts src/v7Qr.test.ts` (or run Vitest directly from apps/web).
Unit fixtures check intersecting filters, accurate Asia/Kolkata times, combined/unassigned matrix columns, privacy, configurable Excel page layout and workbook write/read roundtrip, unique worksheet names, QR URL route restrictions and quiet zone. Fictional nested batch/master URLs were independently decoded from the generated QR matrix by jsQR in a local test. No real student data, live publication, external service or browser printer was used.
