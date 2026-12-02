# P4-05b · feat(workout): starting a workout offline

> Issue #121, branch `claude/121-offline-start` (from main after #143). Second half of P4-05 (see
> `p4-05-workout-outbox.md`). Approved by AL on 1 Dec 2026, with the later-day card and the `/train/device` address.

## Context

P4-05a put the workout screen's writes through the outbox. Starting a workout still needs a connection: the start
is a server action, and `/train/<sessionId>` is server-rendered from the session row, which an offline start hasn't
created yet. D90 asks for more: today's session, or a late one within the D14 window, can be started offline from
the cached schedule. The domain's start rules run on the device (D23), and the server checks again on sync.

The server half is already done (P4-04b): `startFromDevice` re-checks the start at the device's time (D102), creates
the session linked, or unlinked with `kept_unlinked` when the schedule refuses it (D90, D104).

What's missing is all on the device:

1. **What to start from.** The device needs the session's prescriptions and display content, and the inputs of
   `canStartSession`.
2. **Where to show it.** A workout screen page that renders with no server.

## Scope

- **In:** the start button on the cached Today (and Train, which uses the same `SessionAction`) starts offline when
  the device can't reach the server, for the session that page shows. That covers "open Today in airplane mode and
  start Strength A" (the P4-07 exit).
- **Also in (recommended, see open question 1):** when the cached Today is from an earlier day, a client card at the
  top of Today offers the session the device's own date has, from the start kits. Without it, a user who last opened
  the app on Monday and goes offline on Wednesday sees Monday's stale card with no way to start Strength B.
- **Out:** moving or skipping offline (D87), and runs (P4-06).

## Design

### The start kit (`lib/offline/start-kit.ts`, db version 3)

Today, rendered online, stores on the device one **start kit** per strength session of the current week that isn't
finished. Each kit holds:

- `programmeDayId`, `date` (after overrides), the user's `timeZone`;
- `status` at render time, and `workoutSessionId` (the open or partial one to resume, D32);
- `title`, `loadUnit`;
- the exercises as the workout screen takes them: prescription (after deload and accepted overrides, BR-17, BR-19),
  name, cues, media and substitutes (D40);
- `renderedAt`.

How it's stored:

- in a new Dexie table `startKits`, keyed by `programmeDayId`;
- the whole week is replaced on each online Today render, so it's never stale by more than the last visit;
- it's written by a small client component, `StoreStartKits`, which renders nothing;
- it's built on the server by `getStartKits` in the schedule service, from the same data `getToday` and
  `prepareStart` use (AGENTS §5.3).

Kits are deleted with the user's database at sign-out (P4-05a already does this).

### Starting on the device (`lib/offline/start-offline.ts`)

`startOffline(db, kit, now)`:

1. Re-run the start check on the device clock. The status is re-derived with the domain's `sessionStatus`, because a
   kit stored as `scheduled` may be `missed` now. Then `canStartSession(status, date, now, timeZone)` (D23, D14).
   - If it's refused, the reason is shown with the same messages as online.
2. Resume or start:
   - **Resume:** a kit with an open `workoutSessionId` resumes it.
   - **Start:** otherwise a new session ID is made on the device. The local copy and a `workout.start` outbox entry
     are written in one transaction (as `saveWorkoutWrite`). `LocalWorkout` gains `start: { programmeDayId,
     startedAt, writeId }`.
3. It returns the session ID.

`PrimaryAction` tries the server action first. When that fails on the network (offline, or the fetch throws), it
falls back to `startOffline` with that day's kit and opens the device page. A server refusal stays a refusal, with no
fallback.

### The device workout page (`/train/device`)

- **A static client page,** precached by the service worker (an `additionalPrecacheEntries` entry, like `/offline`).
  It takes the session in the query: `/train/device?session=<id>`.
- **It sits outside the `(workout)` layout,** because that layout's server-side auth check can't run offline. It
  mounts the `SyncProvider` itself, for the user named in a small key (`getfit-user`) that the provider writes to
  `localStorage` when it opens. It holds an ID, nothing personal.
- **It renders `DeviceWorkoutScreen`** from the kit and the local copy:
  - sets from the copy;
  - elapsed time from `start.startedAt` and the copy's pause.
  - The writes go through the outbox, as in P4-05a.
