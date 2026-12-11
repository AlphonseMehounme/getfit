'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FormAlert } from '@/components/ui/form-alert';
import { COMMUNITY_MESSAGES_PATH } from '@/lib/auth/paths';
import type { SimpleResult } from '@/server/services/community';
import { useCommunityAction } from './use-community-action';

// D119: delete a chat from my side, after a confirmation that says it comes back if the other member writes again.
export function DeleteConversation({
  conversationId,
  otherName,
  hide,
}: {
  conversationId: string;
  otherName: string;
  hide: (input: unknown) => Promise<SimpleResult>;
}) {
  const t = useTranslations('Community.chat');
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { error, pending, run } = useCommunityAction<SimpleResult>();
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {t('delete')}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={t('deleteTitle')}
        description={t('deleteBody', { name: otherName })}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              {t('cancel')}
            </Button>
            <Button
              disabled={pending}
              onClick={() =>
                run(
                  () => hide({ conversationId }),
                  () => router.push(COMMUNITY_MESSAGES_PATH),
                )
              }
            >
              {t('deleteConfirm')}
            </Button>
          </>
        }
      >
        {error ? (
          <FormAlert>{t(`errors.${error === 'offline' ? 'offline' : 'failed'}`)}</FormAlert>
        ) : null}
      </Dialog>
    </>
  );
}
