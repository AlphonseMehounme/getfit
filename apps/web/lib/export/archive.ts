import { strToU8, zipSync } from 'fflate';
import { type ExportRow, toCsv } from './csv';

// P4-09 · D92: the export's ZIP: `export.json` (every table, in database units) and one CSV per table, built in
// memory with fflate (one user's data is small). Each file's date is the export's, so the same data gives the same ZIP.

/** Bumped if the shape of export.json changes. */
export const EXPORT_FORMAT = 1;

export function exportJson(
  tables: Readonly<Record<string, readonly ExportRow[]>>,
  exportedAt: Date,
) {
  return JSON.stringify(
    { format: EXPORT_FORMAT, exported_at: exportedAt.toISOString(), tables },
    null,
    2,
  );
}

export function buildArchive(
  tables: Readonly<Record<string, readonly ExportRow[]>>,
  exportedAt: Date,
): Uint8Array {
  const files: Record<string, Uint8Array> = {
    'export.json': strToU8(exportJson(tables, exportedAt)),
  };
  for (const [table, rows] of Object.entries(tables)) files[`${table}.csv`] = strToU8(toCsv(rows));
  return zipSync(files, { mtime: exportedAt });
}

/** D92: `getfit-export-YYYY-MM-DD.zip`, dated in the user's zone. */
export const exportFilename = (localDate: string) => `getfit-export-${localDate}.zip`;
