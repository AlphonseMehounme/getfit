# Runbook: production deployment (the beta)

How to put GetFit into production at **`https://usegetfit.xyz`** for the beta. This is the P4-18 exit (#134): AL
deploys production from this runbook, and the milestone flow works there.

Production reuses the hosted Supabase project and the Vercel project that previews use (D83). Set those up first with
[`preview-deployment.md`](preview-deployment.md), sections 1 and 2. This runbook adds what production needs on top.

Work through the sections in order and tick each box. Sections 1 and 3 wait on DNS, so start them first.

> Never paste keys into chat, issues or PRs, and never commit them (AGENTS §12). Values go in the Vercel, Supabase and
> Brevo dashboards.

---

## 1. The domain on Vercel

Vercel → the project → Settings → **Domains**:

- [ ] **Add `usegetfit.xyz`.** This is the app.
- [ ] **Add `www.usegetfit.xyz`**, set to **redirect** to `usegetfit.xyz` (308).
- [ ] **Add the DNS records Vercel shows** at the domain's registrar: an `A` record for the apex and a `CNAME` for
  `www`. Copy the values from Vercel's screen, not from here, since Vercel may change them.
- [ ] **Wait until both domains show "Valid Configuration"** and a certificate is issued. That usually takes minutes,
  and can take up to a day.

## 2. Production environment variables

Vercel → Settings → **Environment Variables**, **Production** scope. Every name is documented in `.env.example`.

| Variable | Production value | Check |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | the hosted project's URL (same as previews, D83) | [ ] |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | the publishable key, never the secret key | [ ] |
| `SUPABASE_SECRET_KEY` | the secret key. Server only, for account deletion (D93). **Never** `NEXT_PUBLIC_` | [ ] |
| `APP_ORIGIN` | `https://usegetfit.xyz`, with no trailing slash. Auth email links are built from it | [ ] |
| `GETFIT_RELEASE` | `beta`. The placeholder images may ship, and the "Beta" label shows (D81, D100) | [ ] |
| `RATE_LIMIT_SECRET` | a new value for production: `openssl rand -base64 32`. Not the previews' value, so production keeps its own counts (D86) | [ ] |
| `NEXT_PUBLIC_SENTRY_DSN` | the EU DSN | [ ] |
| `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` | for the source-map upload at build time | [ ] |
| `POSTHOG_API_KEY`, `POSTHOG_HOST` | the project key and `https://eu.i.posthog.com` (D17) | [ ] |
| `POSTHOG_PERSONAL_API_KEY`, `POSTHOG_PROJECT_ID` | for deleting a person's events with their account (D93) | [ ] |
| `GETFIT_TEST_NOW` | **absent**: see below | [ ] |
| `NEXT_PUBLIC_GETFIT_SERVICE_WORKER` | absent. Production builds always register the service worker | [ ] |

**No test clock (D20).**
- [ ] **Check the scope.** Search the list for `GETFIT_TEST_NOW`. If it exists, its environments must be **Preview**
  only, never Production and never "All Environments".
- **The build enforces it too.** A production build fails with "GETFIT_TEST_NOW is set" (D20), and the test-clock
  request header is never honoured outside the end-to-end tests (D30).

**The release.**
- **Beta:** `GETFIT_RELEASE=beta`, or unset, is the beta.
- **Public launch:** `public` is for the public launch. That build fails while any placeholder image remains, so it
  waits for the commissioned set (D81).
- **Anything else fails the build.**

## 3. Auth email through Brevo (D84)

The built-in Supabase sender delivers only to members of your Supabase organisation, a few emails an hour, so beta
users need Brevo.

**In Brevo** (the account in the EU; Brevo is a French company):
- [ ] **Add and authenticate the domain:** Settings → Senders, Domains & Dedicated IPs → **Domains** → Add
  `usegetfit.xyz`.
- [ ] **Add every DNS record Brevo shows** at the registrar: its verification code, the **DKIM** records, and a
  **DMARC** record. If the domain already has an SPF record, add Brevo's `include:` to it rather than adding a second
  one. Brevo checks the records itself: wait until the domain shows **Authenticated**.
- [ ] **Add the sender:** **Senders** → Add `no-reply@usegetfit.xyz`, with the name `GetFit`.
- [ ] **Create an SMTP key:** **SMTP & API** → SMTP → Generate a new SMTP key. Copy it straight into Supabase (next
  step), and nowhere else.

**In Supabase** → Project Settings → Authentication → **SMTP Settings** → Enable custom SMTP:

| Field | Value |
|---|---|
| Sender email | `no-reply@usegetfit.xyz` |
| Sender name | `GetFit` |
| Host | `smtp-relay.brevo.com` |
| Port | `587` |
| Username | the **SMTP login** shown on Brevo's SMTP page (not your account email, unless they match) |
| Password | the SMTP key |

- [ ] Save.
- [ ] **Raise the email limit:** Authentication → **Rate Limits** → "emails sent per hour". Set it to fit the beta,
  for example 100. The app's own limits still apply: 10 sign-ups, logins or resets per 10 minutes per IP and email
  (D86).
- **The templates stay as they are.** They come from this repository (preview runbook, section 1, step 4) and work
  unchanged through Brevo.

## 4. Supabase Auth URLs

Supabase → Authentication → **URL Configuration**:

- [ ] **Site URL:** `https://usegetfit.xyz`.
- [ ] **Redirect URLs:** `https://usegetfit.xyz/**` is listed, and **the preview wildcard
  `https://*-<vercel-team-slug>.vercel.app/**` stays**. Previews send their own branch address in each email, so
  changing the Site URL doesn't affect them.

## 5. The database

The hosted database is shared by previews and production (D83). That has two consequences:

- **Migrations are pushed only from an up-to-date `main`**, after their PR merges. A migration pushed from a branch
  would change production's database too.
- **Test accounts made on previews exist in production's Auth.** Delete them (Authentication → Users) before
  inviting beta users. Their data goes with them, by cascade.

Steps:
- [ ] Update `main`:
  ```sh
  git checkout main && git pull
  ```
- [ ] Do a dry run of the push:
  ```sh
  pnpm exec supabase db push --remote --dry-run
  ```
  It lists the migrations not yet applied, or says the database is up to date.
- [ ] Push:
  ```sh
  pnpm exec supabase db push --remote
  ```
- [ ] Check every migration has a "remote" timestamp:
  ```sh
  pnpm exec supabase migration list --remote
  ```
- [ ] Integrations → **Cron:** `getfit-purge` is scheduled `0 3 * * *` (D94).

## 6. Deploy

- [ ] **Deploy:** Vercel → Deployments → the latest `main` deployment → **⋯ → Promote to Production**. Pushes to
  `main` also deploy to production from then on.
- [ ] **Check the build log**:
  - `media:check passed: 10 files (beta release)`;
  - no "GETFIT_TEST_NOW" error;
  - the Sentry "Source Map Upload" ends without an error.

## 7. Checks on production (the exit)

On a computer:
- [ ] **Security headers** (D99): `curl -sI https://usegetfit.xyz` shows these headers:
  - `strict-transport-security`;
  - `content-security-policy`;
  - `x-frame-options: DENY`;
  - `referrer-policy`.
- [ ] **`www`:** `https://www.usegetfit.xyz` redirects to `https://usegetfit.xyz`.
- [ ] **Service worker:** `https://usegetfit.xyz/serwist/sw.js` loads.
- [ ] **Legal pages:** `/privacy` and `/terms` load, signed out.
- [ ] **Beta label:** the landing page shows "Beta", or "Bêta" in French.

On a phone, the milestone flow, with a **new** address that isn't in your Supabase organisation. This proves Brevo
delivers:
- [ ] **Sign up.** The confirmation email arrives from `GetFit <no-reply@usegetfit.xyz>`. Its link opens
  `https://usegetfit.xyz/…` and signs you in.
- [ ] **Onboarding:** finish it, and choose **Start this week**.
- [ ] **No test clock:** Today shows today's real date and day, and "Beta" next to the programme's name.
- [ ] **On a strength day:** start the workout, log every set, finish, and **Save as completed**. On a rest day, log a
  run instead.
- [ ] **Data persists:** sign out, sign in again, and on a second device too. The workout or run is still there.
- [ ] **Password reset:** request one. Its email arrives through Brevo and its link works.
- [ ] **Install:** Profile → **Install the app** (or Add to Home Screen on iOS) works.

Then, in the services:
- [ ] **Sentry:** an event from production shows environment `production`. The alert rules in
  [`alerts.md`](alerts.md) filter on it.
- [ ] **PostHog EU:** `account_created`, `onboarding_completed` and `programme_started` arrived for the test account.
- [ ] **Clean up:** delete the test account from Profile → Delete account. That also checks deletion (D93).

When every box is ticked, record the date in issue #134. That closes P4-18.

## 8. Rollback

- **The app:** Vercel → Deployments → the previous production deployment → **Instant Rollback**. It takes seconds,
  and environment variables are unchanged.
- **The database:** a migration is **never** rolled back by hand. A fix goes forward, as a new migration in its own PR
  (AGENTS §6). Before rolling the app back past a migration, check that the older code still works with the newer
  schema. A migration that only adds tables or columns is safe; one that renames or removes needs a forward fix.
- **Email:** if Brevo fails, turn custom SMTP off in Supabase. The built-in sender then takes over, but delivers only
  to organisation members, so sign-ups wait until Brevo is fixed.

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| The build fails with "GETFIT_RELEASE must be …" | A value other than `beta` or `public` | Set `beta` (D81) |
| The build fails at "media check" with "blocked in a public release" | `GETFIT_RELEASE=public` while placeholders remain | Use `beta` until the commissioned set lands (D81) |
| The build fails with "GETFIT_TEST_NOW is set" | The test clock reaches Production | Limit the variable to Preview (section 2) |
| The build fails with a rate-limit secret error | `RATE_LIMIT_SECRET` missing on Production | Set it (section 2) |
| Sign-up says "try again in a moment", and no email arrives | Brevo rejected the login, or the domain isn't authenticated | Supabase → Logs → Auth shows the SMTP error. Check the SMTP login and key, and the domain status in Brevo |
| The email arrives in spam | DKIM or DMARC not yet valid | Wait for Brevo to show the domain as authenticated. Check there is only one SPF record |
| The email link opens a `vercel.app` address | `APP_ORIGIN` unset or wrong on Production | Set `https://usegetfit.xyz` and redeploy |
| "Redirect URL not allowed" | `https://usegetfit.xyz/**` missing from the Redirect URLs | Section 4 |
| No "Beta" label | `GETFIT_RELEASE=public` | Set `beta` and redeploy |
