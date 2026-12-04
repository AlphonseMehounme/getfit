// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteOfflineDb, type OfflineDb, openOfflineDb } from './db';
import { enqueue, outboxStatus } from './outbox';
import type { SyncRequest } from './protocol';
import { reportAlert } from '@/lib/observability/alerts';
import { createSyncClient, type Send, SYNC_INTERVAL_MS } from './sync-client';

vi.mock('@/lib/observability/alerts', () => ({ reportAlert: vi.fn() }));

const NOW = new Date('2026-11-23T07:00:00Z');
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
let store: OfflineDb;
let user = 0;

/** A fake /api/sync that applies each write once, by its ID, like the real upserts (AGENTS §6). */
function fakeServer() {
  const applied = new Map<string, unknown>();
  const requests: SyncRequest[] = [];
  const send = vi.fn<Send>(async (request) => {
    requests.push(request);
    return {
      results: request.writes.map((w) => {
        const status = applied.has(w.id) ? 'duplicate' : 'applied';
        applied.set(w.id, w.payload);
        return { id: w.id, status };
      }),
    };
  });
  return { applied, requests, send };
}

const add = async (...ns: number[]) => {
  for (const n of ns) await enqueue(store, { id: id(n), kind: 'set.upsert', payload: { n } }, NOW);
};

beforeEach(() => {
  store = openOfflineDb(`sync-${++user}`);
});
afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  store.close();
  await deleteOfflineDb(`sync-${user}`);
});

