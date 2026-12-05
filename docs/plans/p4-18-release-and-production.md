# P4-18 · Beta release mode and production deploy (#134)

## Goal

Make a production deployment possible and safe for the beta, and write the runbook AL follows to deploy it.

- **Today a Vercel production build fails.** The media check blocks every `placeholder` when `VERCEL_ENV=production`
  (D18). D81 replaces that rule: the beta may ship the 10 placeholders, and only the public launch blocks them.
- The beta shows a small "Beta" label (D100).
- Production reuses the hosted Supabase project (D83), sends auth email through Brevo (D84), and never runs a test
  clock (D20).

## Rules involved

D18 (amended by D81), D19, D20, D81, D83, D84, D100; AGENTS §8, §9 (strings in both languages), §12 (secrets).

## Design

### 1. Release mode (D81)

- **`GETFIT_RELEASE`**, a build-time variable: `beta` or `public`.
  - **Unset means `beta`**, as D81 says, everywhere: local, previews and production.
  - **Any other value fails the build**, so a typo can't ship placeholders into the public launch.
- **Media QA rule 7** depends only on the release, not on `VERCEL_ENV`:
  - `public`: any `placeholder` entry fails the build;
  - `beta`: placeholders pass.

  Rejected images (D19) stay blocked everywhere, as today (rule 3).
- **Where it's read:**
  - `scripts/media-check.ts` (the `prebuild`) reads it;
  - a small `server/config/release.ts` (`resolveRelease(env)`) is shared by the build check and the label.
- **Documentation:** `.env.example` documents it.

### 2. The "Beta" label (D100)

- **Copy:** a small badge, "Bêta" in French and "Beta" in English, in the neutral style. It isn't a status, so it
  doesn't use green, amber or red (AGENTS §9).
- **When it shows:** only while the release is `beta`.
- **Where (question 1):** the app has no header bar today: a bottom bar on mobile and a sidebar on desktop. Recommended:
  - **the landing page:** next to the "GetFit" title;
  - **the desktop sidebar:** a "GetFit · Beta" row at its top;
  - **mobile, signed in:** on Today's header, next to "Week n of 8".

  That covers the first screen on every device without adding a bar that takes space on the workout screen.
- **Rendering:** a server component reads the release, so no environment value reaches the browser bundle.

### 3. The production runbook (`docs/runbooks/production-deployment.md`)

The runbook has these steps, in order, each with a check box:

1. **Domain (question 2):** in Vercel, add the domain and set the DNS records at the registrar. Then:
   - the apex `usegetfit.xyz` is the app;
   - `www` redirects to it.
2. **Production environment variables** in Vercel (Production scope). Every variable in `.env.example`, with:
   - `APP_ORIGIN=https://usegetfit.xyz`;
   - `GETFIT_RELEASE=beta`;
   - `GETFIT_TEST_NOW` **absent** from the Production scope. The build already fails if it's set (D20), and the
     runbook shows where to check.
   - `RATE_LIMIT_SECRET` different from previews', so production keeps its own counts (D86).
3. **Supabase Auth URLs** (the hosted project, D83):
   - **Site URL:** the production origin.
   - **Redirect URLs:** add `https://usegetfit.xyz/**`, and keep the preview wildcard.
4. **Brevo SMTP (D84, question 3):**
   - **Brevo:** create the account (EU), authenticate the domain (SPF, DKIM, and DMARC), and create an SMTP key;
   - **Supabase → Authentication → SMTP:** the host `smtp-relay.brevo.com`, port 587, the sender
     `GetFit <no-reply@usegetfit.xyz>`;
   - **Supabase rate limit:** raise the email limit from the built-in sender's.
5. **Migrations:** `pnpm exec supabase db push --remote` (dry run first), so production's schema matches `main`.
6. **Deploy:** promote `main` to production.
7. **Checks on production** (the exit):
   - the security headers;
   - `/serwist/sw.js` is served;
   - no test clock (Today shows the real date);
   - the "Beta" label is shown;
   - a confirmation email arrives from Brevo with a link to the production domain;
   - **the milestone flow on a phone:** sign up, confirm, onboard, start, log Strength A, sign out and in, and the
     data is still there.
8. **The services' settings:** Sentry's environment `production` (the alerts runbook), and PostHog EU.
9. **Rollback:** Vercel's "Instant rollback" to the previous deployment. A migration is never rolled back; a fix goes
   forward.

## Files

- `content/schema/media-check.ts` (+ test): rule 7 takes the release.
- `scripts/media-check.ts`: reads `GETFIT_RELEASE` and fails on an invalid value.
- `apps/web/server/config/release.ts` (+ test).
- `apps/web/components/layout/beta-badge.tsx` (+ test), and its use on the landing page, the sidebar and Today's header.
- `apps/web/messages/fr.json`, `en.json`.
- `.env.example`; `docs/runbooks/production-deployment.md`; `docs/runbooks/preview-deployment.md` (a pointer).
- E2E: the label shows on the landing page and Today (`e2e/`), and axe stays clean.

## Tests

- **Unit:**
  - `resolveRelease`: unset is beta; beta; public; an invalid value throws.
  - Rule 7: public fails on a placeholder, beta passes, and a rejected file fails in both.
- **Component:** the badge renders in beta and not in public.
- **E2E:** the label is visible on the landing page and Today, in both themes, and axe is clean.
- `lint`, `typecheck`, `test` (100%), `media:check`, plus a local `GETFIT_RELEASE=public pnpm media:check` that must
  fail on the 10 placeholders.

## Risks

- **One database for previews and production (D83):**
  - test accounts made on previews exist in production's Auth;
  - a preview's migration applies to production's database, so migrations are pushed only from `main`. The runbook
    says so.
- **Brevo's domain checks take time (DNS):** the runbook starts with them.
- **The Site URL change affects previews' emails:** previews send their own `emailRedirectTo` (their branch URL), which
  the wildcard still allows. Checked by a preview sign-up after the change.

## Questions for AL

1. **Where the "Beta" label shows:** the landing page, the desktop sidebar and Today's header (recommended), or a thin
   bar on every screen?
2. **Domain:** the app on the apex `usegetfit.xyz`, with `www` redirecting (recommended), or on `app.usegetfit.xyz`?
3. **Sender:** `GetFit <no-reply@usegetfit.xyz>` (recommended)? Is the domain's DNS at a registrar you can edit (Brevo
   and Vercel both need records)?
