# Local setup

How to run GetFit and its tests on your own machine. The short version is in the [README](../README.md).

## 1. Prerequisites

| Tool | Version | Note |
|---|---|---|
| Node.js | 26 (`.nvmrc`) | `package.json#engines` refuses other majors |
| pnpm | 12 (exact version in `package.json#packageManager`) | `npm install -g pnpm@12.21.0`; Node 26 no longer ships Corepack |
| Docker | Any recent Docker Desktop or Engine | Runs local Supabase |

The Supabase CLI is a pinned dev dependency: always call it as `pnpm exec supabase …`, never as a global install.

## 2. First run

```sh
pnpm install
pnpm db:start
cp .env.example apps/web/.env.local
pnpm dev
```

- **`pnpm db:start`** starts local Supabase: Postgres, Auth, Storage and Mailpit. It applies every migration in
  `supabase/migrations/` and then the content seed (`supabase/seed.sql`). The first start pulls the Docker images and
  takes a few minutes.
- **`apps/web/.env.local`** is the file Next.js reads, in the app folder rather than the repository root. Every
  variable is documented in [`.env.example`](../.env.example). Locally, only these matter:

  | Variable | Local value |
  |---|---|
  | `NEXT_PUBLIC_SUPABASE_URL` | `http://127.0.0.1:54321` (already set) |
  | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `PUBLISHABLE_KEY` from `pnpm exec supabase status` |
  | `SUPABASE_SECRET_KEY` | `SECRET_KEY` from the same command; needed only to try account deletion |
  | `APP_ORIGIN` | `http://localhost:3000` (already set) |

  Leave the Sentry and PostHog keys empty: monitoring and analytics are then off. Leave `RATE_LIMIT_SECRET` empty
  too: development uses a fixed local value. Leave `GETFIT_RELEASE` empty, which means beta.
- **`pnpm dev`** serves the app at http://localhost:3000.

## 3. Using the app locally

- **Sign up** at http://localhost:3000/sign-up. The confirmation email lands in **Mailpit** at http://127.0.0.1:54324;
  open the link there. Password-reset emails land there too. The email templates are in `supabase/templates/`.
- **The local database starts empty of users.** The seed holds only content: the programme and the 19 exercises.
  It never holds users or history (AGENTS §7).
