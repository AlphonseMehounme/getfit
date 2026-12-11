# Community phase 1 — Friends: plan

> Written 11 Dec 2026 from the Community spec (Claude Doc "GetFit Community", AL's decisions of 11 Dec 2026).
> The decisions below are recorded in the PRD decision log as D111–D122 (PRD v2.29).
> **AL (11 Dec 2026):** asked to start building Community now, Friends first, one PR per phase. Minimum age stays 15
> (D106), with safeguards for 15–17. D112–D122 are the smaller defaults taken while building, accepted with this
> plan unless AL objects.

## Goal

Members can find each other, say hi and chat, safely:
- a **Community** tab (replacing Profile in the mobile bar) with Friends: a member directory and Messages;
- a public profile (display name, optional city and bio, badges), shown only after a one-time "what others see"
  screen with "Hide me";
- one-to-one text chat started by "Say hi", with blocking, reports and deleting a conversation;
- safeguards for members aged 15–17 (D112, D113, D115, D116);
- export and account deletion cover the new data (D122).

Out of phase 1: the admin dashboard and coach requests (phase 2), gyms (phase 3), marketplace (phase 4), photos,
images, groups, live connection, notifications.

## Decisions (PRD D111–D122)

| # | Short |
|---|---|
| D111 | Community replaces Profile in the bottom bar; Profile moves to a header avatar |
| D112 | Birth year asked once on joining, owner-only table; "age this year"; minor = 15–18 this year |
| D113 | Adults listed by default, minors hidden by default and only ever seen by minors |
| D114 | Display name, city, bio, badges; no photo; search by name; filter Everyone / Coaches |
| D115 | Say hi = first message; 3 messages before a reply; adults can't say hi to minors first; 24 h new-account wait; 20 hi/day, 30 msgs/min |
| D116 | Text only, ≤ 2,000 chars; minor chats refuse links/emails, no read receipts |
| D117 | Blocks are silent and two-way |
| D118 | Reports with reason and note, reported message copied; AL reads them in Supabase until phase 2 |
| D119 | Deleting a conversation hides it from one side until a new message |
| D120 | Edit profile, hide/show, who can start a chat (everyone/nobody), undo blocks |
| D121 | No live connection: 10 s refresh while visible, and on focus |
| D122 | Export and deletion cover community data; analytics events carry IDs only |

## Files

- `packages/domain/src/community/`: `age`, `links`, `directory`, `contact`, `conversation` (+ tests).
- `supabase/migrations/20261211160000_community_friends.sql`: tables `community_members`, `community_ages`,
  `badges`, `conversations`, `conversation_members`, `messages`, `blocks`, `reports`, RLS on each; helpers in a
  `private` schema (not exposed by the API); writes to chats only through `start_conversation` and `send_message`
  (security definer), which check every rule again as the last line.
- `apps/web/lib/validation/community.ts`, `server/repositories/community.ts`, `server/services/community.ts`.
- `server/rate-limit.ts` (three new limits), `lib/observability/events.ts` (four events), export repository.
- `app/(app)/community/`: Friends, member page, Messages, chat, settings; loading and error states.
- `components/community/*`, `components/layout/mobile-header.tsx`, `main-nav.tsx`.
- `messages/fr.json`, `messages/en.json`: `Community` namespace.

## Tests

- Domain unit tests for every rule (age bands across years and time zones, directory visibility, say-hi and
  message rules, unread/seen, deleted conversations).
- DB tests (`tests/db/community-friends.test.ts`): RLS isolation for each table, minors hidden from adults, adults
  refused when saying hi to a minor first, the 3-message limit, links refused in minor chats, blocks both ways,
  report excerpts, birth year unreadable by others, deletion leaves "Deleted member" and removes the conversation
  once both are gone. The global isolation and deletion tests list the new tables.
- Component tests for the forms, directory, chat and actions; validation and rate-limit tests.

## Risks and open points

- **Legal:** a French law on social networks for under-15s applies from 1 Sep 2026; Community stays 15+, but a
  lawyer check is advised before opening it widely. The privacy policy needs a Community section before release.
- **Moderation load:** reports are read by hand in the Supabase dashboard until the phase 2 admin dashboard.
- **Polling cost:** 10 s refresh per open chat; Realtime can replace it later (D121).
- **Hosted database:** the migration is applied locally only. It must not be pushed to the hosted Supabase
  without AL's go-ahead.
