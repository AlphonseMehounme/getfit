'use client';

import { useMemo } from 'react';
import { TRAIN_PATH } from '@/lib/auth/paths';
import { deviceWorkoutHref } from './device-user';
import { openPage } from './navigate';
import type { StartKit } from './start-kit';
import { type OfflineStart, startOffline } from './start-offline';
import { useOfflineSync } from './sync-provider';

// P4-05b · D90: starts a session from its kit on this device and opens it. A full page load, not a client navigation:
// offline, the service worker serves the precached device page (or the workout page already visited), where a client
// navigation would need the server.

type Refusal = Extract<OfflineStart, { kind: 'refused' }>['reason'];

export type RefusalKey = 'tooEarly' | 'windowClosed' | 'needsConnection' | 'refused';

/** The `Today.offlineStart` message for a refusal. */
export function refusalKey(reason: Refusal): RefusalKey {
  switch (reason) {
    case 'too_early':
      return 'tooEarly';
    case 'window_closed':
      return 'windowClosed';
    case 'needs_connection':
      return 'needsConnection';
    default:
      return 'refused';
  }
}

/** Null where there is no outbox (outside the provider, or no IndexedDB). Otherwise, the refusal's message key, if any. */
export function useOfflineStart() {
  const sync = useOfflineSync();
  return useMemo(
    () =>
      sync &&
      (async (kit: StartKit, now = new Date()): Promise<RefusalKey | null> => {
        const result = await startOffline(sync.db, kit, now);
        if (result.kind === 'refused') return refusalKey(result.reason);
        void sync.push();
        openPage(
          result.kind === 'device'
            ? deviceWorkoutHref(result.sessionId)
            : `${TRAIN_PATH}/${result.sessionId}`,
        );
        return null;
      }),
    [sync],
  );
}
