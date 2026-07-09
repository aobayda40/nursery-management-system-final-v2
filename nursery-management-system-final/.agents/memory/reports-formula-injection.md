---
name: Reports module formula injection
description: All CSV and Excel exports from user-controlled fields need OWASP spreadsheet formula injection sanitization
---

**Rule:** Any string exported to CSV or Excel from user-supplied fields (supplier names, project names, locations, plant names, etc.) must be sanitized against formula injection before writing.

**Why:** Spreadsheet apps (Excel, Google Sheets, LibreOffice) treat strings starting with `=`, `+`, `-`, `@`, `\t`, or `\r` as formula/command starters. A malicious supplier named `=HYPERLINK("http://evil.com","click")` would execute when a user opens the export.

**How to apply:** The `sanitizeForSpreadsheet()` function in `artifacts/api-server/src/lib/reports/export.ts` handles this centrally — it prefixes dangerous leading characters with `'` (apostrophe), which is the OWASP-recommended neutralization. Both `toCsv()` and `toExcelBuffer()` call this before writing any cell value. Any new export format must call the same sanitizer.