- **Supabase Studio** (http://127.0.0.1:54323) shows the local tables. Your local rows are yours to inspect. Never
  edit history by hand to "test" a feature; log it through the app.
- **Trying a given day (the test clock, D20, D30).** The app reads time from one injected clock (ADR 0002). An
  override is honoured only under `NODE_ENV=test` (and on Vercel previews), never under a plain `pnpm dev`. To run the
  app on a chosen day, start the dev server as the end-to-end tests do. Under `NODE_ENV=test`, Next.js reads
  `.env.test` rather than `.env.local`, so pass the variables on the command line:
  ```sh
  eval "$(pnpm exec supabase status -o env | grep -E '^(API_URL|PUBLISHABLE_KEY)=')"
  NODE_ENV=test NEXT_PUBLIC_SUPABASE_URL=$API_URL NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$PUBLISHABLE_KEY \
    APP_ORIGIN=http://localhost:3000 GETFIT_TEST_NOW=2026-11-23T08:00:00+01:00 pnpm dev
  ```
- **The service worker** (offline, D95) is off under `pnpm dev` unless `NEXT_PUBLIC_GETFIT_SERVICE_WORKER=on`. To
  try offline for real, use a production build (`pnpm build && pnpm --filter @getfit/web start`), which always
  registers it. Unregister it in the browser's dev tools when you go back to `pnpm dev`.
- **Exercise media** in development are the prototype placeholders (D18, D81) or the category fallback. They are
  resolved by slug through `content/media/manifest.json` only (AGENTS §8).

## 4. Changing content or the schema

- **Programme and exercises** live in `content/` (JSON, FR and EN). After a change:
  1. run `pnpm seed:generate`, which validates the content and rewrites `supabase/seed.sql` (ADR 0005);
  2. then run `pnpm db:reset`.

  CI fails if the committed seed is stale.
- **Schema:** add a new file in `supabase/migrations/`; never edit an applied one. Enable RLS in the same migration.
  Then run, in order:
  1. `pnpm db:reset`;
  2. `pnpm db:types`;
  3. commit the regenerated `apps/web/server/db/types.ts`;
  4. add an isolation test in `tests/db/` (AGENTS §6).
- **Media:** a new or renamed image needs a manifest entry and a passing `pnpm media:check` (AGENTS §8).

## 5. Tests

| Suite | Command | Needs | Notes |
|---|---|---|---|
| Unit and integration | `pnpm test` | Nothing running | Vitest projects `domain`, `web` and `content`; every file listed under `coverage.include` in `vitest.config.ts` must stay at 100% coverage |
| Database | `pnpm test:db` | `pnpm db:start` | Services against real Postgres, RLS isolation for every user table, constraints, rate limits, the purge job. Reads the URLs and keys from `supabase status`. |
| End-to-end | `pnpm test:e2e` | `pnpm db:start` | Playwright, `mobile` (360 px) and `desktop` (1440 px), with axe. Starts its own server on port 3100. |
| Media | `pnpm media:check` | Nothing | Also runs before every `pnpm build` |
| Performance | `pnpm perf:check` | `pnpm db:start`, then `pnpm build` | Lighthouse on Today, the workout screen and Progress ([runbook](runbooks/performance.md)) |

Useful variants:

- **One Vitest file, quickly:** pass its path relative to `apps/web` and turn coverage off:
  `pnpm vitest run --project web --coverage.enabled=false components/today/dashboard.test.tsx`.
- **First E2E run:** install the browser once with `pnpm exec playwright install chromium`.
- **E2E the way CI runs it (the production build):** build with the local Supabase values, then set `CI=1`:
  ```sh
  eval "$(pnpm exec supabase status -o env | grep -E '^(API_URL|PUBLISHABLE_KEY)=')"
  export NEXT_PUBLIC_SUPABASE_URL=$API_URL NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$PUBLISHABLE_KEY
  pnpm build
  CI=1 pnpm test:e2e
  ```
  Without `CI`, Playwright reuses a dev server already running on port 3100, or starts one.
- **One E2E spec or project:** `pnpm test:e2e e2e/offline.spec.ts --project=mobile`.
- **E2E traces** of failed tests are kept in `test-results/`; open one with `pnpm exec playwright show-trace <zip>`.

The E2E tests sign up their own users through the real auth (D8, D29). Each test picks its own day through the
`x-getfit-test-now` header (D30) and its own IP through `x-getfit-test-ip` (D101), so the rate limits stay on.

## 6. Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `Local Supabase is not running. Start it with pnpm db:start.` | The DB and E2E tests read the stack from `supabase status`. Start Docker, then `pnpm db:start`. |
| `db:start` fails with "address already in use" | Another Supabase stack or an old container holds the ports (54321–54324). Run `pnpm db:stop`, then `docker ps` to find what is left. |
| `db:start` fails while pulling images | Usually a registry rate limit or a network blip. Run it again; CI retries it three times (`scripts/ci/start-supabase.sh`). |
| The app says the publishable key is missing | `apps/web/.env.local` is missing or the key is empty; see section 2. |
| No confirmation email arrives | Locally, emails go to Mailpit (http://127.0.0.1:54324), never to a real inbox. |
| `browserType.launch: Executable doesn't exist` | `pnpm exec playwright install chromium`. |
| E2E tests time out on a busy machine | Run fewer workers: `pnpm test:e2e --workers=1`. |
| The app under `pnpm dev` serves stale pages or the offline page | A service worker from a production build is still registered. Unregister it in dev tools (Application → Service workers). |
| `pnpm typecheck` fails after a migration | Regenerate the types: `pnpm db:types`. |
| CI fails on "Generated seed is up to date" | Run `pnpm seed:generate` and commit `supabase/seed.sql`. |
