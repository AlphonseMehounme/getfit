# P4-17 · The performance budget (#133)

## Goal

D96: Lighthouse runs in CI on the production build, mobile with simulated 4G, on **Today**, the **workout screen** and
**Progress**. The budget:
- performance score ≥ 90;
- LCP ≤ 2.5 s;
- total JavaScript within the measured baseline + 10%.

The field side (Sentry's p75 LCP on Today, alert over 1.5 s) shipped in P4-15. This task also explains and, if it's
ours, fixes the font "preloaded but not used" warning seen on the preview.

## Rules involved

- **D96:** the budget.
- **PRD §6.3 AC:** Today under 1.5 s at p75, which is the field rule.
- **AGENTS §2:** a new dependency is stated in the PR.
- **AGENTS §4:** the CI job must pass before merge.

## Design

- **The three pages need a signed-in user, and the workout needs a started session.** The script creates its user the
  same way the E2E fixtures do: the service-role key, test code only (D29). It signs in, enrols on an injected Monday
  (the test clock, `NODE_ENV=test`, D20/D30) and starts Strength A. Then it measures:
  - `/today`;
  - `/train/<session>`;
  - `/progress`.
- **Tool (question 1):** Google's `lighthouse` package through its Node API, with **Playwright's own Chromium** (already
  in CI). Playwright signs in, and Lighthouse audits the same browser through its debugging port, so it carries the
  session cookie. That's one new dev dependency, and no second browser driver.
- **Settings:** Lighthouse's mobile preset: Moto G-class device, simulated slow 4G (150 ms RTT, 1.6 Mbps), 4× CPU
  slowdown. These are the "mobile with simulated 4G" D96 names.
- **Noise (question 4):** each page runs 3 times, and the **median** is compared with the budget.
- **JavaScript baseline (question 2):**
  - measured now from the same runs (script bytes transferred, per page);
  - stored in `perf/baseline.json` and reviewed like code;
  - the check fails above baseline × 1.10;
  - raising the baseline is a deliberate commit, with its reason in the PR.
- **Output:** a short table in the job summary (score, LCP, TBT, CLS, JS per page against the budget) and the full HTML
  reports as an artifact.

## CI (question 3)

A new job, **Performance budget**, on every pull request:
- it starts the local Supabase;
- it builds;
- it runs `pnpm perf:check`.

It adds about 4–5 minutes, running in parallel with the other jobs. It also runs locally with `pnpm perf:check`.

## Files

- `scripts/perf/check.ts`: setup, the Lighthouse runs, median, comparison, summary.
- `scripts/perf/budget.ts`: the budget and comparison logic, unit-tested (pure).
- `perf/baseline.json`.
- `package.json`: the `perf:check` script and the `lighthouse` dev dependency, pinned.
- `.github/workflows/ci.yml`: the job.
- The font fix, if the cause is ours: `app/layout.tsx` (`next/font` options).
- `docs/runbooks/performance.md`: how to run it, read it, and update the baseline.
- `vitest.config.ts`: coverage for `budget.ts`.

## Tests

- **Unit:** `budget.ts` covers the median, the pass and fail cases, the baseline + 10% boundary, and a missing
  baseline.
- **The job itself:** it passes on this PR. To check that it can fail, lower a threshold locally once and record the
  result in the PR.
- `lint`, `typecheck`, `test` (100%).

## Risks

- **Noisy CI runners:** the median of 3, Lighthouse's simulated throttling (not real throttling), and pages already
  light make a false failure unlikely. If it flakes, raise the run count; never lower the D96 thresholds.
- **The workout page is a client screen with media:** if it can't reach 90, the fix is in the code (split or defer),
  not in the budget.

## Answers (AL, 4–5 Dec 2026)

1. **Tool:** `lighthouse` through Playwright's browser.
2. **JavaScript baseline:** measured and committed (`perf/baseline.json`); a raise is a deliberate PR.
3. **When it runs:** every pull request.
4. **Runs per page:** 3, comparing the median.

## What the first measurement showed (5 Dec 2026)

- **Simulated throttling:** Today scored 85 with LCP 4.2 s, and Progress had LCP 2.6 s.
- **The cause:** their loading skeleton streams the content in after the data queries. Lighthouse's simulation
  modelled that late text as waiting on all 330 KB of scripts.
- **Without the skeleton:** they scored 100 and 93. But taps would then lose their instant loading state.
- **AL's choice:** keep the skeletons and measure with real throttling (D110).
- **Under real throttling:**
  - Today and Progress pass (99 and 98, about 1.5 s);
  - the workout screen failed at 2.73 s, because its exercise image, the largest paint, loaded lazily with no
    priority. It now loads eagerly at high priority (`ExerciseMedia eager`), and LCP is 1.51 s.
