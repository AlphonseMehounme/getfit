# P4-14 · The security review (#130)

## Goal

Review the app against D99's checklist, fix what can be fixed in code, and record the rest. The checklist covers:
- headers: CSP, HSTS, frame-ancestors, referrer policy;
- cookies;
- every service-role use;
- RLS on every table;
- input validation;
- `pnpm audit`;
- the hosted Auth settings (D84).

The result is `docs/runbooks/security-review.md`, which can be re-run before each release.

## What the survey found (4 Dec 2026)

| Area | Today | Action |
|---|---|---|
| Headers | Only `poweredByHeader: false`. No CSP, HSTS, frame protection, referrer policy or permissions policy | **Fix:** add the headers in `next.config.ts` (below) |
| Session cookies | Set by `@supabase/ssr` with its defaults: readable by scripts (not `httpOnly`). No code in the browser uses Supabase, since every query goes through the server | **Fix:** `httpOnly`, `secure` (except on localhost), `sameSite: 'lax'` in the server client and the proxy (question 3) |
| Language and theme cookies | `sameSite: 'lax'`, no `secure` | **Fix:** `secure` in production. They stay readable by scripts, because the theme is applied before the page draws |
| Service role | Only `server/db/admin.ts`, imported only by `server/services/account.ts`, and a guard test enforces it. Plus test fixtures (D29) | **Recorded**, no change |
| RLS | `content-access.test.ts` fails on any table without RLS. `activity.test.ts` lists every user table's isolation suite (16) | **Recorded**, no change |
| Input validation | Every server action and route handler goes through a service with a Zod schema | **Check:** a unit test that lists the `'use server'` files and route handlers, so a new one without a service is noticed (question 5) |
| Rate limits | Auth, sync, export and feedback (D86, D108) | **Recorded** |
| Errors | Generic to users. Sentry scrubs emails, names, notes, pain, tokens and IPs (`sentry.test.ts`) | **Recorded** |
| `pnpm audit` | 7 advisories, all in **build or dev tools** (ESLint, the Serwist build, Sentry's bundler plugin). None reaches code users run. The app's own Zod is 4.6.7, already patched | **Fix** where a patch exists in the same major, using `pnpm.overrides`: `cross-spawn` 7.0.6 → 7.1.0, and the nested `zod` 4.6.5 → 4.6.7. **Record** the rest: `minimatch` 10 and `glob` 13 have fixes only in their next major (question 4) |
| Hosted Auth settings (D84) | Not visible from the repository | **AL checks** a dashboard list in the runbook: email confirmation on, minimum password length, leaked-password protection, redirect URL allow-list, OTP expiry, custom SMTP (Brevo), rate limits |

## Headers (all routes)

```
Content-Security-Policy:
  default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline';
  img-src 'self' data: blob:; font-src 'self'; connect-src 'self' https://*.ingest.de.sentry.io;
  worker-src 'self'; manifest-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self';
  object-src 'none'; upgrade-insecure-requests
Strict-Transport-Security: max-age=63072000; includeSubDomains
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), screen-wake-lock=(self)
Cross-Origin-Opener-Policy: same-origin
X-Frame-Options: DENY
```

- **Development:** `next dev` needs `'unsafe-eval'`, so it's added in development only, never in a build.
- **Domains:** `connect-src` lists only Sentry's EU ingest. PostHog runs on the server, and the browser never calls
  Supabase.

## Files

- `apps/web/server/config/security-headers.ts`: builds the headers from the environment, with tests.
- `apps/web/next.config.ts`: `headers()`.
- `apps/web/lib/supabase/cookie-options.ts`: the session cookie options, used by `lib/supabase/server.ts` and
  `proxy.ts`.
- `lib/i18n/locale-cookie.ts`, `app/(app)/profile/actions.ts`: `secure` in production.
- `package.json`: `pnpm.overrides`, and the lockfile.
- A unit test that lists the server actions and route handlers.
- `e2e/security-headers.spec.ts`:
  - every header is present on a page, an API route and the service worker;
  - the session cookie is `httpOnly`;
  - the existing suite stays green, which proves the CSP blocks nothing the app uses.
- `docs/runbooks/security-review.md`: the checklist, its results, and the items AL must check.

## Tests and checks

`lint`, `typecheck`, `test` (100%), `test:db` and the full `test:e2e`. The CSP can break any page, so the whole
suite must pass. Afterwards: `pnpm audit` again.

## Risks

- **A CSP too strict for a page:** the full E2E suite, plus a check in the preview, reading the browser console on
  Today, the workout and Progress.
- **`httpOnly` cookies:** they'd break any code reading the session in the browser. There is none today, and the
  suite proves it.

## Answers (AL, 4 Dec 2026)

All five recommendations were approved:
1. inline scripts allowed, every other directive strict, recorded;
2. HSTS for two years with `includeSubDomains`, without `preload`;
3. `httpOnly` session cookies;
4. overrides only within the same major, the rest recorded;
5. a test over the server action and route handler files.
