'use client';

import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';
import { type OfflineDb, openOfflineDb } from './db';
import { rememberDeviceUser } from './device-user';
import { clearAnswered, type LocalWorkout, readLocalWorkouts } from './local-workout';
import type { OutboxStatus } from './outbox';
import type { SyncResult } from './protocol';
import { sendToServer } from './send';
import { createSyncClient, type Send } from './sync-client';

// D89 / PRD §12: the signed-in user's outbox for the screens that write offline (D87). It opens the user's device
// store, sends what waits on reconnect, on focus and every 60 s, and keeps what the indicator and the notices show.
// Nothing here exists on the server render: it starts in the browser.

export interface OfflineSync {
  db: OfflineDb;
  status: OutboxStatus;
  /** The latest write the server didn't apply (refused, or lost to a later version, D90, D91). */
  notice: SyncResult | null;
  /**
   * A write is being kept on the device: the indicator says so at once, so it never shows "Synced" while a write is
   * on its way to the outbox (D89).
   */
  saving: () => void;
  /** A write was just kept on the device: says so, and sends it. */
  push: () => Promise<void>;
  /** The server's answer to a write sent from this page, once it has one. */
  answer: (writeId: string) => SyncResult | undefined;
  retry: () => void;
  /**
   * BR-6: the device's copy of a workout as it was when the store opened, read before the first send. A send answered
   * clears the copy (`clearAnswered`); a screen rendered from the server before that send still needs it on top.
   */
  copyAtOpen: (sessionId: string) => LocalWorkout | null;
}

const SyncContext = createContext<OfflineSync | null>(null);
const UnavailableContext = createContext(false);

/** Null on the server render, before the store is open, and outside the provider. */
export const useOfflineSync = () => useContext(SyncContext);

/** True once the device's store failed to open (e.g. some private modes): there will be no outbox. */
export const useOfflineSyncUnavailable = () => useContext(UnavailableContext);

export function SyncProvider({
  userId,
  send = sendToServer,
  children,
}: {
  userId: string;
  send?: Send;
  children: ReactNode;
}) {
  const [status, setStatus] = useState<OutboxStatus>('synced');
  const [notice, setNotice] = useState<SyncResult | null>(null);
  const [sync, setSync] = useState<Omit<OfflineSync, 'status' | 'notice'> | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const db = openOfflineDb(userId);
    const answers = new Map<string, SyncResult>();
    const client = createSyncClient({
      db,
      send,
      onStatus: setStatus,
      onNotice: (results) => setNotice(results.at(-1)!),
      onSettled: async (results) => {
        for (const result of results) answers.set(result.id, result);
        await clearAnswered(
          db,
          results.map((r) => r.id),
        );
      },
    });
    let open = true;
    // Where IndexedDB can't open (e.g. some private modes), there is no outbox: the screens keep the online path.
    db.open()
      .then(() => readLocalWorkouts(db))
      .then(
        (copies) => {
          if (!open) return;
          rememberDeviceUser(userId);
          client.start();
          setSync({
            db,
            saving: () => setStatus('saved'),
            push: () => {
              setStatus('saved');
              return client.flush();
            },
            answer: (writeId) => answers.get(writeId),
            retry: () => void client.retry(),
            copyAtOpen: (sessionId) => copies.get(sessionId) ?? null,
          });
        },
        () => open && setUnavailable(true),
      );
    return () => {
      open = false;
      client.stop();
      db.close();
    };
  }, [userId, send]);

  return (
    <UnavailableContext.Provider value={unavailable}>
      <SyncContext.Provider value={sync && { ...sync, status, notice }}>
        {children}
      </SyncContext.Provider>
    </UnavailableContext.Provider>
  );
}