describe('the sync client (D89, PRD §12)', () => {
  it('sends in order, in batches of 50, then reports synced', async () => {
    const server = fakeServer();
    const onStatus = vi.fn();
    await add(...Array.from({ length: 120 }, (_, i) => i));
    await createSyncClient({ db: store, send: server.send, onStatus }).flush();
    expect(server.requests.map((r) => r.writes.length)).toEqual([50, 50, 20]);
    expect(server.requests.flatMap((r) => r.writes.map((w) => w.id))).toEqual(
      Array.from({ length: 120 }, (_, i) => id(i)),
    );
    expect(onStatus).toHaveBeenLastCalledWith('synced');
  });

  it('passes every answer on once its writes have left the outbox', async () => {
    const server = fakeServer();
    await add(1, 2);
    const seen: number[] = [];
    const onSettled = vi.fn(async () => {
      seen.push(await store.outbox.count());
    });
    await createSyncClient({ db: store, send: server.send, onSettled }).flush();
    expect(onSettled).toHaveBeenCalledWith([
      { id: id(1), status: 'applied' },
      { id: id(2), status: 'applied' },
    ]);
    expect(seen).toEqual([0]);
  });

  it('one send at a time: a flush during another joins it', async () => {
    const server = fakeServer();
    await add(1);
    const client = createSyncClient({ db: store, send: server.send });
    await Promise.all([client.flush(), client.flush()]);
    expect(server.send).toHaveBeenCalledTimes(1);
  });

  it('offline: every write is kept and counted; after three, not synced; retry sends them', async () => {
    const onStatus = vi.fn();
    const send = vi.fn<Send>(async () => {
      throw new TypeError('Failed to fetch');
    });
    await add(1, 2);
    const client = createSyncClient({ db: store, send, onStatus });
    await client.flush();
    expect(onStatus).toHaveBeenLastCalledWith('saved');
    await client.flush();
    expect(reportAlert).not.toHaveBeenCalled();
    await client.flush();
    expect(onStatus).toHaveBeenLastCalledWith('failed');
    // D97: each write the device gives up on is reported once, at its third failure, with its kind and ID only.
    expect(vi.mocked(reportAlert).mock.calls).toEqual([
      ['sync_failed', { where: 'device', write_kind: expect.any(String), write_id: id(1) }],
      ['sync_failed', { where: 'device', write_kind: expect.any(String), write_id: id(2) }],
    ]);
    await client.flush();
    expect(reportAlert).toHaveBeenCalledTimes(2);
    const server = fakeServer();
    send.mockImplementation(server.send);
    await client.retry();
    expect(onStatus).toHaveBeenLastCalledWith('synced');
    expect([...server.applied.keys()]).toEqual([id(1), id(2)]);
  });

  it('D89: while the browser is offline, nothing is sent and no attempt is counted (P4-05b)', async () => {
    const onStatus = vi.fn();
    const server = fakeServer();
    await add(1);
    vi.stubGlobal('navigator', { ...navigator, onLine: false });
    const client = createSyncClient({ db: store, send: server.send, onStatus });
    for (let i = 0; i < 4; i++) await client.flush();
    expect(server.send).not.toHaveBeenCalled();
    expect(onStatus).toHaveBeenLastCalledWith('saved');
    expect((await store.outbox.toArray())[0]!.attempts).toBe(0);

    vi.stubGlobal('navigator', { ...navigator, onLine: true });
    await client.flush();
    expect([...server.applied.keys()]).toEqual([id(1)]);
    expect(onStatus).toHaveBeenLastCalledWith('synced');
  });

  it('D89: back online while an offline pass is finishing, the reconnect still sends (P4-05b)', async () => {
    const server = fakeServer();
    await add(1);
    vi.stubGlobal('navigator', { ...navigator, onLine: false });
    const client = createSyncClient({ db: store, send: server.send });
    const offlinePass = client.flush();
    // The reconnect arrives before that pass has finished: it runs once more after it, not only at the next trigger.
    vi.stubGlobal('navigator', { ...navigator, onLine: true });
    const reconnect = client.flush();
    await Promise.all([offlinePass, reconnect]);
    expect([...server.applied.keys()]).toEqual([id(1)]);
    expect(server.send).toHaveBeenCalledTimes(1);
  });

  it('BR-6: a store closed mid-send (the page leaving) never rejects, and the writes stay for the next send', async () => {
    await add(1);
    const server = fakeServer();
    const client = createSyncClient({ db: store, send: server.send });
    store.close();
    await expect(client.flush()).resolves.toBeUndefined();
    expect(server.send).not.toHaveBeenCalled();
    await store.open();
    expect(await store.outbox.count()).toBe(1);
  });

  it('an answer that does not parse is never taken as sent', async () => {
    const send = vi.fn<Send>(async () => ({ ok: true }));
    await add(1);
    await createSyncClient({ db: store, send }).flush();
    expect(await outboxStatus(store)).toBe('saved');
  });

  it('a partial answer leaves the rest for the next send, and conflicts and refusals are passed on', async () => {
    const onNotice = vi.fn();
    const send = vi.fn<Send>(async ({ writes }) => ({
      results: [
        { id: writes[0]!.id, status: 'conflict' },
        { id: writes[1]!.id, status: 'refused', reason: 'day_completed' },
      ],
    }));
    await add(1, 2, 3);
    await createSyncClient({ db: store, send, onNotice }).flush();
    expect(send).toHaveBeenCalledTimes(1);
    expect(onNotice).toHaveBeenCalledWith([
      { id: id(1), status: 'conflict' },
      { id: id(2), status: 'refused', reason: 'day_completed' },
    ]);
    expect(await outboxStatus(store)).toBe('saved');
  });

  it('AGENTS §6: a lost answer and a resend apply the write once', async () => {
    const server = fakeServer();
    let lose = true;
    const send = vi.fn<Send>(async (request) => {
      const answer = await server.send(request);
      if (lose) {
        lose = false;
        throw new TypeError('connection reset');
      }
      return answer;
    });
    await add(1);
    const client = createSyncClient({ db: store, send });
    await client.flush();
    await client.flush();
    expect(server.applied.size).toBe(1);
    expect(await outboxStatus(store)).toBe('synced');
  });

  it('sends on reconnect, when the app is back in view, and every 60 s while online; stop removes them', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const server = fakeServer();
    const client = createSyncClient({ db: store, send: server.send });
    client.start();
    await vi.waitFor(() => expect(server.send).toHaveBeenCalledTimes(0));
    const sends = () => server.send.mock.calls.length;

    await add(1);
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => expect(sends()).toBe(1));

    await add(2);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => expect(sends()).toBe(2));

    await add(3);
    vi.stubGlobal('navigator', { onLine: false });
    vi.advanceTimersByTime(SYNC_INTERVAL_MS);
    expect(sends()).toBe(2);
    vi.stubGlobal('navigator', { onLine: true });
    vi.advanceTimersByTime(SYNC_INTERVAL_MS);
    await vi.waitFor(() => expect(sends()).toBe(3));

    client.stop();
    await add(4);
    window.dispatchEvent(new Event('online'));
    vi.advanceTimersByTime(SYNC_INTERVAL_MS * 2);
    expect(sends()).toBe(3);
    client.stop();
  });
});
