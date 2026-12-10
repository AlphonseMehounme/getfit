# Architecture

How GetFit is built, and where to change what. The product rules are in the [PRD](PRD.md). The working rules every
change follows are in [AGENTS.md](../AGENTS.md). The reasoning behind the main choices is in the
[ADRs](decisions/). This document links to them rather than repeating them.

## 1. The shape

GetFit is a **modular monolith**:
- one Next.js app (App Router) on Vercel;
- one Supabase project (Postgres, Auth, Storage) in the EU;
- a pure TypeScript package, `@getfit/domain`, that holds every business rule.

The browser writes only through the app's server layer. Every database query runs with the user's own session, so Row
Level Security applies to all of them.

```mermaid
flowchart LR
  subgraph Device
    UI[Pages and components]
    SW[Service worker<br/>Serwist]
    IDB[(IndexedDB<br/>Dexie outbox)]
  end
  subgraph Vercel["Next.js on Vercel"]
    RSC[Server Components<br/>reads]
    ACT[Server Actions<br/>and /api routes]
    SVC[Services<br/>Zod, orchestration]
    DOM["@getfit/domain<br/>pure rules"]
    REPO[Repositories<br/>typed queries]
  end
  subgraph Supabase["Supabase (EU)"]
    AUTH[Auth]
    PG[(Postgres<br/>RLS on every user table)]
  end
  UI --> RSC
  UI --> ACT
  UI -- workouts and runs --> IDB
  IDB -- /api/sync --> ACT
  SW -. caches shell, pages, media .- UI
  RSC --> SVC
  ACT --> SVC
  SVC --> DOM
  SVC --> REPO
  REPO -- user's session --> PG
  ACT --> AUTH
  SVC -. events, IDs only .-> PH[PostHog EU]
  UI -. errors .-> SEN[Sentry EU]
  ACT -. errors .-> SEN
```

## 2. The layers

| Layer | Where | Its one rule |
|---|---|---|
| Routes | `apps/web/app/` | Load data through a service and render it. No business logic, no direct database calls. |
| Components | `apps/web/components/ui/` (design system), `components/<feature>/` | Presentation only. Every string comes from `messages/fr.json` and `messages/en.json`. |
| Services | `apps/web/server/services/` | Validate input with Zod (the same schemas as the forms, `lib/validation/`), call the domain, read and write through repositories, return typed results. |
| Domain | `packages/domain/src/` | Pure functions: no I/O, no `Date.now()`. Time is passed in. Each rule carries its BR or D number and is tested at 100% coverage. |
| Repositories | `apps/web/server/repositories/` | Typed queries on the generated types (`server/db/types.ts`), with the user's session. |
| Offline | `apps/web/lib/offline/` | The device's copy, the outbox, the sync client and the device-side start rules. |

The domain is split by area:

| Area | Folder |
|---|---|
| Schedule engine (BR-1 … BR-4) | `schedule/` |
| Statuses and missed timing (BR-5 … BR-8) | `status/` |
| Rescheduling (BR-9 … BR-13) | `recovery/` |
| Prescriptions and deload (BR-14 … BR-17) | `prescription/` |
| Pace, speed and units (BR-20 … BR-23) | `running/`, `units/` |
| Adherence and counts | `metrics/` |
| Workout logic | `workout/` |
| Progress and records | `progress/` |
| Weekly review, insights, recommendations and suggestions | `review/` |
| Sync conflict rules | `sync/` |
| Onboarding | `onboarding/` |
| Library search | `library/` |
| Local time | `time/` |

A test (`purity.test.ts`) fails if the domain gains a runtime dependency beyond date-fns and Zod, or depends on a framework or a database client.

**One calculation, one implementation** (AGENTS §5.3). Today, Progress, the weekly review and the export show the same
numbers because they call the same domain functions.

## 3. One request, end to end: logging a set

- **On the workout screen**, a tap on "done as planned" calls the screen's `logSet` action (`lib/hooks/use-set-logging.ts`).
- **On the device first (BR-6, D87, D89).** `lib/offline/workout-actions.ts` writes the set to the device's copy of
  the workout and adds it to the outbox in IndexedDB. The set has an ID made on the device. The set counts as saved
  from that moment, and the quiet indicator says "Saved on this device".
- **Then to the server.** The sync client (`lib/offline/sync-client.ts`) sends the outbox in order to `POST
  /api/sync`:
  - on reconnect;
  - when the app comes back into view;
  - every 60 s while online.

  Each write carries its `clientUpdatedAt`.
- **On the server**, the request passes through these steps:
  - `server/services/sync-request.ts` checks the rate limit (D86) and validates the batch;
  - `sync-workout.ts` hands the set to `server/services/workout.ts`, which an online server action would use too;
  - the domain checks the rules as of the write's own time (D102);
  - the repository upserts the set by its ID, so a retry never duplicates it.
- **The answer** settles each write. A write the server can't apply is kept in `sync_conflicts` and the device is told
  (D91, D103, D104). Once every write is settled, the indicator says "Synced".

A write that isn't part of a workout or a run (a reschedule, the weekly review, settings and so on) is a plain server
action. It needs a connection and says so when there is none (D87).

## 4. Data

- **The schema is the migrations** in `supabase/migrations/`. PRD §11 describes the model.
- **Content tables:**
  - programmes, weeks, days, session templates, exercises and their translations (ADR 0004);
  - they are read-only to users;
  - they are filled by `supabase/seed.sql`, which `pnpm seed:generate` builds from `content/` (ADR 0005).
