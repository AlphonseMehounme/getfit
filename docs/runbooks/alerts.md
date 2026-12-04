# Alerts and web vitals (D96, D97)

How the app reports problems, and the alert rules AL sets in Sentry (EU, `de.sentry.io`) and PostHog (EU). The code
sends the reports. Nothing alerts until the rules below exist.

## What the app reports

Every alert is a Sentry message `alert: <kind>` with the tag `alert:<kind>` and one fingerprint per kind, so each kind
is a single Sentry issue whose event count grows. Its other tags are IDs, slugs and fixed codes only. Anything else is
dropped before sending (`lib/observability/alerts.ts`, AGENTS §12), and every event still passes through the scrubbers
(`lib/observability/sentry.ts`).

| `alert` tag | Sent when | Other tags | Not an alert |
|---|---|---|---|
| `workout_save_failed` | A workout or run action throws: start, log a set, finish, pause, resume, log, edit or delete a run | `operation` | A refusal the user sees as a message: the window closed, invalid input, already completed |
| `auth_error` | Supabase Auth answers with an unexpected error | `operation` (sign-up, sign-in, sign-out, sign-out-others, reset-request, update-password, verify-email, verify-recovery), `code` | A wrong password, an unconfirmed email, a weak password, a rate limit |
| `sync_failed` | `/api/sync` throws (`where:server`), or a device gives up on a write after 3 failed sends, when it shows "Not synced" (D89) (`where:device`, once per write) | `where`, `write_kind`, `write_id` | A device that is offline: nothing is sent, nothing is counted |
| `sync_conflict` | The server keeps a synced write apart: a conflict's loser or a refused write (D91, D103) | `outcome` (conflict, refused), `write_kind`, `write_id` | A duplicate retry |
| `media_missing` | An exercise image fails to load (the fallback is then shown, PRD §8), or a slug has no manifest entry | `reason` (load_failed, not_in_manifest), `slug` | The 9 intended fallbacks (D18, D27) |

Unexpected errors still reach Sentry as ordinary issues (`onRequestError`). The alert messages add a stable tag to the
ones that matter for the beta.

## Rules to set in Sentry (AL)

Sentry → Alerts → Create Alert → **Issues**, for the project, **environment `production`**, one rule per kind. Set the
action to "Send a notification to" your email (or Slack). Suggested thresholds for a small beta:

| Rule name | When | If | Then |
|---|---|---|---|
| Workout save failed | A new issue is created, **or** the issue is seen more than 3 times in 1 hour | The event's tags match `alert` equals `workout_save_failed` | Email AL |
| Auth error | Same | `alert` equals `auth_error` | Email AL |
| Sync failed | Same | `alert` equals `sync_failed` | Email AL |
| Sync conflict | The issue is seen more than 10 times in 1 day | `alert` equals `sync_conflict` | Email AL (conflicts are expected now and then, so only a burst alerts) |
| Missing media | A new issue is created | `alert` equals `media_missing` | Email AL |

## Today's load time (D96)

Sentry traces 10% of page loads (`tracesSampleRate: 0.1`) and records web vitals for each, LCP included. Today's
page loads are the transaction `/today`.

Sentry → Alerts → Create Alert → **Performance → Largest Contentful Paint**:
- **Metric:** `p75(measurements.lcp)`.
- **Filter:** `transaction:/today`, environment `production`.
- **Time window:** 1 hour.
- **Critical:** above **1500 ms**. **Resolved:** below 1500 ms.
- **Action:** email AL.

Lighthouse CI (P4-17) checks the lab budget on every build. This rule watches real phones.

## Abandonment (PRD §2, D109)

No event is sent. In PostHog EU → Product analytics → New insight → **Funnel**:
- **Steps:** `workout_started`, then `workout_completed`.
- **Conversion window:** 24 hours.
- **Aggregating by:** unique users, or totals for sessions.
- **Abandonment rate:** 100% minus the conversion rate.

Save it to the beta dashboard. A partial save counts as saved, because `workout_completed` carries `status: partial`.

## Testing a rule on a preview

Previews report to Sentry with environment `preview`. To check a rule end to end, temporarily add `preview` to its
environment filter, then:
- **`media_missing`:** open an exercise page with the image blocked. In the browser devtools, Network → block the
  request URL `pull-up`, then reload `/library/pull-up`.
- **`sync_failed` (device):** go offline in devtools, log a set, go back online with the request URL `/api/sync`
  blocked, and wait for three attempts (about 3 minutes) until "Not synced" shows.
- **`auth_error`, `workout_save_failed`, `sync_failed` (server):** these need a real server error. Check them by
  reading the unit tests (`lib/observability/alerts.test.ts`) rather than breaking a preview.

Remove `preview` from the filter afterwards.
