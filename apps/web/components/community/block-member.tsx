'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FormAlert } from '@/components/ui/form-alert';
import type { SimpleResult } from '@/server/services/community';
import { useCommunityAction } from './use-community-action';

// D117: block after a confirmation that says what it does; unblock at once. The blocked member is not told.
export function BlockMember({
  memberId,
  memberName,
  blocked,
  setBlocked,
}: {
  memberId: string;
  memberName: string;
  blocked: boolean;
  setBlocked: (input: unknown) => Promise<SimpleResult>;
}) {
  const t = useTranslations('Community.block');
  const [confirming, setConfirming] = useState(false);
  const { error, pending, run } = useCommunityAction<SimpleResult>();
  const apply = (value: boolean) =>
    run(
      () => setBlocked({ memberId, blocked: value }),
      () => setConfirming(false),
    );

  return (
    <div className="flex flex-col gap-2">
      <Button
        variant="secondary"
        disabled={pending}
        onClick={() => (blocked ? apply(false) : setConfirming(true))}
      >
        {blocked ? t('unblock') : t('block')}
      </Button>
      {error && !confirming ? <FormAlert>{t('failed')}</FormAlert> : null}
      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title={t('confirmTitle', { name: memberName })}
        description={t('confirmBody')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirming(false)}>
              {t('cancel')}
            </Button>
            <Button disabled={pending} onClick={() => apply(true)}>
              {t('confirm')}
            </Button>
          </>
        }
      >
        {error ? <FormAlert>{t('failed')}</FormAlert> : null}
      </Dialog>
    </div>
  );
}
