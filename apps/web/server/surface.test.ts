import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// P4-14 · D99 / AGENTS §5.4, §12: every way into the server is reviewed. Server actions and route handlers are the
// app's public surface: each one hands its input to a service, which validates it with Zod before touching the
// database. A new file fails this test until it is reviewed and added here.

const WEB = join(__dirname, '..');

/** Reviewed: each calls a service that validates its input (or, for the routes noted, takes none). */
const SERVER_ACTIONS = [
  // D111–D122: every action goes through the community service, which validates with Zod and rate-limits.
  'app/(app)/community/actions.ts',
  'app/(app)/profile/actions.ts',
  'app/(app)/programme/actions.ts',
  'app/(app)/progress/actions.ts',
  'app/(app)/progress/review/[weekStart]/actions.ts',
  'app/(app)/start/actions.ts',
  'app/(app)/train/actions.ts',
  'app/(app)/train/runs/actions.ts',
  'app/(app)/update-password/actions.ts',
  'app/(auth)/actions.ts',
  'app/(onboarding)/onboarding/actions.ts',
];

const ROUTE_HANDLERS = [
  // D92: GET only, the signed-in user's own data, rate-limited.
  'app/api/export/route.ts',
  // D89: the outbox; every write is validated by kind in the sync service, rate-limited.
  'app/api/sync/route.ts',
  // PRD §6.1: the email link; its token is verified by Supabase Auth.
  'app/auth/confirm/route.ts',
  // D95: serves the built service worker; no input beyond the path.
  'app/serwist/[path]/route.ts',
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

const files = ['app', 'components', 'lib', 'server'].flatMap((dir) => sourceFiles(join(WEB, dir)));
const rel = (path: string) => relative(WEB, path);
const source = (path: string) => readFileSync(join(WEB, path), 'utf8');

describe('the server’s public surface (P4-14, D99)', () => {
  it('every server action file is reviewed', () => {
    const withActions = files.filter((f) => /['"]use server['"]/.test(readFileSync(f, 'utf8')));
    expect(withActions.map(rel).sort()).toEqual([...SERVER_ACTIONS].sort());
  });

  it('every route handler is reviewed', () => {
    const routes = files.filter((f) => /\/route\.ts$/.test(f));
    expect(routes.map(rel).sort()).toEqual([...ROUTE_HANDLERS].sort());
  });

  it('none reaches the database except through a service (AGENTS §5.4)', () => {
    for (const path of [...SERVER_ACTIONS, ...ROUTE_HANDLERS]) {
      expect(source(path), path).not.toMatch(/from ['"]@\/server\/(repositories|db)\//);
      expect(source(path), path).not.toMatch(/\.from\(['"]/);
    }
  });
});
