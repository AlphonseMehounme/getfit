# P4-09 · feat(account): data export

> Issue #125, branch `claude/125-data-export` (from main after #148). **Approved by AL on 3 Dec 2026** with the
> recommendations: the sync tables are exported, and the CSV formula guard is applied.

## Context

PRD §6.1 and principle 6 say users own their data, with a full export. D92 fixes the format:
- one ZIP, `getfit-export-YYYY-MM-DD.zip`, holding `export.json` (every user table, in database units) and one CSV
  per table;
- built on the server, on request, for the signed-in user, with RLS applying;
- rate-limited to 3 an hour per user (D86; `RATE_LIMITS.export` and the `export-user` scope already exist from P4-08);
- soft-deleted rows are left out;
- a ZIP library, `fflate`, is added.

The export needs a connection, and says so clearly (D87).

## Design

### What is exported (`server/repositories/export.ts`)

The user tables, in one list, `EXPORT_TABLES`, read with the user's session, so RLS returns only their rows (AGENTS
§5.5):

| Table | Filter |
|---|---|
| `profiles`, `user_goals`, `user_equipment`, `user_availability`, `user_programmes` | none |
| `schedule_overrides`, `prescription_overrides`, `weekly_reviews` | none |
| `workout_sessions`, `running_sessions`, `body_measurements`, `fitness_tests` | `deleted_at is null` |
| `workout_sets` | only sets of sessions that aren't deleted |
| `sync_conflicts`, `sync_writes` | none: writes the server kept apart, with their payloads (D103), and the sync ledger. Both are the user's data. |

- **Left out:** the content tables (programmes and exercises, the same for everyone) and `rate_limits` (keys are
  HMACs linked to no user, D86).
- **Paging.** Each table is read in pages of 1,000, because the API caps a response at 1,000 rows (`max_rows`). So a
  long history is never cut off.
- **Order.** Rows are ordered by primary key, so two exports of the same data are identical.

### The files (`lib/export/`)

- **`export.json`:** `{ "format": 1, "exported_at": "<ISO>", "tables": { "<table>": [rows…] } }`. Values are as
  stored: metres, seconds, kg, cm and UTC timestamps (AGENTS §6). Nothing derived is added, such as pace or age.
- **`<table>.csv`:** RFC 4180.
  - The header is the row's columns.
  - Values: null is empty; jsonb and arrays are written as JSON.
  - Fields with a comma, quote or line break are quoted, with quotes doubled.
  - A text value starting with `=`, `+`, `-`, `@`, a tab or CR gets a leading `'`, so a spreadsheet doesn't run it
    as a formula (OWASP CSV injection). Numbers are never changed. (See open question 2.)
  - An empty table is an empty file (no rows, so no columns to name).
- **The ZIP:** `fflate`'s `zipSync`, built in memory. One user's data is small: a full programme is a few hundred
  rows.

### The service and the route

- **The service:** `server/services/export.ts` · `buildExport(client, clock)`.
  - Signed out: `null`.
  - Otherwise `{ filename, bytes }`. The date in the file name is today in the user's time zone, from the injected
    clock.
- **The route:** `app/api/export/route.ts` · `GET`.
  - It needs a session: 401 without one.
  - Rate limit `export-user`: 429 with the generic "try again in a moment" (AGENTS §12).
  - Success: 200 `application/zip`, with `Content-Disposition: attachment; filename="getfit-export-YYYY-MM-DD.zip"`
    and `Cache-Control: no-store`.
  - Errors go to Sentry with no personal data. The route uses the request clock (`getRequestClock`, D30), so E2E
    can fix the date.

### Profile: "Your data"

A new section at the end of Profile, before signing out:
- a line on what's in the export, and a **Download my data** button (`DownloadData`, a client component);
- the button fetches `/api/export`, then saves the response as the named file (a blob URL), with states for
  "Preparing…", rate-limited ("You've downloaded your data several times in the last hour. Try again later."), a
  generic error, and offline ("Downloading your data needs a connection", D87).

PRD §12 lists no analytics event for an export, so none is sent. All strings are in FR and EN.

## Files

- `apps/web/package.json`: `fflate` (D92; why: ZIP in memory, no native code, small).
- `server/repositories/export.ts`, `server/services/export.ts`, `app/api/export/route.ts`.
- `lib/export/csv.ts`, `lib/export/archive.ts`.
- `components/profile/download-data.tsx`, `app/(app)/profile/page.tsx`.
- `messages/{fr,en}.json`: `Profile.data.*`.

About 300 lines of app code.

### Changed in implementation

- **The export is never cached by the service worker.** Serwist's default rules keep `GET /api/*` answers for a day
  (NetworkFirst, 10 s timeout). The ZIP of a user's data would then stay in the browser's cache, even after sign-out
  on a shared device, and a slow export could be answered with an old copy. `app/sw.ts` now routes `/api/export` as
  `NetworkOnly`, ahead of the defaults. The E2E test checks that no cached copy exists, and it failed on the build
  without the fix.
- **`fflate` is also a root dev dependency** (same pinned version), so the DB and E2E tests can unzip the file.
- **The export is limited to 3 an hour, as D86 says.** The DB test checks that the fourth export is refused.

## Rules

D86, D87, D92, BR-25 (read only, nothing changed), PRD §6.1, AGENTS §5.5 (the user's session), §6 (database units),
and §12 (no personal data in logs; generic errors).

## Tests

- **Unit:**
  - CSV: commas, quotes, line breaks, null, jsonb and arrays, formula prefixes, numbers left alone, an empty table;
  - the archive: unzipped with `fflate` in the test, `export.json` and one CSV per table;
  - the route: 401, 429, and a 200 with its headers and file name;
  - `DownloadData`: success saves the file, plus rate-limited, error, offline, axe and FR.
- **DB (`tests/db/export-service.test.ts`):**
  - Every user table is exported. The test lists every `public` table with RLS from `pg_tables`, minus the content
    tables and `rate_limits`, and compares it with `EXPORT_TABLES`, so a table added later fails the test until it's
    exported.
  - Only the user's own rows: user B's are never there.
  - Soft-deleted rows, and the sets of a deleted workout, are left out.
  - More than 1,000 rows in a table are all exported (paging).
  - Signed out: `null`.
- **E2E (`e2e/export.spec.ts`, mobile and desktop):** log the reference run, then Profile → Download my data.
  - The download is named `getfit-export-2026-11-29.zip`.
  - Its `export.json` holds the run (10,840 m, 4,770 s) and the profile.
  - Its CSVs include `running_sessions.csv`.
  - axe on the section.

## Risks

- **Memory.** The ZIP is built in memory. That's fine at one user's scale. A streamed ZIP can come later if exports
  grow.
- **A new table forgotten.** The DB test fails until it's added to `EXPORT_TABLES` (or explicitly left out, with the
  reason).

## Open questions for AL

1. **`sync_conflicts` and `sync_writes` in the export?** Recommended: yes. They're the user's data (payloads of
   writes kept apart, and the ledger), and GDPR access covers them.
2. **The CSV formula guard** (a leading `'` on text starting with `=`, `+`, `-` or `@`)? Recommended: yes, because
   it's the standard protection when a CSV is opened in a spreadsheet. The cost: such text, e.g. a note "-2 reps",
   shows the `'` in a plain text editor. `export.json` is always unchanged.

## Verification

`pnpm lint && pnpm typecheck && pnpm test` (100% coverage), `pnpm test:db`, and `pnpm test:e2e` (the export spec on
the production build). Commit when green. Push and open the PR only when AL asks.
