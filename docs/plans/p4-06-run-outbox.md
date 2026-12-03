# P4-06 · feat(running): the run log through the outbox

> Issue #122, branch `claude/122-run-outbox` (from main after #145). **Approved by AL on 3 Dec 2026** with the
> recommendations: two PRs, like P4-05: **P4-06a** (the run form, edit and delete through the outbox) and **P4-06b**
> (logging a run from a device that is already offline); offline linking as below; a confirmation after an offline
> save.

## Context

P4-05 put the workout screen through the outbox and let a workout start offline. Runs still write through server
actions: `logRunAction`, `editRunAction` and `deleteRunAction`.

The server half is already done (P4-04a):
- `run.upsert` and `run.delete` are in the protocol;
- `runFromDevice` logs a new run or edits a known one at the device's time (D102), with the latest version winning (D91);
- if the chosen link was taken in the meantime, the run is saved unlinked and answered `kept_unlinked` (D91, D104);
- a deletion older than the run's last edit loses.

So, as in P4-05, **nothing changes on the server.** What's missing is on the device:

1. **The writes.** Saving or deleting a run calls the server directly, so with no connection the user sees an error,
   and nothing is kept (BR-6).
2. **The link question (D33).** It's fetched from the server for the run's date. Offline the fetch fails, the form
   stays on "Checking…" and Save stays disabled.
3. **The run's ID.** `/train/run/new` makes the ID on the server. Served from the cache offline, the page would reuse
   the same ID for every run logged from it, and the second run would overwrite the first as an "edit".
4. **Where a run is logged from offline.** `/train/run/new` is a server page. It's only available offline if it was
   visited earlier, and only at that exact address (`?date=` included).

## P4-06a · the form, edit and delete through the outbox

### The local copy (`lib/offline/local-run.ts`, db version 4)

D89 asks for "the local copy of … recent runs". A new Dexie table `runs`, keyed by run ID, holds each run written on
this device until the server has answered it:

