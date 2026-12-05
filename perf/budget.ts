// P4-17 · D96: the performance budget, as pure functions so they are unit-tested. A page passes when the median of
// its runs scores at least 90, paints its largest element within 2.5 s, and loads no more JavaScript than its baseline
// plus 10%. Measured by Lighthouse on mobile with simulated slow 4G (perf/lighthouse.spec.ts).

export const BUDGET = {
  minScore: 90,
  maxLcpMs: 2500,
  /** Total JavaScript may grow by 10% over the committed baseline before the check fails. */
  jsGrowth: 0.1,
} as const;

export interface RunMetrics {
  /** 0–100. */
  score: number;
  lcpMs: number;
  tbtMs: number;
  cls: number;
  /** Script bytes transferred. */
  jsBytes: number;
}

export type Baseline = Record<string, { jsBytes: number }>;

/** The median of each metric across the runs (each metric on its own). */
export function medianOf(runs: readonly RunMetrics[]): RunMetrics {
  if (runs.length === 0) throw new Error('no Lighthouse runs');
  const median = (pick: (r: RunMetrics) => number) => {
    const sorted = runs.map(pick).sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
  };
  return {
    score: median((r) => r.score),
    lcpMs: median((r) => r.lcpMs),
    tbtMs: median((r) => r.tbtMs),
    cls: median((r) => r.cls),
    jsBytes: median((r) => r.jsBytes),
  };
}

/** Every way the page breaks the budget; empty when it passes. */
export function budgetFailures(page: string, metrics: RunMetrics, baseline: Baseline): string[] {
  const failures: string[] = [];
  if (metrics.score < BUDGET.minScore) {
    failures.push(`${page}: performance ${metrics.score} < ${BUDGET.minScore}`);
  }
  if (metrics.lcpMs > BUDGET.maxLcpMs) {
    failures.push(`${page}: LCP ${Math.round(metrics.lcpMs)} ms > ${BUDGET.maxLcpMs} ms`);
  }
  const base = baseline[page];
  if (!base) {
    failures.push(`${page}: no JavaScript baseline (add it to perf/baseline.json)`);
  } else if (metrics.jsBytes > jsLimit(base.jsBytes)) {
    failures.push(
      `${page}: JavaScript ${kb(metrics.jsBytes)} > ${kb(jsLimit(base.jsBytes))} (baseline ${kb(base.jsBytes)} + 10%)`,
    );
  }
  return failures;
}

export const jsLimit = (baselineBytes: number) => Math.round(baselineBytes * (1 + BUDGET.jsGrowth));

export const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;

/** One Markdown table row for the CI summary. */
export function summaryRow(
  page: string,
  m: RunMetrics,
  baseline: Baseline,
  failed: boolean,
): string {
  const limit = baseline[page] ? kb(jsLimit(baseline[page].jsBytes)) : '—';
  return `| ${page} | ${m.score} | ${Math.round(m.lcpMs)} ms | ${Math.round(m.tbtMs)} ms | ${m.cls.toFixed(3)} | ${kb(m.jsBytes)} / ${limit} | ${failed ? '❌' : '✅'} |`;
}

export const SUMMARY_HEADER = [
  '| Page | Score (≥ 90) | LCP (≤ 2500 ms) | TBT | CLS | JavaScript / limit | |',
  '|---|---|---|---|---|---|---|',
];
