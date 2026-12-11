# Security review (D99)

The checklist for GetFit's security review, with the result of each item. Re-run it before each release, and whenever
a change touches auth, headers, cookies, a new table, a new server action or route, or a dependency.

**Last review:** 4 Dec 2026 (P4-14, #130), by Claude. Items marked **AL** are checked by AL in the hosted dashboards.

Result: **✅ fixed or confirmed** · **📝 recorded** (accepted, with the reason) · **AL** (to check outside the
repository).

## 1. HTTP headers

Set for every route in `apps/web/next.config.ts`, built by `apps/web/server/config/security-headers.ts` (unit
tests). `e2e/security-headers.spec.ts` checks them on a page, an API route, the service worker and the manifest.

| Item | Result |
|---|---|
| Content-Security-Policy: `default-src 'self'`; `connect-src` only adds Sentry's EU ingest; `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'` | ✅ |
| CSP `script-src 'unsafe-inline'` (and `style-src`) | 📝 Next.js inlines its bootstrap scripts on every page. A nonce would make every page render on request and clash with the pages the service worker keeps offline (D95). Every other directive is strict. Revisit if the app stops caching pages. |
| No `'unsafe-eval'` in any build (only under `next dev`) | ✅ unit test, plus the E2E check |
| Zod runs without eval in the browser (`z.config({ jitless: true })` in `instrumentation-client.ts`): otherwise its eval probe is reported as a violation on every page that validates a form | ✅ found on the preview (4 Dec 2026); E2E records every `securitypolicyviolation` event while forms are submitted and the main screens open |
| Vercel Toolbar (`vercel.live`, injected by Vercel into previews only): its documented sources are allowed on `VERCEL_ENV=preview` only | ✅ unit test: production allows none of them. To drop it instead, turn the toolbar off in Vercel (Project → Settings → General → Vercel Toolbar) and remove the preview sources. |
| **AL:** on a preview and on production, open Today, a workout and Progress with the browser console open: no "Content Security Policy" message. (A font "preloaded but not used" warning is a performance hint, not a security error.) | AL |
| Strict-Transport-Security `max-age=63072000; includeSubDomains`, no `preload` | ✅ on Vercel deployments only (always HTTPS). Not preloaded: hard to undo, and it would bind every subdomain of the domain to HTTPS. |
| `upgrade-insecure-requests` | ✅ on Vercel deployments only (the E2E server runs on `http://localhost`) |
| X-Frame-Options `DENY`, X-Content-Type-Options `nosniff`, Referrer-Policy `strict-origin-when-cross-origin`, Cross-Origin-Opener-Policy `same-origin` | ✅ |
| Permissions-Policy: camera, microphone, geolocation, payment and USB off; `screen-wake-lock=(self)` for the workout screen (D39) | ✅ |
| `X-Powered-By` removed | ✅ `poweredByHeader: false` |
| **AL:** on the production domain, check the headers once with securityheaders.com or `curl -I https://<domain>/` | AL |

## 2. Cookies

| Item | Result |
|---|---|
| Session cookies (`sb-*`): `httpOnly`, `sameSite=Lax`, `secure` in production | ✅ `lib/supabase/cookie-options.ts`, used by the server client and the proxy. Nothing in the browser calls Supabase. E2E: `httpOnly`, and `document.cookie` shows no `sb-` cookie. |
| Language and theme cookies: `httpOnly`, `sameSite=Lax`, `secure` in production | ✅ read on the server only (`i18n/request.ts`, `app/layout.tsx`) |
| No other cookies, no third-party cookies | ✅ PostHog runs on the server (ADR 0006), and Sentry sets none |

## 3. Service-role key

| Item | Result |
|---|---|
| Used only by the account deletion (D93): `server/db/admin.ts`, imported only by `server/services/account.ts` | ✅ `server/db/admin-guard.test.ts` fails on any other import or read of `SUPABASE_SECRET_KEY` |
| Never `NEXT_PUBLIC_`, never in client code | ✅ the guard test, and `.env.example` |
| Test fixtures that create users (D29) | 📝 allowed by AGENTS §5.5, test code only (`tests/db/helpers.ts`, and `playwright.config.ts`, which passes it to the test server for the account-deletion test) |
| Migrations, seed and the purge job (D94) run as the database owner, with no key in the app | ✅ |
| **AL:** in Vercel, `SUPABASE_SECRET_KEY` is set for Production and Preview only, and not exposed to the browser | AL |

## 4. Row Level Security

| Item | Result |
|---|---|
| Every public table has RLS enabled | ✅ `tests/db/content-access.test.ts` fails on any table without it |
| Every user table has owner-only policies and an isolation suite (16 tables, including `feedback`) | ✅ `tests/db/activity.test.ts` lists them; the suites are in `activity`, `profile-enrolment`, `sync-service` and `feedback-service` |
| Content tables: read for signed-in users, no writes | ✅ `content-access.test.ts` |
| `rate_limits`: no policies, reached only through `hit_rate_limit` | ✅ |
| Security-definer functions set `search_path = ''`, and each is callable only by whom it must be | ✅ reviewed: `owns_user_programme` and `owns_workout_session` (RLS helpers, signed-in users only); `handle_new_user` (trigger only); `purge_expired` (no API role, D94); `hit_rate_limit` (anon and signed-in, by design: sign-up and login are limited before anyone is signed in, and its keys are HMACs, so a caller can't target a real key). `withdraw_health_consent` is security invoker. |
| Community (D111–D122, 11 Dec 2026): 8 new user tables with RLS and isolation tests (`tests/db/community-friends.test.ts`, listed in `activity.test.ts`). Helpers live in a `private` schema the API doesn't expose, so nobody can ask the age or blocks of another member. Chats are written only through `start_conversation` and `send_message` (security definer, signed-in users only), which check every rule again; `join_community` and `latest_messages` are security invoker. The birth year is in its own owner-only, insert-only table. | ✅ |

## 5. Input validation and the server's surface

| Item | Result |
|---|---|
| Every server action and route handler is reviewed, and none reaches the database except through a service | ✅ `server/surface.test.ts` fails on a new file until it's reviewed |
| Every service validates with Zod, using the same schema as the form (AGENTS §2) | ✅ each service's tests cover invalid input |
| Database check constraints as the last line | ✅ the constraint tests in `tests/db` |
| Rate limits: auth 10 / 10 min per IP and per email, sync 120 / min, export 3 / h, feedback 10 / h per user (D86, D108); keys are HMACs, never an email or IP | ✅ `tests/db/rate-limit.test.ts`, `server/rate-limit.test.ts` |
| Generic errors for users; details to Sentry with personal fields scrubbed (AGENTS §12) | ✅ `lib/observability/sentry.test.ts` |
| No personal data in analytics properties | ✅ `lib/observability/events.test.ts` |
| The test clock (D20, D30) and test IP (D101) are honoured only under `NODE_ENV=test` or on previews; a production build fails with a clock set | ✅ `server/clock.test.ts`, `server/rate-limit.test.ts` |

## 6. Dependencies (`pnpm audit`)

Run `pnpm audit`. On 4 Dec 2026, before this review: 7 advisories, **all in build or dev tools**. None is in code
that runs for users. The app's own Zod is 4.6.7, already patched.

| Advisory | Where | Result |
|---|---|---|
| `cross-spawn` < 7.1.0 (critical, high: Windows argument injection) | ESLint | ✅ pinned to 7.1.0 (`pnpm-workspace.yaml` overrides, same major) |
| `zod` < 4.6.6 (high: memory with oversized collections) | `@serwist/turbopack`'s own copy, used at build time | ✅ pinned to 4.6.7 (same major) |
| `minimatch` 10.x (2 moderate: ReDoS-style amplification, `escape()`) | ESLint's import plugin; Serwist's and Sentry's build tools | 📝 fixed only in 11.x, a major upgrade of build tools (AGENTS §2: its own PR). They run at build time on the repository's own files, not on user input. |
| `glob` 13.0.6 (moderate: AbortSignal bypass) | Serwist's build | ✅ pinned to 13.0.7 (same major) |
| `glob` 13.x (moderate: `ignore` brace expansion) | Serwist's build | 📝 fixed only in 14.x. Same reasoning as minimatch. |

After the overrides: 3 moderate (2 `minimatch`, 1 `glob`), all recorded above.

**5 Dec 2026, its own PR:** three new advisories appeared, and the two majors deferred above were taken:

| Advisory | Where | Result |
|---|---|---|
| `cross-spawn` < 7.1.1 (high) | ESLint | ✅ pinned to 7.1.2 (same major) |
| `glob` ≤ 14.0.5 (moderate: absolute `ignore` bypassed when the path has braces) | Serwist's and Sentry's build tools | ✅ pinned to 14.0.7 |
| `minimatch` ≤ 11.0.7 (moderate: `escape()`) | typescript-eslint, glob | ✅ pinned to 11.0.10 |

glob 14 and minimatch 11 are majors, but their consumers call only `glob()`, `minimatch()` and `Minimatch`, which are
unchanged. Checked by: the build; the service worker precaching all 14 media files and icons; lint; the PWA E2E tests;
and the Vercel preview's source-map upload. **After: no known vulnerabilities.**

## 7. Hosted Auth settings (D84), **AL**

In the Supabase dashboard (Authentication), for the hosted project:

- [ ] **Email confirmation** is required (Sign In / Providers → Email → Confirm email on), as `enable_confirmations`
      locally (PRD §6.1).
- [ ] **Minimum password length** is 8, matching the form (`PASSWORD_MIN_LENGTH`). Consider turning on **leaked
      password protection** (Pro plan).
- [ ] **Site URL** is the production origin, and **Redirect URLs** list only the production origin and the preview
      pattern, with no wildcard on another domain.
- [ ] **Custom SMTP** is Brevo with the sender on the domain, SPF and DKIM verified (D84).
- [ ] **Email OTP expiry** ≤ 1 hour, as locally (`otp_expiry = 3600`).
- [ ] **Secure password change** (re-authenticate before changing the password): on.
- [ ] **Refresh token rotation** on, with reuse detection.
- [ ] Auth **rate limits** are at their defaults or stricter. The app adds its own (D86).

## 8. Other checks

| Item | Result |
|---|---|
| Secrets only in environment variables, every variable documented in `.env.example`, no `.env*` committed | ✅ GitGuardian runs on every PR |
| The data export is never cached by the service worker (`NetworkOnly`) | ✅ `e2e/export.spec.ts` |
| Signing out leaves no user page in the offline caches, including a late preload | ✅ `e2e/pwa.spec.ts` (#157) |
| Account deletion removes every row and the auth user | ✅ `tests/db/account-deletion.test.ts` |
| Health data only with consent (D105), and withdrawal erases it (D107) | ✅ `tests/db/health-consent.test.ts` |