- **User tables:**
  - each carries a `user_id`, with RLS enabled in the migration that creates it;
  - the policies are owner-only;
  - `tests/db/` holds an isolation test that lists every table.
- **IDs:** UUIDs. Records a user creates get their ID on the device, so offline retries are idempotent.
- **Units and time:** metres, seconds, kilograms and centimetres; `timestamptz` in UTC. Local dates are stored as dates
  computed in the user's time zone at write time.
- **Nothing derived is stored:** pace, age, "missed" and adherence are computed at read time.
- **History is immutable (BR-25).** A workout keeps a snapshot of the prescription it was logged against. User
  deletions are soft (`deleted_at`). A nightly `pg_cron` job purges what was soft-deleted more than 30 days ago, along
  with old rate-limit windows and sync conflicts (D94).
- **The service-role key** is used in one request path only: deleting an account (`server/db/admin.ts`, D93). Tests
  use it to create test users (D29).

## 5. Time

There is one clock: `apps/web/server/clock.ts` and `request-clock.ts` (ADR 0002). Domain functions take `now` and the
user's time zone as arguments. Weeks start on Monday (D5). A day is "missed" from local midnight after it (D6, D23).

For tests:
- `GETFIT_TEST_NOW` fixes the clock on a test server or a Vercel preview (D20);
- the `x-getfit-test-now` header sets it for one request in tests only (D30).

A production build fails if a test clock is set.

## 6. Offline and the PWA

- **The manifest and icons** are `app/manifest.ts` and `public/icons/`.
- **The service worker** is `app/sw.ts`, built with Serwist. It precaches the app shell, the offline page, the
  device workout and run pages, and the programme's exercise media. It keeps the pages a user has visited, network
  first (D95).
- **Starting a workout offline:** today's session, or a late one, starts from the "start kits" Today stores on the
  device (D90).
- **Writes that are offline-capable:** workouts and runs only (D87).
- **Conflicts:**
  - the latest `client_updated_at` wins (D91);
  - when two sessions fulfil one day, a completed one keeps the day and the other is kept unlinked (D104);
  - nothing synced is ever dropped (D103).

## 7. Cross-cutting concerns

| Concern | How | Where |
|---|---|---|
| Auth | Supabase email and password. `proxy.ts` refreshes the session and denies every non-public route by default. Pages check the user again. | `proxy.ts`, `lib/auth/`, `server/services/auth.ts` |
| i18n | next-intl, `fr` and `en`. The browser language is used, with French as the fallback, and it can be changed in Settings (D15, ADR 0003). | `i18n/`, `messages/` |
| Media | Resolved by exercise slug through `content/media/manifest.json` only, with a category fallback otherwise. `media:check` runs before every build. `GETFIT_RELEASE=public` blocks placeholders (D81). | `content/media/`, `lib/media/`, `scripts/media-check.ts` |
| Analytics | PostHog EU, sent from the server only, with IDs and counts only (ADR 0006) | `lib/observability/analytics.ts` |
| Errors and alerts | Sentry EU with personal fields scrubbed. Alert tags are listed in [alerts](runbooks/alerts.md) (D97). | `instrumentation*.ts`, `lib/observability/` |
| Rate limits | A fixed window in Postgres (`hit_rate_limit`), with keys hashed with `RATE_LIMIT_SECRET` (D86) | `server/rate-limit.ts` |
| Security headers | CSP, HSTS, frame-ancestors, referrer policy and cookie flags (D99) | `server/config/security-headers.ts` |
| Release mode | `GETFIT_RELEASE` (`beta` or `public`) controls the Beta label and the placeholder check (D81, D100) | `server/config/release.ts` |
| Design | Tokens as CSS variables, cobalt accent; green, amber and red are kept for status (D16) | `app/globals.css`, `lib/design/`, `components/ui/` |

## 8. Tests and CI

| Level | Tool | Where |
|---|---|---|
| Domain, components, services with fakes | Vitest (`domain`, `web`, `content` projects), 100% coverage on the listed folders | next to the code (`*.test.ts(x)`) |
| Database: services on real Postgres, RLS isolation, constraints, the purge job | Vitest against local Supabase | `tests/db/` |
| End to end, mobile and desktop, axe in both themes | Playwright | `e2e/` |
| Media QA | `media:check` and the library E2E | `content/schema/media-check.ts` |
| Performance budget (D96, D110) | Lighthouse | `perf/` |

CI (`.github/workflows/ci.yml`) runs four jobs on every pull request:
- lint, typecheck, unit tests and the media check;
- migrations, generated types and seed up to date, then the database tests;
- build and end-to-end tests;
- the performance budget.

Vercel builds a preview for every pull request.

## 9. Where to change what

| To change… | Change… | And add… |
|---|---|---|
| A business rule | `packages/domain` (after a D-number in the PRD) | A test named after the BR or D number |
| What a screen shows | Its route in `app/` and its components | Strings in both `messages/*.json`; component tests; E2E if it's on the core loop |
| A write | A service in `server/services/` with its Zod schema; a server action or route | Integration test in `tests/db/` |
| The schema | A new migration with RLS | `pnpm db:types`; an isolation test |
| The programme or an exercise | `content/`, then `pnpm seed:generate` | The content checks run in `pnpm test` |
| An exercise image | The file and its manifest entry | A passing `pnpm media:check` |
| An environment variable | Its use, plus `.env.example` | The production runbook's variable table |
