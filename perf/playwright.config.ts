import { defineConfig } from '@playwright/test';
import base from '../playwright.config';

// P4-17 · D96: the performance budget runs Lighthouse against the production server only (`pnpm build` first), with
// the same environment as the end-to-end tests (local Supabase, NODE_ENV=test for the injected clock, D30).
const webServer = Array.isArray(base.webServer) ? base.webServer[0]! : base.webServer!;

export default defineConfig({
  ...base,
  testDir: '.',
  testMatch: 'lighthouse.spec.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 600_000,
  reporter: 'list',
  projects: [{ name: 'lighthouse' }],
  webServer: {
    ...webServer,
    command: 'pnpm --filter @getfit/web start --port 3100',
  },
});
