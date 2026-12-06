# GetFit

A responsive web app and PWA that combines strength training and running in one structured, recovery-aware
programme. Every day it tells you what to train and how. It records what you did, shows your progress, and helps you
decide each week whether to push, maintain or recover.

The launch programme is "Force, muscle & endurance — 8 weeks": three bodyweight strength sessions, a recovery day and a
long run each week, for a pull-up bar and bodyweight. The app is in French and English.

**Status:** Phases 0 to 4 are built, and the app is in an open, unlisted beta (D100). What it does, its known
limitations and what was still open at handover are in [docs/delivery.md](docs/delivery.md).

## Quick start

You need Node.js 26 (see `.nvmrc`), pnpm 12 and Docker.

```sh
npm install -g pnpm@12.21.0          # once; Node 26 no longer ships Corepack
pnpm install
pnpm db:start                        # local Supabase in Docker: applies the migrations and the content seed
cp .env.example apps/web/.env.local  # then set NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (see below)
pnpm dev                             # http://localhost:3000
```

The publishable key is `PUBLISHABLE_KEY` in `pnpm exec supabase status`. Sign-up emails are not sent locally: open
them in Mailpit at http://127.0.0.1:54324.

The full setup, every test suite and troubleshooting are in [docs/local-setup.md](docs/local-setup.md).

## Commands

| Command | Purpose |
|---|---|
| `pnpm dev` | Run the web app locally |
| `pnpm build` | Production build of the web app (runs the media check first) |
| `pnpm lint` | ESLint and Prettier check (`pnpm format` fixes formatting) |
| `pnpm typecheck` | `tsc --noEmit` across the workspace |
| `pnpm test` | Vitest: unit and integration tests, with the coverage gate |
| `pnpm test:db` | Vitest against local Supabase: services, constraints, RLS isolation, rate limits, the purge job |
| `pnpm test:e2e` | Playwright, mobile (360 px) and desktop (1440 px) projects, with axe |
| `pnpm perf:check` | Lighthouse performance budget on the production build (`pnpm build` first) |
| `pnpm media:check` | Exercise media QA against `content/media/manifest.json` |
| `pnpm seed:generate` | Regenerate `supabase/seed.sql` from `content/` |
| `pnpm db:start` / `pnpm db:stop` | Start or stop local Supabase |
| `pnpm db:reset` | Reapply every migration and the seed to the local database |
| `pnpm db:types` | Regenerate `apps/web/server/db/types.ts`; commit it after any schema change |

Before a pull request: `pnpm lint && pnpm typecheck && pnpm test`, plus `test:db` for schema work, `test:e2e` for the
core loop and `media:check` for media (AGENTS §4). CI runs all of them, and the performance budget too.

## Documentation

| Document | What it covers |
|---|---|
| [docs/PRD.md](docs/PRD.md) | The product spec: business rules (BR-1 … BR-27) and decisions (D1 …). It wins over every other document. |
| [AGENTS.md](AGENTS.md) | The working agreement for every agent and human: stack, layout, rules, workflow |
| [docs/architecture.md](docs/architecture.md) | How the app is built and where to change what |
| [docs/local-setup.md](docs/local-setup.md) | Local development and tests in detail |
| [docs/delivery.md](docs/delivery.md) | The delivery package: features, known limitations, open items |
| [docs/runbooks/production-deployment.md](docs/runbooks/production-deployment.md) | Deploying production (the beta) |
| [docs/runbooks/preview-deployment.md](docs/runbooks/preview-deployment.md) | The hosted Supabase project and Vercel previews |
| [docs/runbooks/](docs/runbooks/) | Alerts, performance, accessibility audit, security review, account deletion |
| [docs/decisions/](docs/decisions/) | Architecture decision records (ADRs) |
| [docs/plans/](docs/plans/) | The plan of each phase and task, as approved |

## Layout

```
apps/web/          Next.js App Router app: routes, components, services, repositories, offline, messages
packages/domain/   pure TypeScript business rules and their tests
content/           programme, exercise and media source data (FR/EN), and their schemas
supabase/          migrations, generated seed, local config, auth email templates
e2e/               Playwright tests
tests/db/          database tests against local Supabase
perf/              Lighthouse performance budget
scripts/           media check and CI helpers
docs/              PRD, architecture, plans, decisions, runbooks
```
