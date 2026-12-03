'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FormAlert } from '@/components/ui/form-alert';
import { FormField } from '@/components/ui/form-field';
import { DELETE_PHRASE, matchesDeletePhrase } from '@/lib/account/delete-phrase';
import type { Locale } from '@/lib/i18n/config';
import { clearUserCaches } from '@/lib/offline/caches';
import { deleteOfflineDb } from '@/lib/offline/db';
import { forgetDeviceUser } from '@/lib/offline/device-user';
import { openPage } from '@/lib/offline/navigate';
import type { DeleteAccountResult } from '@/server/services/account';

// D88 / D93 / PRD §6.1: deleting the account, from Profile. The dialog says what goes and that it can't be undone, and
// shows the phrase to type (in the UI language); the button works once it matches. It needs a connection (D87). Once
// the server has deleted the account, this device is cleaned as on sign-out (the cached pages, the device store with
// any unsynced writes, since the account is gone), and the landing page confirms it.

export const DELETED_PATH = '/?account=deleted';

export function DeleteAccount({
  userId,
  deleteAccount,
}: {
  userId: string;
  deleteAccount: (input: { phrase: string }) => Promise<DeleteAccountResult>;
}) {
  const t = useTranslations('Profile.delete');
  // next-intl's locale is always one of the app's (ADR 0003).
  const locale = useLocale() as Locale;
  const [open, setOpen] = useState(false);
  const [phrase, setPhrase] = useState('');
  const [failure, setFailure] = useState<'offline' | 'failed' | null>(null);
  const [pending, startTransition] = useTransition();
  const close = useCallback(() => setOpen(false), []);
  const matches = matchesDeletePhrase(phrase, locale);

  const confirm = () =>
    startTransition(async () => {
      setFailure(null);
      if (!navigator.onLine) {
        setFailure('offline');
        return;
      }
      const result = await deleteAccount({ phrase }).catch(() => null);
      if (!result?.ok) {
        setFailure(result ? 'failed' : 'offline');
        return;
      }
      await clearUserCaches().catch(() => undefined);
      await deleteOfflineDb(userId).catch(() => undefined);
      forgetDeviceUser();
      openPage(DELETED_PATH);
    });

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)} className="self-start">
        {t('open')}
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title={t('title')}
        description={t('body')}
        footer={
          <>
            <Button variant="secondary" onClick={close} disabled={pending}>
              {t('cancel')}
            </Button>
            <Button onClick={confirm} disabled={!matches || pending}>
              {pending ? t('deleting') : t('confirm')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          {failure ? <FormAlert>{t(failure)}</FormAlert> : null}
          <p>{t('export')}</p>
          <p>
            {t('phraseIntro')}{' '}
            <strong lang={locale} className="font-semibold">
              {DELETE_PHRASE[locale]}
            </strong>
          </p>
          <FormField
            label={t('label')}
            value={phrase}
            onChange={(event) => setPhrase(event.target.value)}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            disabled={pending}
          />
        </div>
      </Dialog>
    </>
  );
}
