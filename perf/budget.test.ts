import { describe, expect, it } from 'vitest';
import { budgetFailures, jsLimit, kb, medianOf, type RunMetrics, summaryRow } from './budget';

const run = (over: Partial<RunMetrics> = {}): RunMetrics => ({
  score: 95,
  lcpMs: 1800,
  tbtMs: 100,
  cls: 0.01,
  jsBytes: 200_000,
  ...over,
});
const BASELINE = { '/today': { jsBytes: 200_000 } };

describe('the performance budget (P4-17, D96)', () => {
  it('the median of each metric, odd and even counts', () => {
    expect(medianOf([run({ score: 80 }), run({ score: 99 }), run({ score: 92 })]).score).toBe(92);
    expect(medianOf([run({ lcpMs: 1000 }), run({ lcpMs: 2000 })]).lcpMs).toBe(1500);
    expect(() => medianOf([])).toThrow('no Lighthouse runs');
  });

  it('a page within the budget passes', () => {
    expect(budgetFailures('/today', run(), BASELINE)).toEqual([]);
    // The boundaries pass: 90 exactly, 2.5 s exactly, baseline + 10% exactly.
    expect(
      budgetFailures('/today', run({ score: 90, lcpMs: 2500, jsBytes: 220_000 }), BASELINE),
    ).toEqual([]);
  });

  it('each limit fails on its own, with a reason', () => {
    expect(budgetFailures('/today', run({ score: 89 }), BASELINE)).toEqual([
      '/today: performance 89 < 90',
    ]);
    expect(budgetFailures('/today', run({ lcpMs: 2501 }), BASELINE)).toEqual([
      '/today: LCP 2501 ms > 2500 ms',
    ]);
    expect(budgetFailures('/today', run({ jsBytes: 220_001 }), BASELINE)).toEqual([
      '/today: JavaScript 214.8 KB > 214.8 KB (baseline 195.3 KB + 10%)',
    ]);
    expect(budgetFailures('/progress', run(), BASELINE)).toEqual([
      '/progress: no JavaScript baseline (add it to perf/baseline.json)',
    ]);
  });

  it('formats sizes and the summary row', () => {
    expect(jsLimit(1000)).toBe(1100);
    expect(kb(2048)).toBe('2.0 KB');
    expect(summaryRow('/today', run(), BASELINE, false)).toBe(
      '| /today | 95 | 1800 ms | 100 ms | 0.010 | 195.3 KB / 214.8 KB | ✅ |',
    );
    expect(summaryRow('/x', run(), BASELINE, true)).toContain('/ — | ❌ |');
  });
});
