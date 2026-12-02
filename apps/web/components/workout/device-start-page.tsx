'use client';

import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { z } from 'zod';
import { buttonVariants } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { HOME_PATH, TRAIN_PATH } from '@/lib/auth/paths';
import { readDeviceUser } from '@/lib/offline/device-user';
import { replacePage } from '@/lib/offline/navigate';
import { kitForDeviceSession, type StartKit, startStillWaiting } from '@/lib/offline/start-kit';
import {
  SyncProvider,
  useOfflineSync,
  useOfflineSyncUnavailable,
} from '@/lib/offline/sync-provider';
import type { WorkoutActions } from '@/lib/offline/workout-actions';
import { DeviceWorkoutScreen } from './device-workout-screen';

// P4-05b · D90: the workout screen for a session started on this device, with no server. The page is a precached shell
// (`/train/device?session=<id>`): the workout comes from its start kit and the device's copy, and its writes go through
// the outbox as on `/train/<id>` (P4-05a). Once the start has reached the server, the server's page takes over. A start
// the server kept apart (D90, D104) stays here, with the notice, so nothing is lost (D103).

const noSubscription = () => () => undefined;
const leave = (sessionId: string) => replacePage(`${TRAIN_PATH}/${sessionId}`);

function Loading() {
  const t = useTranslations('Workout.device');
  return (
    <p role="status" className="text-muted">
      {t('loading')}
    </p>
  );
}

function NotOnDevice() {
  const t = useTranslations('Workout.device');
  return (
    <section className="flex flex-col gap-6">
      <Notice tone="info" title={t('notOnDeviceTitle')}>
        {t('notOnDeviceBody')}
      </Notice>
      {/* A full page load: offline, Today comes from the service worker's copy. */}
      <a href={HOME_PATH} className={buttonVariants({ width: 'full' })}>
        {t('toToday')}
      </a>
    </section>
  );
}

function DeviceStartedWorkout({
  sessionId,
  actions,
}: {
  sessionId: string;
  actions: WorkoutActions;
}) {
  const sync = useOfflineSync();
  const unavailable = useOfflineSyncUnavailable();
  const [found, setFound] = useState<{ kit: StartKit; activeS: number } | 'none' | 'loading'>(
    'loading',
  );
  const db = sync?.db;
  const status = sync?.status;
  const answer = sync?.answer;

  // The session ID is fixed for the page's life, so a late answer never belongs to another session.
  useEffect(() => {
    if (!db) return;
    void kitForDeviceSession(db, sessionId).then((kit) => {
      if (!kit) {
        // Not started here, or the server already has it (Today's latest kits say so): online, its own page shows it.
        if (navigator.onLine) leave(sessionId);
        else setFound('none');
        return;
      }
      const activeMs = Date.now() - Date.parse(kit.deviceStart!.startedAt);
      setFound({ kit, activeS: Math.max(0, Math.floor(activeMs / 1000)) });
    });
  }, [db, sessionId]);

  // Once the start has left the outbox, the server has it: its page takes over, unless it kept it apart.
  const deviceStart = typeof found === 'object' ? found.kit.deviceStart : null;
  useEffect(() => {
    if (!db || !answer || !deviceStart || !navigator.onLine) return;
    void startStillWaiting(db, deviceStart).then((waiting) => {
      if (waiting) return;
      const result = answer(deviceStart.writeId);
      if (!result || result.status === 'applied' || result.status === 'duplicate') leave(sessionId);
    });
  }, [db, answer, deviceStart, status, sessionId]);

  if (unavailable || found === 'none') return <NotOnDevice />;
  if (found === 'loading') return <Loading />;
  const { kit, activeS } = found;
  return (
    <DeviceWorkoutScreen
      sessionId={sessionId}
      title={kit.title}
      exercises={kit.exercises}
      initialSets={{}}
      initialIndex={0}
      loadUnit={kit.loadUnit}
      activeSecondsAtLoad={activeS}
      exitHref={HOME_PATH}
      {...actions}
    />
  );
}

export function DeviceStartPage(actions: WorkoutActions) {
  const raw = useSearchParams().get('session');
  const sessionId = z.uuid().safeParse(raw).success ? raw : null;
  // Read in the browser only: the server render (and the precached shell) has no user, so it shows the loading line.
  const userId = useSyncExternalStore(noSubscription, readDeviceUser, () => undefined);

  if (userId === undefined) return <Loading />;
  if (!userId || !sessionId) return <NotOnDevice />;
  return (
    <SyncProvider userId={userId}>
      <DeviceStartedWorkout sessionId={sessionId} actions={actions} />
    </SyncProvider>
  );
}
