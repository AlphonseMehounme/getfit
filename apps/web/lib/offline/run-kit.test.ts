// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { runKit } from '@/test/run-kit';
import { deleteOfflineDb, openOfflineDb } from './db';
import { kitPrompt, readRunKit, storeRunKit } from './run-kit';

let user = 0;
afterEach(async () => {
  await deleteOfflineDb(`run-kit-${user}`);
});

describe('the run kit on the device (P4-06b, D33)', () => {
  it('is stored, replaced by the latest, and read back without its key', async () => {
    const db = openOfflineDb(`run-kit-${++user}`);
    expect(await readRunKit(db)).toBeNull();
    await storeRunKit(db, runKit());
    await storeRunKit(db, runKit({ units: 'imperial' }));
    expect(await db.runKit.count()).toBe(1);
    expect(await readRunKit(db)).toEqual(runKit({ units: 'imperial' }));
    db.close();
  });

  it('reads nothing when the store can’t be read', async () => {
    const db = openOfflineDb(`run-kit-${++user}`);
    db.close();
    expect(await readRunKit(db)).toBeNull();
  });

  it('D33: gives the question for a run’s day, and none outside the kit', () => {
    const kit = runKit();
    expect(kitPrompt(kit, '2026-11-29T09:30')).toMatchObject({ kind: 'link' });
    expect(kitPrompt(kit, '2026-11-28T18:00')).toMatchObject({ kind: 'move_and_link' });
    expect(kitPrompt(kit, '2026-12-06T09:30')).toBeNull();
  });
});
