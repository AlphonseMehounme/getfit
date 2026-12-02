'use client';

import { useEffect } from 'react';
import { type StartKit, storeStartKits } from '@/lib/offline/start-kit';
import { useOfflineSync } from '@/lib/offline/sync-provider';
import { warmDevicePage } from '@/lib/offline/warm-device-page';

// P4-05b · D90: keeps Today's start kits on this device, so a session can be started later with no connection. Renders
// nothing. Where there is no device store, there is nothing to keep, and starting stays online only. Online, it also
// fetches the device workout page's assets once, so that page works offline even if it was never opened.
export function StoreStartKits({ kits }: { kits: StartKit[] }) {
  const db = useOfflineSync()?.db;
  useEffect(() => {
    if (!db) return;
    void storeStartKits(db, kits)
      .catch(() => undefined)
      .then(() => (navigator.onLine && kits.length > 0 ? warmDevicePage() : undefined));
  }, [db, kits]);
  return null;
}
