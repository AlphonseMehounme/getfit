# P4-13 · The in-app feedback form (#129)

## Goal

Beta users can send feedback from Profile (D82): a message (required, ≤ 2,000 characters), the screen it's about
(optional, from a list), and a rating from 1 to 5 (optional). It's saved in a `feedback` table with owner-only RLS
(insert and read own) and the app version. AL reads it in the Supabase dashboard. Nothing else personal is
collected.

## Rules involved

- **D82:** the form, the table, RLS.
- **D87:** it needs a connection and says so.
- **AGENTS §6:** RLS in the same migration, an isolation test, the client-generated ID, `timestamptz` in UTC.
- **AGENTS §12:**
  - no message text in logs, Sentry or analytics;
  - input validated on the server;
  - rate-limited (question 3).
- **D85:** the privacy policy gains its "Feedback" line, as P4-12 noted.
- **D92, D93:** the export includes the table, and deletion cascades. Both have tests that list every user table, so
  they fail until the table is added.

## Behaviour

- **Profile, "Send feedback" section:**
  - a message textarea with a live character count (`1,234 / 2,000`);
  - a "Which screen?" select, optional;
  - a 1–5 rating, optional (the existing `Scale`);
  - a Send button.
- **After sending:** the form clears and shows "Thanks, your feedback was sent." Several messages can be sent.
- **Errors:** offline, it says a connection is needed (D87). A refused message gives a field error, and a server
  failure a generic error. The text the user typed is kept in all three cases.
- **Server:**
  - validates with the same Zod schema as the form;
  - checks the rate limit;
  - inserts with the user's session, so RLS applies;
  - adds the app version itself, so the client can't set it.
- **Analytics:** nothing about the message is sent. No new event (none is listed in PRD §12).

## Data

```sql
create table public.feedback (
  id uuid primary key,                         -- made on the device (AGENTS §6): a retry never duplicates
  user_id uuid not null references public.profiles (id) on delete cascade,
  message text not null check (char_length(btrim(message)) between 1 and 2000),
  screen text check (screen in (...)),         -- question 1
  rating smallint check (rating between 1 and 5),
  app_version text not null,
  created_at timestamptz not null default now()
);
-- RLS: select and insert own only (no update, no delete: a sent message is final).
```

## Files

- `supabase/migrations/<ts>_feedback.sql`, plus `server/db/types.ts` regenerated.
- `lib/validation/feedback.ts`: the schema and the screen list.
- `server/repositories/feedback.ts`, `server/services/feedback.ts`.
- `server/rate-limit.ts`: the `feedback` limit (question 3).
- `server/config/app-version.ts`: the version (question 2).
- `components/profile/send-feedback.tsx`, and the Profile page and its action.
- `server/repositories/export.ts`: `feedback` added to `EXPORT_TABLES`.
- `messages/{fr,en}.json`: the form, and the privacy policy's "Feedback" line.
- `docs/PRD.md`: D108 (the screen list, version and limit), if approved.

## Tests

- **`test:db`:**
  - saved with the device ID, and a retry doesn't duplicate;
  - invalid input refused (empty, over 2,000 characters, an unknown screen, a rating of 0 or 6);
  - the version is set on the server;
  - rate-limited;
  - signed out is refused;
  - RLS: B can't read or insert as A, and nobody can update or delete;
  - the export and deletion tests now include `feedback`.
- **Components:** the count, validation, sent, offline, failure and rate-limited states; axe.
- **Unit:** the schema and the version.
- **E2E:** sent from Profile, then confirmed, at 360 px and 1440 px, both themes via axe.
- **The suite:** `lint`, `typecheck`, `test` (100%), `test:db`, `test:e2e`.

## Risks

- **Personal data in free text:** users may write anything. The policy says so, the text never leaves the database
  except in the user's own export, and AL reads it in the dashboard only.
- **Size:** about 350 lines plus tests and messages.

## Answers (AL, 4 Dec 2026)

All four recommendations were approved and recorded as D108: the screen list above; the 7-character commit as the
version; 10 messages an hour per user; kept until the account is deleted.
