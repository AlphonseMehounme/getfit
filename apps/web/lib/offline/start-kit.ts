import {
  compareLocalDates,
  type LocalDate,
  localDateAt,
  type MassUnit,
  type SessionStatus,
} from '@getfit/domain';
import type { WorkoutScreenExercise } from '@/lib/workout/screen-exercise-type';
import type { OfflineDb } from './db';

// P4-05b · D90: what the device needs to start a strength session with no connection. Today, rendered online, keeps one
// kit per strength session that can still be started (this week's, and last week's still inside D14), built by the
// server from the same snapshot a server start makes (`daySnapshot`, BR-25). The start rules run on the device from
// it (`startOffline`, D23); the server checks again on sync (P4-04b).

/** A session this device started offline: its ID, when, and the outbox write that sends it. */
export interface DeviceStart {
  sessionId: string;
  /** ISO time on the device (D102). */
  startedAt: string;
  writeId: string;
}

export interface StartKit {
  programmeDayId: string;
  /** The day it falls on, after a move (BR-3). */
  date: LocalDate;
  /** BR-1 / BR-4: the profile's zone when the kit was made. */
  timeZone: string;
  /** As the server saw it; `canStartSession` treats scheduled and missed alike, so it never goes stale that way. */
  status: SessionStatus;
  /** D32: the open or partial workout for this day, if any. */
  workoutSessionId: string | null;
  title: string;
  loadUnit: MassUnit;
  exercises: WorkoutScreenExercise[];
  deviceStart: DeviceStart | null;
}

/**
 * Replaces the kits with the server's latest. A session this device started offline that the server doesn't know yet
 * keeps its device start, so it's never started twice.
 */
export async function storeStartKits(db: OfflineDb, kits: readonly StartKit[]): Promise<void> {
  await db.transaction('rw', db.startKits, async () => {
    const previous = new Map((await db.startKits.toArray()).map((k) => [k.programmeDayId, k]));
    await db.startKits.clear();
    await db.startKits.bulkPut(
      kits.map((kit) => {
        const deviceStart = previous.get(kit.programmeDayId)?.deviceStart ?? null;
        return kit.workoutSessionId === null && deviceStart ? { ...kit, deviceStart } : kit;
      }),
    );
  });
}

/** The kit for a programme day; none when there is none, or it can't be read. */
export const readStartKit = (db: OfflineDb, programmeDayId: string): Promise<StartKit | null> =>
  db.startKits.get(programmeDayId).then(
    (kit) => kit ?? null,
    () => null,
  );

/**
 * The kit of the session on the device's own date (in the kits' zone, BR-1), when that date is later than `after`: the
 * date of a Today page kept from an earlier day. One strength session per day (BR-11).
 */
export async function kitForLaterDate(
  db: OfflineDb,
  after: LocalDate,
  now: Date,
): Promise<StartKit | null> {
  const kits = await db.startKits.toArray().catch(() => []);
  const zone = kits[0]?.timeZone;
  if (!zone) return null;
  const date = localDateAt(now, zone);
  if (compareLocalDates(date, after) <= 0) return null;
  return kits.find((k) => k.date === date) ?? null;
}

/** The kit of a session this device started offline. */
export const kitForDeviceSession = (db: OfflineDb, sessionId: string): Promise<StartKit | null> =>
  db.startKits.toArray().then(
    (kits) => kits.find((k) => k.deviceStart?.sessionId === sessionId) ?? null,
    () => null,
  );

/** Whether a device start still waits in the outbox; when the store can't say, it counts as waiting. */
export const startStillWaiting = (db: OfflineDb, start: DeviceStart): Promise<boolean> =>
  db.outbox
    .where('id')
    .equals(start.writeId)
    .count()
    .then(
      (waiting) => waiting > 0,
      () => true,
    );
