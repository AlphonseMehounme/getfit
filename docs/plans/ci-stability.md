# CI stability: local Supabase start and the Progress budget (5 Dec 2026)

Asked by AL after PR #163, before P4-19.

## Problems seen

1. **Local Supabase failed to start in 3 of 5 CI job runs on #163.** The causes:
   - the image registry answered "Rate exceeded";
   - the CLI was then left with containers holding ports 54322 and 54324 ("address already in use").

   A rerun fixed each case, but it costs about 15 minutes per occurrence.
2. **Progress sits at the edge of the performance budget (D96).** It scored 91, 86 and 92 in CI on unchanged code.
   Its total blocking time doubles on a slow runner.

## Changes

- **`scripts/ci/start-supabase.sh`**, used by the 3 jobs that start Supabase:
  - up to 3 attempts;
  - between attempts: `supabase stop`, remove the project's leftover containers, then wait 30 s and 60 s;
  - a real failure still fails the job.
- **Charts draw only when they near the screen** (`WhenInView`, an IntersectionObserver with a 300 px margin), and
  Recharts is loaded on demand (`next/dynamic`).
  - A placeholder keeps the drawing's height (no CLS).
  - The figure's summary and data table are always rendered (PRD §12).
- **The Progress JavaScript baseline is lowered** to the new measurement, so the saving can't quietly grow back.

## Rules

D96, D110 (thresholds unchanged), PRD §6.8 and §12 (charts and their text alternatives), AGENTS §2 (no new dependency).

## Results (local, median of 3)

| Progress | Score | TBT | JavaScript |
|---|---|---|---|
| `main` | 98 | 154 ms | 408 KB |
| Recharts on demand only | 97 | 178 ms | 414 KB |
| + drawn when in view (this PR) | 99 | 81 ms | 298 KB |

On-demand loading alone didn't help, because the test user's Progress draws a chart during the load. Deferring the
drawing until it's near the screen is what removes the work.

## Known limitation

Lighthouse doesn't scroll, so the cost of drawing a chart isn't measured. A real user pays it when scrolling down, as
its own task that doesn't block the load.
