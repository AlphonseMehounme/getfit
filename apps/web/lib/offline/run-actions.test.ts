// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteOfflineDb, type OfflineDb, openOfflineDb } from './db';
import type { SyncResult } from './protocol';
import { outboxRunWrite, type RunWrite } from './run-actions';

const NOW = new Date('2026-11-29T10:05:00Z');
const RUN = { id: 'a0000000-0000-4000-8000-000000000001', distance: 10.84, durationS: 4770 };
let db: OfflineDb;
let user = 0;
let answers: Map<string, SyncResult>;

/** A sync whose send answers every waiting write with `status`, or nothing when offline. */
function fakeSync(status: SyncResult['status'] | null, reason?: string) {
  return {
    db,
    saving: vi.fn(),
    push: vi.fn(async () => {
      if (!status) return;
      for (const entry of await db.outbox.toArray()) {
        answers.set(entry.id, { id: entry.id, status, ...(reason ? { reason } : {}) });
      }
    }),
    answer: (id: string) => answers.get(id),
  };
}

const serverAction = () => vi.fn<RunWrite>(async () => ({ ok: true }));

beforeEach(() => {
  db = openOfflineDb(`run-actions-${++user}`);
  answers = new Map();
});
afterEach(async () => {
  vi.restoreAllMocks();
  db.close();
  await deleteOfflineDb(`run-actions-${user}`);
});

describe('run writes through the outbox (P4-06a, D87, D89, BR-6)', () => {
  it('a save is kept in the outbox first, then sent, with the server action untouched', async () => {
    const fallback = serverAction();
    const sync = fakeSync('applied');
    const save = outboxRunWrite(sync, 'run.upsert', fallback, () => NOW);
    expect(await save(RUN)).toEqual({ ok: true, synced: true });
    expect(fallback).not.toHaveBeenCalled();
    // D89: the indicator leaves "Synced" before the device write.
    expect(sync.saving.mock.invocationCallOrder[0]).toBeLessThan(
      sync.push.mock.invocationCallOrder[0]!,
    );
    const [entry] = await db.outbox.toArray();
    expect(entry).toMatchObject({
      kind: 'run.upsert',
      payload: RUN,
      clientUpdatedAt: NOW.toISOString(),
    });
  });

  it('a duplicate of a write already applied counts as synced', async () => {
    const save = outboxRunWrite(fakeSync('duplicate'), 'run.upsert', serverAction(), () => NOW);
    expect(await save(RUN)).toEqual({ ok: true, synced: true });
  });

  it('offline, a save waits on the device and is sent once, not retried at once', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const sync = fakeSync(null);
    const save = outboxRunWrite(sync, 'run.upsert', serverAction(), () => NOW);
    expect(await save(RUN)).toEqual({ ok: true, synced: false });
    expect(sync.push).toHaveBeenCalledTimes(1);
    expect(await db.outbox.count()).toBe(1);
  });

  it('online, a save missed by a send already ending is sent again', async () => {
    const sync = fakeSync('applied');
    const answerLater = sync.push.getMockImplementation()!;
    sync.push.mockImplementationOnce(async () => undefined).mockImplementation(answerLater);
    const save = outboxRunWrite(sync, 'run.upsert', serverAction(), () => NOW);
    expect(await save(RUN)).toEqual({ ok: true, synced: true });
    expect(sync.push).toHaveBeenCalledTimes(2);
  });

  it.each(['kept_unlinked', 'newer_on_server'])(
    'D91 / D104: a run the server kept with a change (%s) is saved, with the notice',
    async (reason) => {
      const status = reason === 'kept_unlinked' ? 'refused' : 'conflict';
      const save = outboxRunWrite(
        fakeSync(status, reason),
        'run.upsert',
        serverAction(),
        () => NOW,
      );
      expect(await save(RUN)).toEqual({
        ok: true,
        synced: true,
        notice: expect.objectContaining({ reason }),
      });
    },
  );

  it('D103: a refused save is not saved, and passes its reason on', async () => {
    const save = outboxRunWrite(
      fakeSync('refused', 'future_start'),
      'run.upsert',
      serverAction(),
      () => NOW,
    );
    expect(await save(RUN)).toEqual({ ok: false, error: 'future_start' });
  });

  it('a refusal with no reason still says it was refused', async () => {
    const save = outboxRunWrite(fakeSync('refused'), 'run.upsert', serverAction(), () => NOW);
    expect(await save(RUN)).toEqual({ ok: false, error: 'refused' });
  });

  it('D91: a deletion older than the run’s last edit loses, and says so', async () => {
    const remove = outboxRunWrite(
      fakeSync('conflict', 'newer_on_server'),
      'run.delete',
      serverAction(),
      () => NOW,
    );
    expect(await remove({ id: RUN.id })).toEqual({ ok: false, error: 'newer_on_server' });
    expect((await db.outbox.toArray())[0]).toMatchObject({
      kind: 'run.delete',
      payload: { id: RUN.id },
    });
  });

  it('when the device can’t keep a write, it goes to the server action (as before P4-06)', async () => {
    const fallback = serverAction();
    const sync = fakeSync('applied');
    db.close();
    const save = outboxRunWrite(sync, 'run.upsert', fallback, () => NOW);
    expect(await save(RUN)).toEqual({ ok: true });
    expect(fallback).toHaveBeenCalledWith(RUN);
    expect(sync.push).toHaveBeenCalledTimes(1);
  });

  it('uses the device clock by default', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await outboxRunWrite(fakeSync(null), 'run.delete', serverAction())({ id: RUN.id });
    expect(Date.parse((await db.outbox.toArray())[0]!.clientUpdatedAt)).not.toBeNaN();
  });
});
