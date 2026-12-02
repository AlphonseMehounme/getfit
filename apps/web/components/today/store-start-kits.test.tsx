// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deleteOfflineDb, openOfflineDb } from '@/lib/offline/db';
import { DEVICE_USER_KEY } from '@/lib/offline/device-user';
import type { StartKit } from '@/lib/offline/start-kit';
import type { Send } from '@/lib/offline/sync-client';
import { SyncProvider } from '@/lib/offline/sync-provider';
import { warmDevicePage } from '@/lib/offline/warm-device-page';
import { renderWithIntl } from '@/test/render';
import { KIT_DAY, startKit } from '@/test/start-kit';
import { StoreStartKits } from './store-start-kits';

vi.mock('@/lib/offline/warm-device-page', () => ({ warmDevicePage: vi.fn(async () => undefined) }));
const send = vi.fn<Send>(async () => ({ results: [] }));
let user = 0;
const setOnline = (online: boolean) =>
  Object.defineProperty(navigator, 'onLine', { value: online, configurable: true });

afterEach(async () => {
  vi.mocked(warmDevicePage).mockClear();
  localStorage.clear();
  setOnline(true);
  await deleteOfflineDb(`store-${user}`);
});

async function renderKits(kits: StartKit[]) {
  const userId = `store-${++user}`;
  renderWithIntl(
    <SyncProvider userId={userId} send={send}>
      <StoreStartKits kits={kits} />
    </SyncProvider>,
  );
  await waitFor(() => expect(localStorage.getItem(DEVICE_USER_KEY)).toBe(userId));
  return openOfflineDb(userId);
}

describe('StoreStartKits (P4-05b, D90)', () => {
  it('keeps Today’s kits on the device, then readies the device page’s assets', async () => {
    const db = await renderKits([startKit()]);
    await waitFor(() => expect(warmDevicePage).toHaveBeenCalledTimes(1));
    expect((await db.startKits.toArray()).map((k) => k.programmeDayId)).toEqual([KIT_DAY]);
    db.close();
  });

  it('offline, or with nothing to start, fetches nothing; a kit that can’t be stored fails quietly', async () => {
    setOnline(false);
    (await renderKits([startKit()])).close();
    setOnline(true);
    (await renderKits([])).close();
    const db = await renderKits([{} as StartKit]);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(await db.startKits.count()).toBe(0);
    db.close();
    expect(warmDevicePage).toHaveBeenCalledTimes(1);
  });
});
