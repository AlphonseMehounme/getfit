// P4-09 · D92: one CSV per table in the export, RFC 4180 (comma-separated, CRLF lines, a field quoted when it holds a
// comma, a quote or a line break, with its quotes doubled). Values are as stored (AGENTS §6): null is empty, jsonb and
// arrays are written as JSON. A text value that a spreadsheet would run as a formula gets a leading `'` (OWASP CSV
// injection); numbers are never changed, and export.json always holds the value unchanged.

/** A row as read from the database: column → value. */
export type ExportRow = Readonly<Record<string, unknown>>;

/** The characters a spreadsheet reads as the start of a formula. */
const FORMULA_START = /^[=+\-@\t\r]/;
const NEEDS_QUOTES = /[",\r\n]/;

function text(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return FORMULA_START.test(value) ? `'${value}` : value;
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

export function csvField(value: unknown): string {
  const field = text(value);
  return NEEDS_QUOTES.test(field) ? `"${field.replaceAll('"', '""')}"` : field;
}

/** The table as CSV: a header of its columns, then one line per row. An empty table is an empty file. */
export function toCsv(rows: readonly ExportRow[]): string {
  const [first] = rows;
  if (!first) return '';
  const columns = Object.keys(first);
  const lines = [
    columns.map(csvField).join(','),
    ...rows.map((row) => columns.map((column) => csvField(row[column])).join(',')),
  ];
  return `${lines.join('\r\n')}\r\n`;
}
