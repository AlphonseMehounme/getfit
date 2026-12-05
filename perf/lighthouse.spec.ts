import { mkdtemp, mkdir, readFile, rm, writeFile, appendFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, expect, test } from '@playwright/test';
import lighthouse from 'lighthouse';
import en from '../apps/web/messages/en.json' with { type: 'json' };
import { MONDAY, startOnMonday, TEST_NOW_HEADER } from '../e2e/support/workout-flow';
import {
  type Baseline,
  budgetFailures,
  medianOf,
  type RunMetrics,
  SUMMARY_HEADER,
  summaryRow,
} from './budget';

// P4-17 · D96 / D110: Lighthouse on the production build, mobile, on Today, the workout screen and Progress, 3 runs
// each; the median is held to perf/budget.ts. D110: the throttling is real (`devtools`), with Lighthouse's own slow-4G
// numbers and a 4× slower CPU. Simulated throttling estimated a streamed page (its loading skeleton, then the content)
// as if the content waited for every script, which a real phone doesn't do. Playwright signs a new user
// in and starts Strength A on an injected Monday; Lighthouse audits the same browser through its debugging port, so it
// carries the session, and sends the same clock header.
//
// PERF_UPDATE_BASELINE=1 writes the measured JavaScript to perf/baseline.json instead of checking it (a deliberate
// commit, docs/runbooks/performance.md).

const ORIGIN = 'http://localhost:3100';
const PORT = 9333;
const RUNS = Number(process.env.PERF_RUNS ?? 3);

/** D110: Lighthouse's slow-4G profile (150 ms RTT, 1.6 Mbps), applied for real, with a 4× slower CPU. */
const MOBILE_SLOW_4G = {
  rttMs: 150,
  throughputKbps: 1.6 * 1024,
  requestLatencyMs: 150 * 3.75,
  downloadThroughputKbps: 1.6 * 1024 * 0.9,
  uploadThroughputKbps: 750 * 0.9,
  cpuSlowdownMultiplier: 4,
};
const BASELINE_FILE = join(import.meta.dirname, 'baseline.json');
const REPORTS = join(import.meta.dirname, 'reports');

interface Audit {
  numericValue?: number;
  details?: { items?: { resourceType?: string; transferSize?: number }[] };
}

function metricsOf(lhr: {
  categories: { performance?: { score: number | null } };
  audits: Record<string, Audit>;
}): RunMetrics {
  const value = (id: string) => lhr.audits[id]?.numericValue ?? Number.NaN;
  const scripts = lhr.audits['resource-summary']?.details?.items?.find(
    (item) => item.resourceType === 'script',
  );
  return {
    score: Math.round((lhr.categories.performance?.score ?? 0) * 100),
    lcpMs: value('largest-contentful-paint'),
    tbtMs: value('total-blocking-time'),
    cls: value('cumulative-layout-shift'),
    jsBytes: scripts?.transferSize ?? 0,
  };
}

test('D96: Today, the workout screen and Progress stay within the performance budget', async () => {
  const profile = await mkdtemp(join(tmpdir(), 'getfit-perf-'));
  const context = await chromium.launchPersistentContext(profile, {
    args: [
      `--remote-debugging-port=${PORT}`,
      // Lighthouse audits in its own tab: Chromium must never treat it as hidden (else NO_FCP, no paint at all).
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      '--disable-background-timer-throttling',
    ],
    baseURL: ORIGIN,
  });
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    await startOnMonday(page);
    await page.getByRole('button', { name: en.Today.action.start }).click();
    await expect(page).toHaveURL(/\/train\/[0-9a-f-]{36}$/);
    const workout = new URL(page.url()).pathname;
    // Signed in: Playwright's tab closes so Lighthouse's tab is the only one, in the foreground.
    await page.close();

    const pages = { '/today': '/today', '/train/[session]': workout, '/progress': '/progress' };
    await mkdir(REPORTS, { recursive: true });
    const measured: Record<string, RunMetrics> = {};
    for (const [name, path] of Object.entries(pages)) {
      const runs: RunMetrics[] = [];
      for (let i = 1; i <= RUNS; i++) {
        const result = await lighthouse(`${ORIGIN}${path}`, {
          port: PORT,
          output: 'html',
          logLevel: 'error',
          onlyCategories: ['performance'],
          throttlingMethod: 'devtools',
          throttling: MOBILE_SLOW_4G,
          extraHeaders: { [TEST_NOW_HEADER]: MONDAY },
        });
        if (!result) throw new Error(`Lighthouse returned nothing for ${path}`);
        if (result.lhr.runtimeError) throw new Error(`${path}: ${result.lhr.runtimeError.message}`);
        expect(new URL(result.lhr.finalDisplayedUrl).pathname, 'stayed signed in').toBe(path);
        runs.push(metricsOf(result.lhr as unknown as Parameters<typeof metricsOf>[0]));
        const file = `${name.replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '')}-${i}.html`;
        await writeFile(join(REPORTS, file), result.report as string);
      }
      measured[name] = medianOf(runs);
    }

    if (process.env.PERF_UPDATE_BASELINE === '1') {
      const baseline: Baseline = Object.fromEntries(
        Object.entries(measured).map(([name, m]) => [name, { jsBytes: m.jsBytes }]),
      );
      await writeFile(BASELINE_FILE, `${JSON.stringify(baseline, null, 2)}\n`);
    }
    const baseline = JSON.parse(await readFile(BASELINE_FILE, 'utf8')) as Baseline;
    const failures = Object.entries(measured).flatMap(([name, m]) =>
      budgetFailures(name, m, baseline),
    );
    const rows = Object.entries(measured).map(([name, m]) =>
      summaryRow(
        name,
        m,
        baseline,
        failures.some((f) => f.startsWith(`${name}:`)),
      ),
    );
    const summary = [
      `### Performance budget (D96) · median of ${RUNS}`,
      '',
      ...SUMMARY_HEADER,
      ...rows,
      '',
    ].join('\n');
    console.log(`\n${summary}`);
    if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, summary);
    expect(failures).toEqual([]);
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
});
