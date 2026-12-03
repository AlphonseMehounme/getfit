import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// D93 / AGENTS §5.5: the service-role key bypasses RLS, so the app uses it in one place only: the account deletion.
// Any other file that imports the admin client fails this test.

const APP = join(import.meta.dirname, '..', '..');
const SKIP = new Set(['node_modules', '.next', 'public']);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (SKIP.has(entry.name)) return [];
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe('the service-role client (D93)', () => {
  it('is imported by the account deletion service only', () => {
    const importers = sourceFiles(APP)
      .filter((file) =>
        /from ['"](@\/server\/db\/admin|\.{1,2}\/(?:db\/)?admin)['"]/.test(
          readFileSync(file, 'utf8'),
        ),
      )
      .map((file) => relative(APP, file));
    expect(importers).toEqual(['server/services/account.ts']);
  });

  it('and no file outside server/db reads the secret key', () => {
    const readers = sourceFiles(APP)
      .filter((file) => readFileSync(file, 'utf8').includes('SUPABASE_SECRET_KEY'))
      .map((file) => relative(APP, file));
    expect(readers).toEqual(['server/db/admin.ts']);
  });
});
