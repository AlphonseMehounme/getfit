# P4-15 · Alerts and web vitals (#131)

## Goal

Make the D97 alerts possible, and measure Today's load in the field (D96):
- **The alerts:** failed workout saves, auth errors, sync failures and conflicts, missing media (fallback shown), and
  Today's p75 LCP over 1.5 s.
- **What the code does:** it reports each one to Sentry with a fixed `alert` tag and IDs only.
- **What AL does:** set the alert rules in Sentry, following `docs/runbooks/alerts.md`.
- **Also:** `workout_abandoned` (PRD §2), which is defined but never sent today.

## Rules involved

- **D96, D97:** the alerts and the web vitals.
- **PRD §2:** the abandonment metric.
- **PRD §12:** monitoring.
- **AGENTS §12:** no personal data in any report. Reports go through the existing scrubbers (`sentry.ts`), and tags
  are fixed enums.
- **PRD §8:** a failed asset shows the category fallback.

## What the survey found

| Alert (D97) | Today | Plan |
|---|---|---|
| Failed workout saves | Unexpected errors in server actions reach Sentry through `onRequestError`, untagged. Refusals such as a closed window or invalid input are expected, not failures. Offline, a write that fails 3 times shows "Not synced" (D89) and reaches nothing | Tag unexpected errors in the workout and run actions as `workout_save_failed`. Report the outbox's third failure from the browser, once per write, as `sync_failed` |
| Auth errors | `server/services/auth.ts` logs unexpected Supabase errors to the console only | Report them as `auth_error`, with the error code only |
| Sync failures and conflicts | `/api/sync` exceptions go to Sentry untagged. Conflicts send the `sync_conflict` analytics event | Tag `/api/sync` exceptions as `sync_failed`. Report each conflict or refused write as `sync_conflict`, with IDs and the record type |
| Missing media | A manifest `fallback` is intentional (9 exercises, D18), so it's not an alert. **Bug:** an image that fails to load shows a broken image, not the fallback (PRD §8) | On an image load error, show the category fallback and report `media_missing` with the slug. Also report a slug with no manifest entry |
| Today p75 LCP > 1.5 s | Sentry traces are sampled at 10%, with `browserTracingIntegration` on by default, so LCP is already measured per page load | Confirm `/today`'s page loads are named `/today`. The rule is set in Sentry (runbook) |

## Design

- **`lib/observability/alerts.ts`:**
  - `reportAlert(kind, ids)`, where `kind` is one of the five tags and `ids` holds UUIDs, slugs and fixed codes
    only, checked by a Zod schema like `events.ts`;
  - it calls `Sentry.captureMessage` with `level: 'error'`, `tags: { alert: kind }` and a fingerprint per kind, so
    each alert is one issue in Sentry;
  - it works in the browser and on the server.
- **`wrapAction(kind, action)`:** reports an action's unexpected exception (a thrown error, never a returned refusal)
  with its tag, then rethrows.
- **`workout_abandoned` (question 1):** see below.
- **`docs/runbooks/alerts.md`:** each alert's Sentry rule (filter, threshold, action), the LCP rule, where to see
  them, and how to test each one on a preview.

## `workout_abandoned` (question 1)

PRD §2 defines abandonment as sessions started and not saved within 24 h, divided by sessions started. Sending an
event 24 hours later needs something running then. Three options:

- **A. PostHog computes it (recommended).**
  - A funnel from `workout_started` to `workout_completed` (status completed or partial) with a 24-hour window. Its
    drop-off is the abandonment rate.
  - No new job, no new key in the app.
  - It counts users who never come back, which is the most important case.
  - `workout_abandoned` is removed from the event list, and the metric's source becomes "derived in PostHog".
  - Needs a D-number, since PRD §2 names the event.
- **B. Sent when the user comes back.** Any request that finds an in-progress session started more than 24 hours
  earlier sends the event once and marks it. That needs a migration. It misses users who never return.
- **C. A scheduled job.** A Vercel Cron route reads every user's open sessions. That needs the service-role key in
  a request path, which AGENTS §5.5 forbids. It's not recommended.

## Files

- `lib/observability/alerts.ts`, plus tests.
- `server/services/auth.ts`: `auth_error`.
- The workout actions, `train/runs` actions and `api/sync/route.ts`: tagged with `wrapAction`.
- `server/services/sync.ts`: `sync_conflict` alerts.
- `lib/offline/sync-client.ts`: `sync_failed` on the third failure.
- `components/exercise/exercise-media.tsx`: falls back on load error and reports. `lib/media` reports a slug
  missing from the manifest.
- `lib/observability/sentry.ts`: confirm `/today` is the transaction name; tracing is unchanged.
- `lib/observability/events.ts`, `docs/PRD.md`: question 1.
- `docs/runbooks/alerts.md`.

## Tests

- **Unit:**
  - `reportAlert` sends the tag, the fingerprint and only the allowed IDs, and refuses free text;
  - its events pass through the scrubber;
  - `wrapAction` reports thrown errors and lets refusals through;
  - the sync client reports once on the third failure;
  - the media component shows the fallback on a load error and reports once.
- **DB:** a sync conflict reports `sync_conflict` with IDs only.
- **E2E:** an exercise image that fails to load shows the fallback, with its alt text.
- The suite: `lint`, `typecheck`, `test` (100%), `test:db`, and the E2E specs for media and the workout.

## Risks

- **Alert noise:** only unexpected errors are tagged. Refusals such as a closed window, invalid input or a rate limit
  are never alerts.
- **Sentry quota:** reports are fingerprinted per kind and rare by design.

## Answers (AL, 4 Dec 2026)

1. Option A: abandonment is a 24-hour PostHog funnel, and the event is removed (D109).
2. Missing media means a load failure or a slug missing from the manifest; intentional fallbacks never alert.
3. Only unexpected errors are failed saves.
4. One browser report per write, at its third failure.
