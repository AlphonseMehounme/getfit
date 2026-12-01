import { canStartSession, type StartCheck } from '@getfit/domain';
import type { OfflineDb } from './db';
import type { StartKit } from './start-kit';

// P4-05b · D90: starting a strength session from its start kit, with no connection. The domain's start rules run on the
// device's clock (D23, D14, D32); the server checks them again on sync, as of the device's time (D102), and keeps a
// refused start unlinked (P4-04b). The start goes in the outbox with an ID made here, so a retry never duplicates.

type StartRefusal = Extract<StartCheck, { allowed: false }>['reason'];

export type OfflineStart =
  /** Started (or already started) on this device: the device workout page shows it. */
  | { kind: 'device'; sessionId: string }
  /** D32: an open workout the server already has: its own page, kept for offline use once visited. */
  | { kind: 'resume'; sessionId: string }
  /**
   * The start rules refuse it, or it can't be done here: reopening a partial workout needs its sets, which are on the
   * server (`needs_connection`).
   */
  | { kind: 'refused'; reason: StartRefusal | 'needs_connection' };

export async function startOffline(
  db: OfflineDb,
  kit: StartKit,
  now: Date,
  newId: () => string = () => crypto.randomUUID(),
): Promise<OfflineStart> {
  if (kit.deviceStart) return { kind: 'device', sessionId: kit.deviceStart.sessionId };

  const check = canStartSession(kit.status, kit.date, now, kit.timeZone);
  if (!check.allowed) return { kind: 'refused', reason: check.reason };
  if (check.mode === 'resume') {
    return kit.status === 'in_progress' && kit.workoutSessionId
      ? { kind: 'resume', sessionId: kit.workoutSessionId }
      : { kind: 'refused', reason: 'needs_connection' };
  }

  const sessionId = newId();
  const writeId = newId();
  // The kit and the outbox entry are written together: a start is never queued without the kit knowing it (BR-6).
  await db.transaction('rw', db.startKits, db.outbox, async () => {
    await db.startKits.put({
      ...kit,
      deviceStart: { sessionId, startedAt: now.toISOString(), writeId },
    });
    await db.outbox.add({
      id: writeId,
      kind: 'workout.start',
      payload: { sessionId, programmeDayId: kit.programmeDayId },
      clientUpdatedAt: now.toISOString(),
      attempts: 0,
    });
  });
  return { kind: 'device', sessionId };
}
