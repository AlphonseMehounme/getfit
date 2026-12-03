'use client';

import { useEffect } from 'react';
import { DEVICE_RUN_PATH } from '@/lib/offline/device-user';
import { type RunKit, storeRunKit } from '@/lib/offline/run-kit';
import { useOfflineSync } from '@/lib/offline/sync-provider';
import { warmDevicePage } from '@/lib/offline/warm-device-page';

// P4-06b · D33 / D87: keeps Today's run kit on this device, so a run can be logged later with no connection, from the
// device run page. Renders nothing. Online, it also fetches that page's assets once, so it works offline even if it
// was never opened. Where there is no device store, there is nothing to keep, and logging a run stays online only.
export function StoreRunKit({ kit }: { kit: RunKit }) {
  const db = useOfflineSync()?.db;
  useEffect(() => {
    if (!db) return;
    void storeRunKit(db, kit)
      .catch(() => undefined)
      .then(() => (navigator.onLine ? warmDevicePage(fetch, DEVICE_RUN_PATH) : undefined));
  }, [db, kit]);
  return null;
}
