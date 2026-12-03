'use client';

import type { DistanceUnit, RunMetrics } from '@getfit/domain';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { buttonVariants } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { HOME_PATH } from '@/lib/auth/paths';
import type { SyncResult } from '@/lib/offline/protocol';
import { useOfflineSync } from '@/lib/offline/sync-provider';
import { PacePreview } from './pace-preview';

// P4-06a · D89: the run is saved, but not (yet) as sent. Either it waits on this device for a connection (its page
// doesn't exist on the server yet, so the form doesn't open it), or the server kept it with a change: unlinked from
// the long run (D91, D104), or a later version from another device won (D91). Said plainly, with its pace (BR-22).
// A run saved offline that syncs while this shows, with a change, says so here too.

/** The message for a run the server kept without applying it as sent. */
export function runNoticeKey(notice: SyncResult) {
  return notice.reason === 'kept_unlinked' ? 'keptUnlinked' : 'notApplied';
}

export function RunSaved({
  notice: answered,
  metrics,
  unit,
  runHref,
}: {
  notice?: SyncResult | undefined;
  metrics: RunMetrics | null;
  unit: DistanceUnit;
  runHref: string;
}) {
  const t = useTranslations('Run.offline');
  const later = useOfflineSync()?.notice ?? undefined;
  const notice = answered ?? later;
  return (
    <section className="flex flex-col gap-6">
      <Notice tone={notice ? 'warning' : 'info'} title={t('savedTitle')} live>
        {t(notice ? runNoticeKey(notice) : 'savedOnDevice')}
      </Notice>
      <PacePreview metrics={metrics} unit={unit} />
      {notice ? (
        <Link href={runHref} className={buttonVariants({ width: 'full' })}>
          {t('viewRun')}
        </Link>
      ) : null}
      <Link
        href={HOME_PATH}
        className={buttonVariants({ width: 'full', variant: notice ? 'secondary' : 'primary' })}
      >
        {t('toToday')}
      </Link>
    </section>
  );
}
