# Runbook: account deletion (P4-10, D93)

Deleting an account (Profile → Delete account, after the phrase, D88) runs on the server:
1. PostHog is asked to delete the user's events.
2. The auth user is deleted with the Supabase service-role key. The database's cascades remove every user row.
3. The session is cleared, and the device is cleaned as on sign-out.

The app stores no files, so there are none to delete.

## 1. Set the variables in Vercel (before the beta)

In the Vercel project → Settings → Environment Variables, for **Preview** and **Production**:

| Variable | Value | Notes |
|---|---|---|
| `SUPABASE_SECRET_KEY` | Supabase dashboard → Project Settings → API Keys → a **secret** key (`sb_secret_…`) | Server only. Never prefix it with `NEXT_PUBLIC_`. Without it, deleting an account fails with a generic error. |
| `POSTHOG_PERSONAL_API_KEY` | PostHog → Settings → Personal API keys → new key with the **person:write** scope, limited to the GetFit project | Server only. |
| `POSTHOG_PROJECT_ID` | PostHog → Project settings → Project ID | |

Redeploy after setting them. Locally, `.env.local` takes `SUPABASE_SECRET_KEY` from `pnpm exec supabase status`
(SECRET_KEY). Leave the PostHog pair empty locally.

The security review (P4-14) checks that the secret key is used only by `server/db/admin.ts`. A unit test
(`server/db/admin-guard.test.ts`) enforces that in CI.

## 2. Check once that PostHog really deletes the events (before the beta)

GetFit sends events without person profiles (`$process_person_profile: false`, ADR 0006). PostHog's bulk deletion
works through persons, and its docs don't say whether personless events are covered. Check it once on the EU project:

1. On a preview, sign up a test account, and log a workout and a run. That sends `workout_started`, `workout_completed`
   and `running_session_logged`.
2. In PostHog → Activity, filter by the test user's UUID (Profile shows no ID; use the `user_id` from the
   `profiles` row in Supabase). Note the events.
3. Delete the account from Profile.
4. In Sentry, check there's **no** `posthog deletion failed` warning for that UUID.
   - A warning with `reason: status 400` means PostHog found no person for the ID, so the personless events were
     **not** deleted. Record it in the PRD's known limitations and tell Claude: the alternative is PostHog's event
     deletion by property, or keeping person profiles.
5. After PostHog's deletion has run (it's asynchronous, from hours to days), check in Activity that the user's
   events are gone.

Record the outcome and the date here.

| Date | Result | By |
|---|---|---|
| | | |

## 3. A PostHog deletion that failed

Sentry: `posthog deletion failed` (warning), tag `posthog_deletion: failed`, `extra.user_id` = the deleted user's
UUID. The account itself was deleted; only the analytics deletion needs a retry:

```sh
curl -X POST "https://eu.posthog.com/api/projects/$POSTHOG_PROJECT_ID/persons/bulk_delete/" \
  -H "Authorization: Bearer $POSTHOG_PERSONAL_API_KEY" -H "Content-Type: application/json" \
  -d '{"distinct_ids": ["<user_id>"], "delete_events": true}'
```

Then resolve the Sentry issue. The UUID links to nothing once the account is gone. Don't copy it anywhere else.
