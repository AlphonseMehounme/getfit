'use client';

import { Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useCallback, useMemo, useState, useTransition } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FormAlert } from '@/components/ui/form-alert';
import { Notice } from '@/components/ui/notice';
import { outboxRunWrite, type RunWrite } from '@/lib/offline/run-actions';
import { useOfflineSync } from '@/lib/offline/sync-provider';

// PRD §6.6: deleting a run asks for confirmation. It is a soft delete that frees the day the run fulfilled (D26).
// P4-06a: it goes through the outbox (D87, D89); offline, it is kept on the device and the page says so.

export function DeleteRun({
  runId,
  deleteRun,
  afterPath,
}: {
  runId: string;
  /** The server action: the online path, and the fallback when the device can't keep the write. */
  deleteRun: RunWrite;
  /** Where to go once the run is deleted. */
  afterPath: string;
}) {
  const t = useTranslations('Run');
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [onDevice, setOnDevice] = useState(false);
  const [pending, startTransition] = useTransition();
  const close = useCallback(() => setOpen(false), []);
  const sync = useOfflineSync();
  const { db, saving, push, answer } = sync ?? {};
  const remove = useMemo(
    () =>
      db && saving && push && answer
        ? outboxRunWrite({ db, saving, push, answer }, 'run.delete', deleteRun)
        : deleteRun,
    [db, saving, push, answer, deleteRun],
  );

  const confirm = () =>
    startTransition(async () => {
      setFailed(false);
      const result = await remove({ id: runId }).catch(() => null);
      if (result?.ok && result.synced === false) {
        setOpen(false);
        setOnDevice(true);
        return;
      }
      if (result?.ok) {
        router.push(afterPath);
        router.refresh();
        return;
      }
      setFailed(true);
    });

  if (onDevice) {
    return (
      <div className="flex flex-col gap-4">
        <Notice tone="info" title={t('offline.deletedTitle')} live>
          {t('offline.deletedOnDevice')}
        </Notice>
        <Link href={afterPath} className={buttonVariants({ width: 'full' })}>
          {t('offline.toToday')}
        </Link>
      </div>
    );
  }

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <Trash2 aria-hidden="true" className="size-4" />
        {t('record.delete')}
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title={t('delete.title')}
        description={t('delete.body')}
        footer={
          <>
            <Button variant="secondary" onClick={close}>
              {t('delete.cancel')}
            </Button>
            <Button disabled={pending} onClick={confirm}>
              {t('delete.confirm')}
            </Button>
          </>
        }
      >
        {failed ? <FormAlert>{t('delete.error')}</FormAlert> : null}
      </Dialog>
    </>
  );
}
