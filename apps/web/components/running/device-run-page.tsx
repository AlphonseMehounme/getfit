'use client';

import { distanceUnitFor, isLocalDate, localDateAt, localTimeAt } from '@getfit/domain';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { HOME_PATH } from '@/lib/auth/paths';
import { readDeviceUser } from '@/lib/offline/device-user';
import type { RunWrite } from '@/lib/offline/run-actions';
import { kitPrompt, readRunKit, type RunKit } from '@/lib/offline/run-kit';
import {
  SyncProvider,
  useOfflineSync,
  useOfflineSyncUnavailable,
} from '@/lib/offline/sync-provider';
import { runFormDefaults } from '@/lib/running/run-form-values';
import { RunForm, type RunFormActions } from './run-form';
import { RunSync } from './run-sync';

// P4-06b · D87 / D89: the run form with no server. The page is a precached shell (`/train/run/device`, `?date=` as on
// the run form): the user, units, zone and the D33 question come from the run kit Today kept on this device, and the
// run goes through the outbox as on `/train/run/new` (P4-06a). The question is the server's when it can be reached,
// the kit's otherwise; the server checks the link again on sync (D91, D104).

const noSubscription = () => () => undefined;

function Loading() {
  const t = useTranslations('Run.device');
  return (
    <p role="status" className="text-muted">
      {t('loading')}
    </p>
  );
}

function NoKit() {
  const t = useTranslations('Run.device');
  return (
    <section className="flex flex-col gap-6">
      <Notice tone="info" title={t('noKitTitle')}>
        {t('noKitBody')}
      </Notice>
      {/* A full page load: offline, Today comes from the service worker's copy. */}
      <a href={HOME_PATH} className={buttonVariants({ width: 'full' })}>
        {t('toToday')}
      </a>
    </section>
  );
}

function DeviceRunForm({
  date,
  save,
  linkOption: online,
}: {
  date: string | null;
  save: RunWrite;
  linkOption: RunFormActions['linkOption'];
}) {
  const t = useTranslations('Run');
  const db = useOfflineSync()?.db;
  const unavailable = useOfflineSyncUnavailable();
  const [kit, setKit] = useState<RunKit | null | 'loading'>('loading');
  // The device's clock, read once, for the form's default day and time in the kit's zone.
  const [now] = useState(() => new Date());

  useEffect(() => {
    if (db) void readRunKit(db).then(setKit);
  }, [db]);

  const actions = useMemo<RunFormActions | null>(() => {
    if (typeof kit !== 'object' || kit === null) return null;
    return {
      save,
      linkOption: async (input) => {
        if (navigator.onLine) {
          const answer = await online(input).catch(() => undefined);
          if (answer) return answer;
        }
        const prompt = kitPrompt(kit, (input as { startedAt: string }).startedAt);
        // A day outside the kit's weeks: the form says the run is saved on its own (P4-06a).
        if (!prompt) throw new Error('not in the run kit');
        return prompt;
      },
    };
  }, [kit, save, online]);

  if (unavailable || kit === null) return <NoKit />;
  if (kit === 'loading' || !actions) return <Loading />;
  const unit = distanceUnitFor(kit.units);
  const start = {
    date: date ?? localDateAt(now, kit.timeZone),
    time: localTimeAt(now, kit.timeZone),
  };
  return (
    <>
      <RunSync />
      <RunForm
        runId={null}
        initial={runFormDefaults(null, start, unit)}
        unit={unit}
        timeZone={kit.timeZone}
        keepsLink={null}
        submitLabel={t('save')}
        actions={actions}
      />
    </>
  );
}

export function DeviceRunPage({
  save,
  linkOption,
}: {
  save: RunWrite;
  linkOption: RunFormActions['linkOption'];
}) {
  const t = useTranslations('Run');
  const raw = useSearchParams().get('date');
  const date = raw && isLocalDate(raw) ? raw : null;
  // Read in the browser only: the server render (and the precached shell) has no user, so it shows the loading line.
  const userId = useSyncExternalStore(noSubscription, readDeviceUser, () => undefined);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t('newTitle')}</h1>
        <p className="text-muted">{t('intro')}</p>
      </header>
      {userId === undefined ? (
        <Loading />
      ) : userId ? (
        <SyncProvider userId={userId}>
          <DeviceRunForm date={date} save={save} linkOption={linkOption} />
        </SyncProvider>
      ) : (
        <NoKit />
      )}
    </div>
  );
}
