import { reportAlert } from '@/lib/observability/alerts';
import type { OfflineDb } from './db';
import {
  type OutboxStatus,
  outboxStatus,
  pendingWrites,
  recordFailure,
  resetAttempts,
  settle,
  toSyncWrite,
} from './outbox';
import { SYNC_BATCH, type SyncRequest, type SyncResult, syncResponseSchema } from './protocol';

// D89 / PRD §12: sends the outbox in order, in batches, on reconnect, when the app comes back into view and every
// 60 s while online; nothing is sent while the browser reports being offline. One send runs at a time. A failure (offline, a server error, an answer that doesn't parse) keeps
// every write and counts an attempt; nothing is ever treated as sent unless the server says so.

/** The real one posts to /api/sync (P4-04); it throws on a network error or a non-2xx answer. */
export type Send = (request: SyncRequest) => Promise<unknown>;

/** D89: "every 60 s while online". */
export const SYNC_INTERVAL_MS = 60_000;

export interface SyncClientOptions {
  db: OfflineDb;
  send: Send;
  /** After each send: what the indicator shows. */
  onStatus?: (status: OutboxStatus) => void;
  /** The server's answers that need the user's attention: conflicts and refusals (D90, D91). */
  onNotice?: (results: SyncResult[]) => void;
  /** Every answer, once its writes have left the outbox (e.g. to clear the workout's local copy). */
  onSettled?: (results: SyncResult[]) => Promise<void>;
}

export function createSyncClient({ db, send, onStatus, onNotice, onSettled }: SyncClientOptions) {
  let running: Promise<void> | null = null;
  let again = false;

  async function run() {
    for (;;) {
      // D89: sent while online. A browser that knows it's offline isn't asked: nothing is sent, so no attempt is
      // counted, and the indicator stays at "Saved on this device" until a send really fails.
      if (navigator.onLine === false) break;
      const batch = await pendingWrites(db, SYNC_BATCH);
      if (batch.length === 0) break;
      let results: SyncResult[];
      try {
        results = syncResponseSchema.parse(await send({ writes: batch.map(toSyncWrite) })).results;
      } catch {
        const reached = await recordFailure(
          db,
          batch.map((entry) => entry.seq!),
        );
        // D97: a write the device gives up on ("Not synced") is reported once, with its kind and ID only.
        for (const write of reached) {
          reportAlert('sync_failed', {
            where: 'device',
            write_kind: write.kind,
            write_id: write.id,
          });
        }
        break;
      }
      const answered = await settle(db, results);
      await onSettled?.(results);
      const notices = results.filter((r) => r.status === 'conflict' || r.status === 'refused');
      if (notices.length > 0) onNotice?.(notices);
      // An answer that leaves writes of this batch unanswered: they wait for the next trigger, never a busy loop.
      if (answered < batch.length) break;
    }
    onStatus?.(await outboxStatus(db));
  }

  /**
   * Sends what's waiting; a call while a send runs joins it. It never rejects: if the device's store fails or is closed
   * mid-send (the page is leaving), the writes stay in the outbox for the next send (BR-6).
   */
  function flush(): Promise<void> {
    if (running) {
      // A trigger during a pass that may already have stopped (offline, a failure) runs one more pass after it, so a
      // reconnect or a new write never waits for the next 60 s tick.
      again = true;
      return running;
    }
    running = (async () => {
      do {
        again = false;
        await run().catch(() => undefined);
      } while (again);
    })().finally(() => {
      running = null;
    });
    return running;
  }

  /** "Retry" in the indicator: the attempts start again. */
  async function retry(): Promise<void> {
    await resetAttempts(db);
    await flush();
  }

  const onVisible = () => {
    if (document.visibilityState === 'visible') void flush();
  };
  const onOnline = () => void flush();
  let timer: ReturnType<typeof setInterval> | null = null;

  /** Starts the triggers, and sends at once. */
  function start(): void {
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    timer = setInterval(() => {
      if (navigator.onLine) void flush();
    }, SYNC_INTERVAL_MS);
    void flush();
  }

  function stop(): void {
    window.removeEventListener('online', onOnline);
    document.removeEventListener('visibilitychange', onVisible);
    if (timer) clearInterval(timer);
    timer = null;
  }

  return { flush, retry, start, stop };
}

export type SyncClient = ReturnType<typeof createSyncClient>;
