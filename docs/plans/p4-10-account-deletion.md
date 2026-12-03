# P4-10 · feat(account): account deletion

> Issue #126, branch `claude/126-account-deletion` (from main after #149). **Approved by AL on 4 Dec 2026** with the
> recommendations: PostHog's bulk delete by distinct ID, verified once by AL; the account is deleted even if PostHog fails.

## Context

PRD §6.1 says account deletion is a hard delete of all the user's rows and files, confirmed by typing a phrase. Its
acceptance criterion: "a deleted account cannot log in and leaves no rows in any user table".

- **D88:** the phrase is "supprimer mon compte" in French and "delete my account" in English (the UI language), shown
  on screen above the field.
- **D93:**
  - deletion runs from Profile, as a server job with the service-role key (AGENTS §5.5 allows it);
  - deleting the auth user cascades to every user row, and stored files are deleted;
  - PostHog is asked to delete the person's events, with a server key;
  - the user is signed out and lands on the landing page with a confirmation.

**Already in place:**
- Every user table cascades from `profiles`, which cascades from `auth.users`. The activity tables use NO ACTION
  toward `user_programmes`, so a single cascade can delete both (the comment in the activity migration).
- Signing out already clears the pages cached for offline use (`clearUserCaches`) and the device store.
- **No files to delete:** the app uses no Supabase Storage, so there's nothing to remove. The service still says so
  in a comment, so a later feature that adds files also adds their deletion.

## Design

### The phrase (`lib/account/delete-phrase.ts`)

- `DELETE_PHRASE = { fr: 'supprimer mon compte', en: 'delete my account' }`.
- `matchesDeletePhrase(input, locale)`: the input is trimmed, and the match ignores case and the kind of apostrophe
  or space. A user who types "Delete my account" isn't refused for a capital letter, and it's still the fixed phrase
  (D88).
- The same check runs in the dialog (the button is enabled on a match) and on the server (Zod), as AGENTS §2 asks.

### The admin client (`server/db/admin.ts`)

- `createAdminClient()` uses `SUPABASE_SECRET_KEY`, and is marked `server-only`.
- It's used by the account-deletion service only. A test checks that no other app file imports it.
- `SUPABASE_SECRET_KEY` is added to `.env.example`, with that rule.
- AL sets it in Vercel (preview and production). The runbook says how.

### The service (`server/services/account.ts` · `deleteAccount`)