- `{ id, input, deleted, writeId }`, where `input` is the payload as sent (in the user's unit, as typed).
- `saveRunWrite(db, { kind, payload }, now)` writes the copy and the outbox entry in one transaction, as
  `saveWorkoutWrite` does.
- The provider's `clearAnswered` also removes run copies whose write was answered.

In 06a the copy is what the confirmation shows (below). In 06b it also feeds the device page.

### The actions (`lib/offline/run-actions.ts`)

`outboxRunActions(sync, online, now)` returns `{ save, delete }` with the same shape as the server actions, so
`RunForm` and `DeleteRun` keep their props (the pattern of `outboxWorkoutActions`):

- **Saving:** the write is kept on the device, then sent at once.
  - Online, it waits for the server's answer, as `finish` does. If the run was applied, the run's page opens as it
    does today.
  - A refusal is shown with its existing message: `kept_unlinked` says the run was saved but doesn't count for the
    long run.
  - Unanswered (offline), it returns `{ ok: true, synced: false }`.
- **Deleting:** the same, with `run.delete`.
- **Fallback:** where the device's store can't keep the write, that write goes to the server action, as before.
  Nothing regresses (P4-05a's rule).

### The form

- **The ID is made on the device.** A new run's ID comes from `crypto.randomUUID()` when the form mounts, not from
  the server HTML, so a cached page never reuses one (AGENTS §6). The edit page keeps the run's own ID.
- **The future-start check runs on the device first.** It uses the user's time zone, which the page now passes, and
  the domain's `instantAtLocalTime`. That way a typo ("tomorrow") is caught before it's queued, rather than refused
  at sync and kept in `sync_conflicts` (D103). The server still checks it.
- **Linking offline (06a).** When the link question can't be fetched (offline, or the fetch fails), the form stops
  waiting.
  - It says: "You're offline, so this run is saved on its own. Edit it once you're back online to count it for the
    long run."
  - The run is saved with `link: 'none'`. Editing it later online asks the question again (D60's path, unchanged).
  - 06b replaces this with the device's own answer (below).
- **Saved but not synced:** the form is replaced by a short confirmation:
  - "Saved on this device. It will sync when you're back online";
  - the distance, time and pace, computed by the domain (BR-22);
  - a link to Today.
  - The run's own page doesn't exist on the server yet, so the form doesn't navigate to it.
- **Deleting offline:** the dialog closes and the run's page says "Deleted on this device", with a link to Today.

### Mounting

The `SyncProvider` and its indicator are mounted in the three run pages, around their content, not in the `(app)`
layout. That's P4-05b's finding: a provider in the layout made every app page render twice.

### Tests (06a)

- **Unit (fake-indexeddb):**
  - `local-run`: the copy and the outbox entry are written together, and an answer clears the copy;
  - `outboxRunActions`, with an injected clock:
    - online and applied;
    - offline and not synced;
    - `kept_unlinked`;
    - a deletion;
    - the fallback when the store fails.
- **Components (`running.test.tsx`):**
  - a new form makes its own ID;
  - the offline link message;
  - the future-start check on the device, in two time zones;
  - the confirmation;
  - delete offline;
  - axe, FR.
- **E2E (`e2e/running-offline.spec.ts`, mobile and desktop):** open "Log a run" online, go offline, and fill in and
  save 10.84 km in 1:19:30.
  - The confirmation shows 7:20 /km (the D2 reference).
  - Back online, it syncs once: exactly one run on the server with that ID, and the indicator shows "Synced".
  - Then edit the run offline and sync. Still one run, now with the new values.
- `test:db` is unchanged (no schema change), and run anyway.

### Files (06a)

- `lib/offline/db.ts` (v4), `local-run.ts`, `run-actions.ts`, `sync-provider.tsx` (clears run copies).
- `components/running/run-form.tsx`, `delete-run.tsx`, and a new `run-saved.tsx`.
- `app/(app)/train/run/new/page.tsx`, `[runId]/page.tsx` and `[runId]/edit/page.tsx`: the provider, and the time
  zone passed down.
- `server/services/running.ts`: `getRunFormContext` also returns `timeZone` (a read; no new rule).
- `messages/{fr,en}.json`: `Run.offline.*`.

About 350 lines of app code, plus tests.

### Changed in implementation (06a)

- **No run copy in 06a.** The outbox entry already holds the run as sent, and nothing in 06a reads a copy: the
  confirmation is shown from the form's values. So there's no db version 4 here. 06b adds the `runs` table if the
  device page needs it.
- **One write function per kind.** `outboxRunWrite(sync, 'run.upsert' | 'run.delete', fallback)` rather than an
  object of actions, since the form only saves and the dialog only deletes.
- **The future-start check is one domain function**, `isFutureStart`, used by the form on the device and by the
  running service (AGENTS §5.3). It's tested in two zones and across the spring DST change.
- **Notices are shown once.** On the form pages, the confirmation carries a run kept with a change, including one
  that syncs later while it's shown. On the run's own page, the indicator (`RunSync notices`) shows it.
- **A refused save** (e.g. the run was deleted on another device) shows the form's generic error, and the form stays.
  The write is kept in `sync_conflicts` (D103).

## P4-06b · logging a run while already offline

This is what P4-07's exit needs: "in airplane mode, open Today … and log a run".

- **The run kit.** Today, rendered online, stores one small record on the device:
  - the user's units and time zone;
  - for each date of the current week, the D33 prompt the server would give for a new run on that date.
  - It's built by a new `getRunKit` in the running service, with the same `linkOptionFor` and `longRunOf` that
    `getRunLinkOption` uses (AGENTS §5.3). It's stored by `StoreRunKit` next to `StoreStartKits`, and replaced on
    every online render.
- **Linking offline.** The form asks the kit for the date's prompt. A date outside the kit's week falls back to 06a's
  "saved on its own" message. The server checks the link again on sync, and a refusal is answered `kept_unlinked`
  with the notice (D91, D104).
- **The device run page, `/train/run/device`.** It's a static client page, precached by the service worker and a
  public path, as `/train/device` is. It renders no user data on the server.
  - It renders `RunForm` from the kit, through the outbox, and the confirmation after saving.
  - With no kit or no store, it shows "Logging a run offline needs one visit to Today online first", with a link to
    Today.
- **Getting there.** The "Log a run" links (Today, Train, Progress) open the device page when the browser reports
  being offline. Online, they open `/train/run/new` as now.
- **Tests:**
  - `getRunKit` matches `getRunLinkOption` date by date, including a skipped long run (D61) and a blocked move;
  - the device page's states;
  - the links when offline;
  - axe;
  - E2E, mobile and desktop: open Today online, go offline, reload Today from the cache, log a run on the long
    run's day and link it, then go back online. It syncs once and the long run's day is completed.

About 300 lines of app code.

### Changed in implementation (06b)

- **A later day's question is asked as of that day.** Asked now, a day still ahead always answers "not open yet",
  because a run can't be logged before its day. A user who opened Today on Thursday and logged Sunday's run offline
  would then never be offered the link. So `getRunKit` asks today and earlier days now, and a later day at noon on
  that day. The server asks again on sync. The DB test compares each day with `getRunLinkOption` asked the same way.
- **Units are read once.** The run context carries the profile's units, so the kit needs no second profile read.
- **Progress keeps its plain link.** Progress isn't among the pages kept for offline use (D95), so its "Log a run"
  empty-state link stays a server link. Today and Train use `RunEntryLink`, which opens the device page when the
  browser reports being offline.
- **The precache ignores `?date=`**, as it ignores `?session=` for the device workout page.
- **A tap before the cached Today is interactive** follows the plain link, so offline it reaches the offline page.
  The E2E test waits until the page is interactive. A real user sees the offline page with its way back, and taps
  again.
- **E2E helpers.** `workerReady`, `storedCount` and `devicePageReady` move to `e2e/support/offline.ts`, shared by the
  workout and run offline specs.

## Rules

D2, D14, D33, D59, D60, D61, D87, D89, D91, D102, D103, D104, BR-6, BR-20 to BR-23, AGENTS §5.3 (the kit and the
prompt are built by one implementation), §6 (IDs on the device, upserts), and §12 (no personal data in keys or logs).

## Risks

- **A stale kit offers a link the server then refuses**, for example after a workout logged offline blocks a
  move-and-link (BR-9, BR-11). The run is still saved, unlinked, and the user is told (`kept_unlinked`). No run is
  ever lost.
- **The cached Today is from an earlier week.** The kit covers that week only, so a run dated in another week is
  saved unlinked, with the message.
- **Deleted on the device, but a cached record page still shows it.** The deletion syncs. Until then, a reopened
  record page can show the run (a known limitation of 06a). The local copy's `deleted` flag lets 06b hide it from the
  device page.

## Open questions for AL

1. **Two PRs (06a, then 06b)?** Recommended: yes. Together they come to about 650 lines, well over the 400-line
   target. 06a alone already meets the issue's exit ("a run logged offline syncs once"). 06b is what P4-07 needs.
2. **Linking offline:** in 06a a run logged offline is saved on its own, and can be linked later by editing it
   online. In 06b the device answers from the week cached by Today, and the server checks again. Fine?
3. **After an offline save**, a confirmation in place of the form ("Saved on this device", with the pace and a link
   to Today), rather than a device copy of the run's page. Fine?

## Verification

`pnpm lint && pnpm typecheck && pnpm test` (100% coverage), `pnpm test:db`, and `pnpm test:e2e` for the running
specs (mobile and desktop). Commit when green. Push and open the PR only when AL asks.
