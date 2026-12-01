import 'fake-indexeddb/auto';
import type { LocalDate } from '@getfit/domain';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { KIT_DAY, startKit } from '@/test/start-kit';
import { deleteOfflineDb, type OfflineDb, openOfflineDb } from './db';
import {
  kitForDeviceSession,
  kitForLaterDate,
  readStartKit,
  startStillWaiting,
  storeStartKits,
} from './start-kit';

const OTHER_DAY = '7b1d2c3e-0000-4000-8000-000000000003';
const SESSION = '3f1d2c3e-0000-4000-8000-000000000001';
const deviceStart = { sessionId: SESSION, startedAt: '2026-11-23T07:00:00.000Z', writeId: 'w-1' };
let db: OfflineDb;
let user = 0;

beforeEach(() => {
  db = openOfflineDb(`kits-${++user}`);
});
afterEach(async () => {
  db.close();
  await deleteOfflineDb(`kits-${user}`);
});

describe('start kits on the device (P4-05b, D90)', () => {
  it('replaces the stored kits with the latest from Today', async () => {
    await storeStartKits(db, [startKit(), startKit({ programmeDayId: OTHER_DAY })]);
    await storeStartKits(db, [startKit({ title: 'Strength A, again' })]);
    expect(await db.startKits.count()).toBe(1);
    expect((await readStartKit(db, KIT_DAY))?.title).toBe('Strength A, again');
    expect(await readStartKit(db, OTHER_DAY)).toBeNull();
  });

  it('keeps a device start the server doesn’t know yet, so the session is never started twice', async () => {
    await storeStartKits(db, [startKit({ deviceStart })]);
    await storeStartKits(db, [startKit()]);
    expect((await readStartKit(db, KIT_DAY))?.deviceStart).toEqual(deviceStart);
  });

  it('drops the device start once the server has the workout', async () => {
    await storeStartKits(db, [startKit({ deviceStart })]);
    await storeStartKits(db, [startKit({ status: 'in_progress', workoutSessionId: SESSION })]);
    expect((await readStartKit(db, KIT_DAY))?.deviceStart).toBeNull();
  });

  it('finds the kit of the device’s date when the page is from an earlier day, and the device’s own start', async () => {
    await storeStartKits(db, [
      startKit({ deviceStart }),
      startKit({ programmeDayId: OTHER_DAY, date: '2026-11-25' as LocalDate }),
    ]);
    // Wednesday 25 Nov, 00:30 in Paris (still Tuesday in UTC).
    const wednesday = new Date('2026-11-24T23:30:00Z');
    const monday = '2026-11-23' as LocalDate;
    expect((await kitForLaterDate(db, monday, wednesday))?.programmeDayId).toBe(OTHER_DAY);
    expect(await kitForLaterDate(db, '2026-11-25' as LocalDate, wednesday)).toBeNull();
    expect(await kitForLaterDate(db, monday, new Date('2026-11-24T10:00:00Z'))).toBeNull();
    expect((await kitForDeviceSession(db, SESSION))?.programmeDayId).toBe(KIT_DAY);
    expect(await kitForDeviceSession(db, 'unknown')).toBeNull();
  });

  it('says whether a device start still waits in the outbox', async () => {
    expect(await startStillWaiting(db, deviceStart)).toBe(false);
    await db.outbox.add({
      id: deviceStart.writeId,
      kind: 'workout.start',
      payload: {},
      clientUpdatedAt: deviceStart.startedAt,
      attempts: 0,
    });
    expect(await startStillWaiting(db, deviceStart)).toBe(true);
  });

  it('reads nothing, rather than failing, when the store can’t be read', async () => {
    db.close();
    expect(await readStartKit(db, KIT_DAY)).toBeNull();
    expect(await kitForLaterDate(db, '2026-11-23' as LocalDate, new Date())).toBeNull();
    expect(await kitForDeviceSession(db, SESSION)).toBeNull();
    // Unknown counts as still waiting: the device page stays where it is.
    expect(await startStillWaiting(db, deviceStart)).toBe(true);
  });
});
