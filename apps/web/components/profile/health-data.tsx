'use client';

import { useRouter } from 'next/navigation';
import { useFormatter, useTranslations } from 'next-intl';
import { useCallback, useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FormAlert } from '@/components/ui/form-alert';
import { Notice } from '@/components/ui/notice';
import type { WithdrawResult } from '@/server/services/health-consent';

// D105 / D107: Profile says whether consent to health data was given and when. Withdrawing it is as easy as giving
// it: one confirmation, then the weights and check-in answers are erased on the server. It needs a connection (D87).

export function HealthData({
  consentAt,
  withdraw,
}: {
  consentAt: string | null;
  withdraw: () => Promise<WithdrawResult>;
}) {
  const t = useTranslations('Profile.health');
  const format = useFormatter();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState<'offline' | 'failed' | null>(null);
  const [withdrawn, setWithdrawn] = useState(false);
  const [pending, startTransition] = useTransition();
  const close = useCallback(() => setOpen(false), []);

  const confirm = () =>
    startTransition(async () => {
      setFailure(null);
      if (!navigator.onLine) {
        setFailure('offline');
        return;
      }
      const result = await withdraw().catch(() => null);
      if (!result?.ok) {
        setFailure(result ? 'failed' : 'offline');
        return;
      }
      setOpen(false);
      setWithdrawn(true);
      router.refresh();
    });

  if (consentAt === null) {
    return (
      <div className="flex flex-col gap-3">
        {withdrawn ? (
          <Notice tone="info" title={t('title')} live>
            {t('withdrawn')}
          </Notice>
        ) : null}
        <p className="text-muted">{t('notGiven')}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <p>{t('given', { date: format.dateTime(new Date(consentAt), { dateStyle: 'long' }) })}</p>
      <Button variant="secondary" onClick={() => setOpen(true)} className="self-start">
        {t('withdraw')}
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title={t('dialogTitle')}
        description={t('dialogBody')}
        footer={
          <>
            <Button variant="secondary" onClick={close} disabled={pending}>
              {t('cancel')}
            </Button>
            <Button onClick={confirm} disabled={pending}>
              {pending ? t('withdrawing') : t('confirm')}
            </Button>
          </>
        }
      >
        {failure ? <FormAlert>{t(failure)}</FormAlert> : null}
      </Dialog>
    </div>
  );
}
