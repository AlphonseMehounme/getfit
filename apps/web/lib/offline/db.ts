import Dexie, { type EntityTable } from 'dexie';
import type { LocalWorkout } from './local-workout';
import type { WriteKind } from './protocol';
import type { StoredRunKit } from './run-kit';
import type { StartKit } from './start-kit';

// D89: the device's own store (IndexedDB through Dexie), one database per signed-in user, so two people on one device
// never share a queue. Version 2 adds the open workout's local copy (P4-05), version 3 the start kits (P4-05b), version 4 the run kit
// (P4-06b).

/** A write kept on the device until the server has answered it (BR-6). */
export interface OutboxEntry {
  /** The order writes were made in. */
  seq?: number;
  /** The write's own ID, from the device (AGENTS §6). */
  id: string;
  kind: WriteKind;
  payload: unknown;
  /** ISO time the write was made: the latest wins a conflict (D91). */
  clientUpdatedAt: string;
  /** Failed sends so far; at 3 the indicator says "Not synced" (D89). */
  attempts: number;
}

export class OfflineDb extends Dexie {
  outbox!: EntityTable<OutboxEntry, 'seq'>;
  workouts!: EntityTable<LocalWorkout, 'sessionId'>;
  startKits!: EntityTable<StartKit, 'programmeDayId'>;
  runKit!: EntityTable<StoredRunKit, 'key'>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({ outbox: '++seq, id, attempts' });
    this.version(2).stores({ outbox: '++seq, id, attempts', workouts: 'sessionId' });
    this.version(3).stores({
      outbox: '++seq, id, attempts',
      workouts: 'sessionId',
      startKits: 'programmeDayId',
    });
    this.version(4).stores({
      outbox: '++seq, id, attempts',
      workouts: 'sessionId',
      startKits: 'programmeDayId',
      runKit: 'key',
    });
  }
}

export const offlineDbName = (userId: string) => `getfit-${userId}`;

export function openOfflineDb(userId: string): OfflineDb {
  return new OfflineDb(offlineDbName(userId));
}

/** Removes the user's store from this device (sign-out, once nothing is waiting to be sent). */
export async function deleteOfflineDb(userId: string): Promise<void> {
  await Dexie.delete(offlineDbName(userId));
}
