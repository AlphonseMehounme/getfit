import 'fake-indexeddb/auto';
import type { LocalDate } from '@getfit/domain';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { KIT_DAY, startKit } from '@/test/start-kit';
import { deleteOfflineDb, type OfflineDb, openOfflineDb } from './db';
import { readStartKit, storeStartKits } from './start-kit';
import { startOffline } from './start-offline';

const OPEN = '3f1d2c3e-0000-4000-8000-000000000009';
let db: OfflineDb;
let user = 0;
let ids = 0;
const newId = () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`;

beforeEach(() => {
  db = openOfflineDb(`start-${++user}`);
});
afterEach(async () => {
  db.close();
  await deleteOfflineDb(`start-${user}`);
});

const start = async (kit = startKit(), now: string) => {
  await storeStartKits(db, [kit]);
  return startOffline(db, (await readStartKit(db, kit.programmeDayId))!, new Date(now), newId);
};

describe('starting on the device (P4-05b, D90, D23)', () => {
  it('D23: starts on its day, with the start and the kit written together', async () => {
    const result = await start(startKit(), '2026-11-23T07:00:00Z');
    expect(result).toEqual({ kind: 'device', sessionId: expect.any(String) });
    const sessionId = (result as { sessionId: string }).sessionId;
    const [entry] = await db.outbox.toArray();
    expect(entry).toMatchObject({
      kind: 'workout.start',
      payload: { sessionId, programmeDayId: KIT_DAY },
      clientUpdatedAt: '2026-11-23T07:00:00.000Z',
      attempts: 0,
    });
    expect((await readStartKit(db, KIT_DAY))?.deviceStart).toEqual({
      sessionId,
      startedAt: '2026-11-23T07:00:00.000Z',
      writeId: entry!.id,
    });
  });

  it('a second tap opens the same session, and queues nothing more', async () => {
    const first = await start(startKit(), '2026-11-23T07:00:00Z');
    const again = await startOffline(
      db,
      (await readStartKit(db, KIT_DAY))!,
      new Date('2026-11-23T09:00:00Z'),
      newId,
    );
    expect(again).toEqual(first);
    expect(await db.outbox.count()).toBe(1);
  });

  it('D23: refuses a day not yet come, in the kit’s zone (Monday in Paris is still Sunday in New York)', async () => {
    // 23:30 UTC on Sunday is 00:30 on Monday in Paris: allowed there.
    expect((await start(startKit(), '2026-11-22T23:30:00Z')).kind).toBe('device');
    const newYork = startKit({ programmeDayId: 'ny', timeZone: 'America/New_York' });
    expect(await start(newYork, '2026-11-23T04:30:00Z')).toEqual({
      kind: 'refused',
      reason: 'too_early',
    });
    expect(await db.outbox.count()).toBe(1);
  });

  it('D14 / D23: a kit stored as scheduled can still start late, the next day, as missed', async () => {
    expect((await start(startKit(), '2026-11-24T08:00:00Z')).kind).toBe('device');
  });

  it('D14: refuses after the late-logging window, across the DST change (29 Mar 2026 in Paris)', async () => {
    const kit = startKit({ date: '2026-03-23' as LocalDate });
    // The window closes at 23:59:59 local, 7 days after: 30 Mar 2026, now on summer time (UTC+2).
    expect((await start(kit, '2026-03-30T21:59:00Z')).kind).toBe('device');
    await db.startKits.clear();
    await db.outbox.clear();
    expect(await start(kit, '2026-03-30T22:00:00Z')).toEqual({
      kind: 'refused',
      reason: 'window_closed',
    });
    expect(await db.outbox.count()).toBe(0);
  });

  it('D32: resumes an open workout the server has; a partial one needs a connection', async () => {
    expect(
      await start(
        startKit({ status: 'in_progress', workoutSessionId: OPEN }),
        '2026-11-23T09:00:00Z',
      ),
    ).toEqual({ kind: 'resume', sessionId: OPEN });
    expect(
      await start(startKit({ status: 'partial', workoutSessionId: OPEN }), '2026-11-23T09:00:00Z'),
    ).toEqual({ kind: 'refused', reason: 'needs_connection' });
    expect(await db.outbox.count()).toBe(0);
  });

  it('refuses a day already logged or skipped', async () => {
    for (const status of ['completed', 'skipped'] as const) {
      expect((await start(startKit({ status }), '2026-11-23T09:00:00Z')).kind).toBe('refused');
    }
  });
});