1. Signed in, or `not_signed_in`.
2. The phrase in the user's locale (`profiles.locale`), or `invalid_phrase`.
3. **PostHog** (open question 1): with `POSTHOG_PERSONAL_API_KEY` and `POSTHOG_PROJECT_ID` set, call PostHog's bulk
   person deletion by distinct ID (the user's UUID) with `delete_events=true` (EU host only, D17). Without them, the
   step is skipped (local and tests).
   - A failure doesn't stop the deletion (open question 2).
   - Sentry gets a warning, tagged `posthog_deletion`, with the user's UUID only, so AL can retry it by hand
     (runbook).
4. `admin.auth.admin.deleteUser(userId)`: the cascade deletes every row.
   - A failure gives a generic error, and nothing is half done: PostHog may have been asked, but the account is
     intact, and the user can try again.
5. The session cookies are cleared (`signOut`, local scope).
- **No analytics event:** an event sent after deletion would create data again.
- **Rate limit:** none. It needs a session and the phrase, and it can only succeed once.

### Profile: "Delete account"

- **Where:** in the Account section, under the email, a secondary **Delete account** button opens a dialog.
- **What the dialog shows:**
  - that it removes everything for good (workouts, runs, reviews, profile), and can't be undone;
  - a suggestion to download the data first (P4-09);
  - the phrase, shown as is;
  - a field labelled "Type the phrase to confirm".
- **The button:** **Delete my account** is enabled when the phrase matches.
  - Offline, it says a connection is needed (D87).
  - While deleting it shows "Deleting…", and errors are generic.
- **On success,** the device is cleaned as on sign-out: the user caches, the device store (unsynced writes included,
  since the account is gone), and the device user key. Then a full page load to `/?account=deleted`.
- **The landing page** shows "Your account and all its data have been deleted" when `account=deleted` is set.
- All strings are in FR and EN.

## Files

- `lib/account/delete-phrase.ts`, `server/db/admin.ts`, `server/services/account.ts`, `server/services/posthog-deletion.ts`.
- `app/(app)/profile/actions.ts` (`deleteAccountAction`), `components/profile/delete-account.tsx`, `app/(app)/profile/page.tsx`.
- `app/page.tsx` (the landing confirmation), `messages/{fr,en}.json`.
- `.env.example`, `playwright.config.ts` and `ci.yml` (the secret key for the E2E server, from `supabase status`).
- `docs/runbooks/account-deletion.md`: the Vercel variables, checking PostHog's deletion once, and retrying it by hand.

About 350 lines of app code.

### Changed in implementation

- **The phrase is checked in the UI language,** passed by the server action (`getLocale`), not the profile's
  language. D88 says the UI language, and the two can differ (the UI follows the browser until the user saves one).
- **No `server-only` package.** Next.js bundles it internally, but it isn't installed, so TypeScript and the DB tests
  can't resolve it. The guard test (`server/db/admin-guard.test.ts`) does the job instead. It checks that only
  `server/services/account.ts` imports the admin client, and only `server/db/admin.ts` reads `SUPABASE_SECRET_KEY`.
- **The PostHog endpoint** is `POST https://eu.posthog.com/api/projects/:id/persons/bulk_delete/`, with
  `distinct_ids` and `delete_events` in the JSON body (PostHog reads the flags there, not from the query string). A
  PostHog pull request describes answering 400 when no person matches a distinct ID, which is what personless
  events would give. The runbook check in step 2 tells us.
- **FR in E2E:** the sign-up helpers run in English, so the French phrase is covered by the component test.
- **CI:** no workflow change. Playwright's config passes `SUPABASE_SECRET_KEY` from `supabase status` to the E2E
  server, as it does the other keys.

## Rules

D17, D87, D88, D93, PRD §6.1 AC, AGENTS §5.5 (the service-role key only here), and §12 (no personal data in logs;
generic errors; the secret is server-only).

## Tests

- **Unit:**
  - the phrase in FR and EN (case, spaces and apostrophes; the wrong language's phrase is refused);
  - the PostHog call: its URL, body, EU host only, skipped without keys, and a failure reported, not thrown;
  - the dialog: disabled until the phrase matches, offline, the error, success cleaning the device and leaving;
    axe and FR;
  - a guard that only `server/services/account.ts` imports `server/db/admin.ts`.
- **DB (`tests/db/account-deletion.test.ts`):**
  - a user with rows in every user table (the export's table list, P4-09) is deleted. Afterwards, no row in any table
    has their ID, no auth user remains, and another user's rows are untouched;
  - a wrong phrase or no session changes nothing.
- **E2E (`e2e/account-deletion.spec.ts`, mobile and desktop):**
  - log a run, then Profile → Delete account;
  - the button stays disabled until the phrase is typed, then the deletion goes through;
  - the landing confirmation shows;
  - logging in again with the same email and password fails;
  - FR: the phrase is "supprimer mon compte".

## Risks

- **The service-role key is the most powerful secret.** It's used in one server file. The import guard test and
  `server-only` keep it there, and the security review (P4-14) checks it.
- **PostHog's deletion of personless events.** The app sends events with `$process_person_profile: false` (ADR 0006),
  so there are no person profiles. PostHog's docs describe deleting events through a person (bulk delete by distinct
  ID, `delete_events=true`), but don't say whether that reaches personless events. AL checks it once on the EU
  project (runbook) before the beta.

## Open questions for AL

1. **PostHog deletion via its bulk delete by distinct ID**, with two new server variables: a personal API key with the
   person-write scope, and the project ID. Recommended: yes, and you verify once, in the runbook, that it removes a
   test user's events. If it doesn't for personless events, we record that as a known limitation and look at
   PostHog's alternatives. The events hold only the UUID, IDs and counts (ADR 0006).
2. **If PostHog fails, delete the account anyway?** Recommended: yes. The user's request is honoured at once; Sentry
   gets the UUID so you can retry by hand. The alternative, refusing the deletion until PostHog answers, would block
   users during a PostHog outage.

## Verification

`pnpm lint && pnpm typecheck && pnpm test` (100% coverage), `pnpm test:db`, and `pnpm test:e2e` (the full suite on
the production build). Commit when green. Push and open the PR only when AL asks.