- **Once the start is answered** (online, and the outbox has sent it):
  - `applied`: it replaces itself with `/train/<id>`, where the server page takes over;
  - `kept_unlinked`: same, and the notice says so (P4-05a's message).
- **Refused, for another reason:** the generic notice; the writes are kept in `sync_conflicts` (D103).
- **Nothing to show:** an unknown session, no kit, or no store. It shows "This workout isn't on this device" with a
  link to Today, never an empty screen.

### Today, opened on a later day (if approved)

`OfflineStartCard` (client) compares the device's local date with the page's date. When they differ and a kit exists
for the device's date, it shows that session's title and a Start / Resume button (same `startOffline`). The start
rules stay in the domain; the card only chooses which kit to show.

### Changed in implementation

- **The device page's assets.** The service worker precaches the page's HTML, but not the JavaScript and CSS it loads
  (Serwist caches `/_next/static` only once fetched). Started offline before ever being opened, the page failed to
  load its chunks. Today now fetches the device page and the assets it references once, while online
  (`warm-device-page.ts`), so they are cached.
- **No sends while the browser is offline.** The outbox counted a failed send as an attempt even when the browser
  reported being offline. Starting offline and logging two sets reached three attempts and showed "Not synced". The
  sync client now skips sending while `navigator.onLine` is false (D89: sent "while online"). A send that fails while
  the browser thinks it's online still counts.
- **`/train/device` is a public path** in `lib/auth/paths.ts`. It renders no user data, and a redirect to the login
  page would otherwise be what gets precached. `/api/sync` still requires a session (D8).
- **The outbox provider is mounted in the Today page**, around its content, not in the `(app)` layout. A first try in
  the layout made React render every app page twice: the provider's context changes when the device store opens,
  and a context update above a page whose content is still streaming in (its `loading.tsx` boundary) makes React
  render that page again on the client, leaving the server's copy in place. P4-06 should mount it the same way for
  runs.
- **Resuming offline:** an in-progress workout opens its own page (`/train/<id>`, available offline once visited); a
  partial one says it needs a connection, because its sets are on the server.
- **Elapsed time** on the device page counts from the device start; a pause taken before a reload isn't subtracted
  until the server's page takes over (display only, the server computes the duration).

### Fixed after the first CI run (PR #144)

CI failed "kill the page mid-workout, reopen" on both projects. Three causes, none of them new to this PR's code, but
its timing made them show:

- **The test killed the page before set 2 was on the device.** "Saved on this device" shows as a write starts (#143),
  a moment before IndexedDB commits it. The E2E specs that kill or reload the page offline now wait until the set is
  in the device's copy (`deviceSetSlots`). The assertions after the reopen are unchanged.
- **The reopened screen could miss the device's copy.** The sync client sends as the store opens, and its answer
  clears the copy, while the screen read the copy only after a render. The provider now reads the copies before the
  first send (`copyAtOpen`), and the screen uses that read.
- **A reconnect during an offline pass was lost.** `flush()` joined a pass that had already stopped (offline), so
  nothing was sent until the next 60 s tick. A flush during a pass now runs one more pass after it.

## Files

- `lib/offline/db.ts`: version 3 adds `startKits`.
- `lib/offline/start-kit.ts`: types, `storeStartKits`, `readStartKit`, `kitForDate`.
- `lib/offline/start-offline.ts`: `startOffline`.
- `lib/offline/local-workout.ts`: `start` on the copy, cleared when answered.
- `lib/offline/sync-provider.tsx`: writes `getfit-user`.
- `server/services/schedule.ts`: `getStartKits`, which reuses `resolveSession`, exercise info and substitutes.
- `components/today/store-start-kits.tsx`, `components/today/offline-start-card.tsx`.
- `components/today/primary-action.tsx`: the network fallback.
- `app/(device)/train/device/page.tsx` plus `components/workout/device-start-page.tsx`.
- `app/serwist/[path]/route.ts`: precache `/train/device`.
- `messages/{fr,en}.json`: `Workout.device.*`, `Today.offlineStart.*`.

## Rules

D14, D23, D32, D40, D87, D89, D90, D102, D103, D104, BR-5, BR-6, BR-17, BR-19, BR-25, AGENTS §5 (the check stays in
the domain, and the kit is built by the service), §12 (no personal data in the `getfit-user` key or logs).

## Tests

- **Unit (Vitest + fake-indexeddb):**
  - `start-kit`: store replaces the week; read by day and by date.
  - `startOffline`, with an injected clock, in two time zones and across a DST change:
    - allowed on the day;
    - allowed late within D14;
    - refused too early and after the window;
    - a `scheduled` kit read the next day counts as missed and is still startable;
    - resume reuses the open session;
    - the copy and the outbox entry are written together.
- **Service:** `getStartKits` matches what `prepareStart` would snapshot for the same day, deload week and an
  accepted override included (one implementation, AGENTS §5.3).
- **Components:**
  - `PrimaryAction`: on a network failure it starts offline and opens the device page; on a server refusal it doesn't;
  - the device page: renders from the kit and copy, hands over to `/train/<id>` once answered, shows
    `kept_unlinked`, and shows the empty state;
  - `OfflineStartCard`: shown only on a later device date with a kit;
  - axe, FR.
- **E2E (`e2e/workout-offline-start.spec.ts`, mobile and desktop):**
  - Open Today online, go offline, reload Today (from cache), start Strength A, log two sets, go back online. It
    syncs once: one session linked to the day and two sets on the server, and the page is now `/train/<id>`.
  - Same, with the day completed on another "device" (a server-side fixture) before sync: kept unlinked, notice
    shown.
- `test:db` unchanged (no schema change), run anyway.

## Size

About 450 lines of app code plus tests. That's over the 400 target, because the kit, the device page and the
fallback only work together. Without the later-day card (open question 1) it's about 370.

## Risks

- **The kit and the server's snapshot differ.** This happens if an override was accepted on another device since the
  last online visit. The server's snapshot wins at sync (BR-25). Sets are keyed by exercise and set number, so the
  logged sets still land, and an extra or missing slot only changes what the summary shows after sync. It's noted
  in the code, and the service test keeps both built the same way.
- **Precaching a page that's normally behind auth.** `/train/device` renders no user data on the server, only the
  shell. Everything comes from the device's store, which is per user and deleted at sign-out.
- **The device clock is wrong.** The server refuses writes more than 5 minutes ahead (D102), and those are kept in
  `sync_conflicts` (D103) with the notice shown.

## Open questions for AL

1. **The later-day card.** Should cached Today offer the session of the device's date when the page is from an
   earlier day? Recommended: yes. Otherwise offline start only works if Today was opened online that same day.
2. **The `/train/device?session=` address.** It's a separate static page, not `/train/<id>`, because a dynamic
   server page can't be precached for an ID created offline. Fine?

## Verification

`pnpm lint && pnpm typecheck && pnpm test`, `pnpm test:db`, and `pnpm test:e2e` (the workout specs, mobile and
desktop). Commit when green; push and open the PR only when AL asks.
