// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deleteOfflineDb, openOfflineDb } from '@/lib/offline/db';
import { DEVICE_USER_KEY } from '@/lib/offline/device-user';
import { type RunKit, readRunKit } from '@/lib/offline/run-kit';
import type { Send } from '@/lib/offline/sync-client';
import { SyncProvider } from '@/lib/offline/sync-provider';
import { warmDevicePage } from '@/lib/offline/warm-device-page';
import { renderWithIntl } from '@/test/render';
import { runKit } from '@/test/run-kit';
import { StoreRunKit } from './store-run-kit';

vi.mock('@/lib/offline/warm-device-page', () => ({ warmDevicePage: vi.fn(async () => undefined) }));
const send = vi.fn<Send>(async () => ({ results: [] }));
let user = 0;
const setOnline = (online: boolean) =>
  Object.defineProperty(navigator, 'onLine', { value: online, configurable: true });

afterEach(async () => {
  vi.mocked(warmDevicePage).mockClear();
  localStorage.clear();
  setOnline(true);
  await deleteOfflineDb(`store-run-${user}`);
});

async function renderKit(kit: RunKit) {
  const userId = `store-run-${++user}`;
  renderWithIntl(
    <SyncProvider userId={userId} send={send}>
      <StoreRunKit kit={kit} />
    </SyncProvider>,
  );
  await waitFor(() => expect(localStorage.getItem(DEVICE_USER_KEY)).toBe(userId));
  return openOfflineDb(userId);
}

describe('StoreRunKit (P4-06b, D33)', () => {
  it('keeps Today’s run kit on the device, then readies the device run page’s assets', async () => {
    const db = await renderKit(runKit());
    await waitFor(() => expect(warmDevicePage).toHaveBeenCalledWith(fetch, '/train/run/device'));
    expect(await readRunKit(db)).toEqual(runKit());
    db.close();
  });

  it('offline, fetches nothing; a kit that can’t be stored fails quietly', async () => {
    setOnline(false);
    const offline = await renderKit(runKit());
    await waitFor(async () => expect(await readRunKit(offline)).not.toBeNull());
    offline.close();
    expect(warmDevicePage).not.toHaveBeenCalled();
    setOnline(true);
    const db = await renderKit({ prompts: () => undefined } as unknown as RunKit);
    await waitFor(() => expect(warmDevicePage).toHaveBeenCalledTimes(1));
    expect(await db.runKit.count()).toBe(0);
    db.close();
  });
});
