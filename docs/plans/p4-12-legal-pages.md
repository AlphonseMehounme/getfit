# P4-12 · Privacy policy and terms (#128)

## Goal

Two public pages, `/privacy` and `/terms`, in French and English. They describe what GetFit actually processes,
as of Phase 4 (D85, PRD §12). They are linked from the landing page, sign-up and Profile. AL fills in the data
controller's details and approves the texts before merge. A review by a qualified person is recommended before
the public launch; it is not part of this task.

## Rules involved

- D85: the drafts, AL's details, public pages, and the three links.
- PRD §12: the rights (export, deletion), the EU hosting, and no personal data in analytics.
- D8: the legal pages are public.
- AGENTS §9: every string in `messages/{fr,en}.json`, tokens only, 360 px and 1440 px, both themes.
- What the texts describe, each matching the code:
  - D56: the theme is stored in a cookie.
  - ADR 0003: the language is stored in a cookie.
  - ADR 0006: PostHog runs on the server only, with IDs and counts only.
  - D72: pain details are never sent to analytics.
  - D84: email is sent through Brevo.
  - D86: rate-limit keys are hashed.
  - D89: workout and run data are kept on the device.
  - D91 and D103: sync conflicts are kept for 30 days.
  - D92: the data export.
  - D93: account deletion, including the PostHog deletion request.
  - D94: the 30-day purge.

## What the texts say (from the code, not assumptions)

| Topic | Content |
|---|---|
| Controller | AL's details, in one typed constant `lib/legal/controller.ts` (not translated, not an environment variable, versioned) |
| Data | Account (email, password stored hashed by Supabase Auth). Profile (first name, birth year, height, units, language, time zone, experience, goals, equipment, availability). Baselines and re-tests. Workouts, sets, runs. Weight. Weekly reviews (fatigue, soreness, sleep, motivation, pain, area, note). Feedback (P4-13) |
| Health data | Weight, pain, fatigue and recovery answers are health data (GDPR art. 9). See question 2 |
| Purposes and bases | Providing the service (contract, art. 6(1)(b)). Security and rate limits, error monitoring and product statistics (legitimate interest, art. 6(1)(f)). Health data: see question 2 |
| Processors | Supabase (database and auth, EU). Vercel (hosting). Sentry (errors, scrubbed: user ID only). PostHog (EU, server-side events, IDs and counts only). Brevo (EU, auth emails) |
| Transfers | Vercel and Sentry are US companies: Standard Contractual Clauses or the EU–US Data Privacy Framework |
| Retention | Until the account is deleted. Deleted items purged after 30 days. Sync conflicts after 30 days. Rate-limit counts within a day, stored only as hashes. Sentry and PostHog per their retention settings, and PostHog events deleted with the account |
| Device storage | Strictly necessary only, so no cookie banner: the Supabase session cookies, the language and theme cookies, IndexedDB (the offline copy of the in-progress workout and recent runs, plus the outbox), and the rest timer and sound setting in browser storage. No advertising or analytics cookies |
| Rights | Access and portability (Profile → Download my data). Rectification (Settings). Erasure (Profile → Delete account). Objection and restriction (by email). Complaint to the CNIL |
| Terms | The service, eligibility (minimum age), the account, the beta "as is", not medical advice and training at your own risk, acceptable use, user content stays the user's, ending the account, changes to the terms, French law and courts, the legal notice (publisher and host, LCEN art. 6) |

Both pages show "Last updated" with a fixed date taken from the constant.

## Files

- `app/(legal)/layout.tsx`: a public layout with the GetFit name, a back link and the language of the UI.
- `app/(legal)/privacy/page.tsx` and `app/(legal)/terms/page.tsx`: the two pages, with metadata.
- `components/legal/legal-document.tsx`: renders sections (heading and paragraphs or lists) from the messages.
  Contains no copy of its own.
- `lib/legal/controller.ts`: the controller's details and the `updatedAt` date.
- `lib/auth/paths.ts` and its test: `/privacy` and `/terms` are added to the public paths.
- `messages/fr.json` and `messages/en.json`: `Legal.privacy.*` and `Legal.terms.*`, with French as the source.
- The links:
  - landing page: a footer;
  - sign-up form: "By creating an account, you accept the terms and have read the privacy policy";
  - Profile: a "Legal" section.
- Tests:
  - the component;
  - the paths;
  - a messages parity test (if not already covered);
  - `e2e/legal.spec.ts`: signed out, both pages open in FR and EN, and they're reachable from the landing page, sign-up and Profile; axe in both themes at 360 px and 1440 px.

## Tests and checks

`pnpm lint && pnpm typecheck && pnpm test` (100% coverage), plus `pnpm test:e2e` for the new spec and the
touched auth and Profile specs. Run `test:db` too if question 2 adds a column.

## Risks

- **Legal accuracy.** The texts are drafts, not legal advice. AL approves them, and a qualified review is recommended
  before the public launch (Phase 4 plan, risks).
- **Drift.** Any later feature that processes new data must update the policy. The PR template line and the
  security review checklist (P4-14) will reference it.

## Answers (AL, 4 Dec 2026)

1. **Controller:** Alex The Great Inc, contact `privacy@usegetfit.xyz`. Publication director: Alphonse Mehounme.
   No postal address is published yet (see the PR's open points).
2. **Health data:** explicit consent before the first entry, recorded as D105 and built in P4-12b before the beta. The
   policy already describes it, so P4-12b must merge before the beta opens.
3. **Minimum age:** 15, recorded as D106. The terms only.
4. **Sentry:** EU region.

Not described yet: the feedback form (P4-13) adds its own line to the policy.
