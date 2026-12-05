# Performance budget (D96, D110)

## The budget

Lighthouse, on a mobile profile with **real** slow-4G throttling (150 ms RTT, 1.6 Mbps, 4× slower CPU; D110), audits
**Today**, the **workout screen** and **Progress** for a signed-in user, 3 times each. The median must:

- score **≥ 90** for performance;
- paint the largest element (LCP) within **2.5 s**;
- load no more **JavaScript** than its baseline in `perf/baseline.json` **+ 10%**.

The field side (real users, Sentry) is in `docs/runbooks/alerts.md`: Today's p75 LCP alerts over 1.5 s.

## Where it runs

- **CI:** the "Performance budget" job on every pull request (`.github/workflows/ci.yml`). The job summary has a table
  per page, and the full Lighthouse reports are in the `lighthouse-reports` artifact.
- **Locally:**

  ```sh
  pnpm db:start
  eval "$(pnpm exec supabase status -o env | grep -E '^(API_URL|PUBLISHABLE_KEY)=')"
  export NEXT_PUBLIC_SUPABASE_URL=$API_URL NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$PUBLISHABLE_KEY
  pnpm build
  CI=1 pnpm perf:check            # PERF_RUNS=1 for a quick look
  ```

  Reports land in `perf/reports/` (ignored by git). A laptop under load measures slower than CI, so CI is the
  reference.
- **Supabase in CI** starts through `scripts/ci/start-supabase.sh`. GitHub's runners sometimes fail to pull an image
  ("Rate exceeded") and then to bind a port ("address already in use"). The script stops and removes the stack and
  retries, up to 3 times. A real failure, such as a broken migration, still fails every attempt.

## How it works

`perf/lighthouse.spec.ts` (with `perf/playwright.config.ts`):
1. Starts the production server with the end-to-end environment.
2. Signs a new user up, enrols them on Monday 23 Nov 2026 (the test clock, D30) and starts Strength A, using the
   end-to-end helpers.
3. Runs Lighthouse in the same browser through its debugging port, so the session carries over, and sends the same
   clock header.

The pass and fail rules are pure functions in `perf/budget.ts`, unit-tested.

## When it fails

1. Open the failing page's report from the artifact. "LCP breakdown" shows the largest element and where its time went.
2. **Fix the code, never the thresholds.** Examples so far:
   - the workout's exercise image is the largest paint, so it loads eagerly at high priority (`ExerciseMedia eager`);
   - Today and Progress keep their loading skeletons. With real throttling, their streamed content paints in about
     1.5 s.
   - **Charts draw only when they near the screen** (`components/ui/charts/in-view.tsx`), and Recharts is loaded only
     then (`next/dynamic`). Progress scored 86 to 92 in CI while its charts were drawn during the load. A placeholder
     keeps each drawing's height, so nothing shifts, and every chart's summary and table are there from the start.
     Lighthouse doesn't scroll, so drawing a chart isn't in the measurement; on a phone it happens later, as its own
     task, when the user scrolls down.
3. **JavaScript over the limit:** find what grew (the report's "Reduce unused JavaScript", or the build output). Split
   or defer it.

## Raising the JavaScript baseline

Only on purpose, for example a feature that needs a library, in its own commit with the reason in the PR:

```sh
CI=1 PERF_UPDATE_BASELINE=1 pnpm perf:check
git add perf/baseline.json
```

The baseline was first measured on 5 Dec 2026 (P4-17): Today 319 KB, the workout screen 330 KB, Progress 408 KB of
scripts transferred. On 5 Dec 2026 Progress was **lowered** to 298 KB, after its charts were deferred, so the saving
can't quietly grow back. A baseline goes down by editing `perf/baseline.json` the same way.

## The Firefox "preloaded but not used" font warning

`next/font` preloads Inter. In Chrome's Lighthouse trace the file is fetched once, early (about 0.1 s), at high
priority, and used by the page's text, so the preload does its job. Firefox's console warning appears to be Firefox
over-reporting this preload. No change is made for it.
