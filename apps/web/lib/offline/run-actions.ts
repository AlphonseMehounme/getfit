import { enqueue } from './outbox';
import type { SyncResult, WriteKind } from './protocol';
import type { OfflineSync } from './sync-provider';

// P4-06a · D87 / D89 / BR-6: the run form's writes, kept in the outbox first and then sent. They have the shape of the
// server actions, so the form and the delete dialog keep their props. Online, a save waits for the server's answer, so
// the run's page shows it; offline, it is saved once it is on the device (`synced: false`). Where the device can't keep
// a write (its store failed), that one write goes to the server action instead, as before P4-06.

export type RunWriteResult =
  | {
      ok: true;
      /** False while the run waits on this device; absent from the server actions, which are synced. */
      synced?: boolean;
      /** The server kept the run with a change: unlinked (D91, D104), or a later version won (D91). */
      notice?: SyncResult;
    }
  | { ok: false; error: string };

/** A run write as the server actions take it: the run's ID, and for a save its fields. */
export type RunWrite = (input: { id: string }) => Promise<RunWriteResult>;

/** The answers that leave the run saved, with something to say (the write itself was not applied as sent). */
const SAVED_WITH_NOTICE = new Set(['kept_unlinked', 'newer_on_server']);

/** A run save (`run.upsert`) or deletion (`run.delete`) through the outbox, with `fallback` as the online path. */
export function outboxRunWrite(
  sync: Pick<OfflineSync, 'db' | 'saving' | 'push' | 'answer'>,
  kind: Extract<WriteKind, 'run.upsert' | 'run.delete'>,
  fallback: RunWrite,
  now: () => Date = () => new Date(),
): RunWrite {
  return async (input) => {
    const writeId = crypto.randomUUID();
    try {
      sync.saving();
      await enqueue(sync.db, { id: writeId, kind, payload: input }, now());
    } catch {
      // Not kept: the write goes to the server action instead, and the indicator shows the outbox as it is.
      void sync.push();
      return fallback(input);
    }
    await sync.push();
    // A send already ending when this write was kept doesn't take it: online, one more send does.
    if (!sync.answer(writeId) && navigator.onLine) await sync.push();
    const answer = sync.answer(writeId);
    if (!answer) return { ok: true, synced: false };
    if (answer.status === 'applied' || answer.status === 'duplicate')
      return { ok: true, synced: true };
    if (kind === 'run.upsert' && SAVED_WITH_NOTICE.has(answer.reason ?? ''))
      return { ok: true, synced: true, notice: answer };
    // D103: refused (e.g. a start in the future, a run deleted elsewhere); the server kept the write apart.
    return { ok: false, error: answer.reason ?? 'refused' };
  };
}
