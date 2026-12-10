# P4-19 · The delivery package (#135)

## Goal

Hand over GetFit as a package someone else can pick up: run it locally, understand how it's built, deploy it, and
know what it does and doesn't do (PRD §15). The code, migrations, seed, tests, PWA config and `.env.example` already
exist. What's missing is the documentation that ties them together:

- **The README is still from Phase 1.** It points to the Phase 1 plan, says `media:check` "is added by P1-12", and
  lists neither `perf:check`, `seed:generate` nor `media:check`.
- **There is no architecture document.**
- **There is no list of implemented features and known limitations.** Each phase plan has its own limitations
  section, and the earlier ones are now out of date.

This is documentation only. No code, schema or behaviour changes.

## Rules involved

PRD §15 (the delivery package), §10 (architecture), §11 (data model), §12 (offline, security), §14 (phase exits);
AGENTS §5 (architecture rules), §12 (no secrets or personal data in docs).

## Files

| File | What | New? |
|---|---|---|
| `README.md` | What GetFit is; a five-minute quick start; every root command; a map of the docs; the project's status | Rewritten |
| `docs/architecture.md` | How it fits together (see below) | New |
| `docs/local-setup.md` | The full local setup (see below) | New |
| `docs/delivery.md` | The package's contents, the implemented features, the known limitations, and what's still open at handover | New |
| `docs/runbooks/preview-deployment.md` | Retitled from "Phase 1 milestone" to a general preview runbook; the Phase 1 check stays as one section | Edited |
| `docs/plans/phase-4.md` | P4-19 points to this plan | Edited |

The **deployment guide** is the two runbooks that already exist: `production-deployment.md` (written in P4-18) and
`preview-deployment.md`. The README and `delivery.md` link to them, rather than a third copy that would drift.

### `docs/architecture.md`

- **The shape:** a modular monolith. One Next.js app on Vercel, one Supabase project in the EU, and the pure domain
  package. A Mermaid diagram (GitHub renders it): browser and service worker → server actions and routes → services
  → domain and repositories → Postgres with RLS.
- **The layers**, each with its folder and its one rule:
  - routes and components only render;
  - services validate with Zod, then call the domain and the repositories;
  - the domain is pure, with an injected clock;
  - repositories use the user's session.
- **Following one request through the layers:** logging a set, online and then offline (outbox → `/api/sync` → the
  same service).
- **Data:**
  - content tables versus user tables;
  - RLS everywhere;
  - client-generated IDs;
  - soft deletion and the purge job;
  - history is immutable (BR-25).

  The doc points to PRD §11 and the migrations rather than repeating them.
- **Time:** the injected clock, local dates, and the test clock (D20, D30), with ADR 0002.
- **Offline:** the outbox (D89), starting offline (D90), conflicts (D91, D103, D104), and what Serwist caches (D95).
- **Cross-cutting concerns:**
  - i18n (ADR 0003);
  - content and the seed (ADRs 0004 and 0005);
  - media and the manifest (AGENTS §8, D81);
  - analytics on the server only (ADR 0006);
  - Sentry;
  - rate limits (D86);
  - the one place the service-role key is used (D93).
- **Tests:** the test levels and where each lives; the coverage gate; the performance budget.
- **Where to change what:** a short table, e.g. "a business rule → `packages/domain` + a BR test".

### `docs/local-setup.md`

- **Prerequisites:** Node 26, pnpm 12, Docker.
- **Setup:** install, start Supabase, then `.env.local` with each value's source.
- **The seed:** what it holds and how to regenerate it (`seed:generate`).
- **Daily use:**
  - Mailpit for auth emails;
  - signing up a local user;
  - the test clock for trying a given day (D20).
- **Every test suite:**
  - unit;
  - db;
  - E2E, with the production-build variant CI uses;
  - media;
  - perf.
- **Troubleshooting:** the issues actually met:
  - Supabase ports in use;
  - stale containers;
  - a missing Playwright browser;
  - the service worker under `next dev`.

### `docs/delivery.md`

- **The package:** where each item PRD §15 lists lives.
- **Implemented features:** by module, following PRD §3's table. Each line gives the decisions or business rules that
  define it, so a reader can check it against the PRD.
- **Known limitations (deliberate):** merged from the phase plans and brought up to date. Items that were fixed later
  are dropped: online-only, no export, and so on. The remaining ones:
  - placeholder images in the beta (D81);
  - offline covers only workouts and runs (D87);
  - no push notifications (D39), and the rest timer can't alert while the browser is suspended;
  - no ad-hoc workouts;
  - rule-based insights only;
  - no prototype import;
  - one programme;
  - Lighthouse doesn't measure chart drawing below the fold;
  - the PRD §3 out-of-scope list.
- **Open at handover:** what's left, and who does it (question 2).

## Open questions

Resolved by AL on 7 Dec 2026: the recommendation is kept for all three. The feature list lives in
`docs/delivery.md`. Every item stays open in `delivery.md` §4 with AL as its owner and a link to its runbook, and AL
ticks off the done ones. The diagram is Mermaid.

1. **Where the feature list lives.** Recommended: in `docs/delivery.md`, with the package contents and limitations.
   The alternative, in the README, would make the README long, and the README should stay a quick start.
2. **Items still open.** Which of these should `delivery.md` list as open, and which are done?
   - the Phase 2 real-phone week;
   - the Phase 3 phone check of Progress and a review;
   - #132's manual screen-reader pass;
   - #134's production deploy;
   - the Sentry alert rules and the PostHog funnel (D97, D109);
   - the security runbook's dashboard checks;
   - pushing the migrations to the hosted project.

   Recommended: list each with its owner (AL) and its runbook, and you tick off the done ones in the review.
3. **Mermaid for the diagram.** Recommended, because GitHub renders it and it stays editable as text. The
   alternative is an ASCII diagram.

## Tests

None added: this is documentation only. These run:
- `pnpm lint` (Prettier covers Markdown);
- `pnpm typecheck` and `pnpm test`, to show nothing else changed;
- a link check. Every relative link in the new and edited docs must point to a file that exists. This is a one-off
  script in the scratchpad, not added to the repository.

## Risks

- **The docs drift from the code.** Mitigation: they describe structure and point to the PRD, ADRs and runbooks for
  detail. They hold no test counts, version numbers or other values that change with every PR.
- **The feature list overstates something.** Mitigation: each line is checked against its route, its E2E spec, or both.
