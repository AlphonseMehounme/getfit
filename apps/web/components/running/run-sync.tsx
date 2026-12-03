'use client';

import { useTranslations } from 'next-intl';
import { Notice } from '@/components/ui/notice';
import { SyncStatus } from '@/components/ui/sync-status';
import { useOfflineSync } from '@/lib/offline/sync-provider';
import { runNoticeKey } from './run-saved';

// P4-06a · D89: on the run pages, the quiet indicator of where the user's writes are. With `notices` (the run's page),
// also a run the server kept with a change once it synced (D91, D103); on the form pages the confirmation says it
// instead (RunSaved). Nothing before the device's store is open.

export function RunSync({ notices = false }: { notices?: boolean }) {
  const t = useTranslations('Run.offline');
  const sync = useOfflineSync();
  if (!sync) return null;
  return (
    <div className="flex flex-col gap-3">
      <SyncStatus status={sync.status} onRetry={sync.retry} />
      {notices && sync.notice ? (
        <Notice tone="warning" title={t('noticeTitle')} live>
          {t(runNoticeKey(sync.notice))}
        </Notice>
      ) : null}
    </div>
  );
}
