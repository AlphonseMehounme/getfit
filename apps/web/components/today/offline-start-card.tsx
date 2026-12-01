'use client';

import type { LocalDate } from '@getfit/domain';
import { Play } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { kitForLaterDate, type StartKit } from '@/lib/offline/start-kit';
import { useOfflineSync } from '@/lib/offline/sync-provider';
import { type RefusalKey, useOfflineStart } from '@/lib/offline/use-offline-start';

// P4-05b · D90: offline, Today is the copy kept from its last visit, which may be from an earlier day. When the device's
// own date is later than the page's and a start kit exists for it, this card offers that day's session. The start
// rules still run in the domain (`startOffline`); the card only picks which kit to show.

export function OfflineStartCard({ pageDate }: { pageDate: LocalDate }) {
  const t = useTranslations('Today.offlineStart');
  const sync = useOfflineSync();
  const start = useOfflineStart();
  const [kit, setKit] = useState<StartKit | null>(null);
  const [failed, setFailed] = useState<RefusalKey | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!sync) return;
    let current = true;
    void kitForLaterDate(sync.db, pageDate, new Date()).then((found) => current && setKit(found));
    return () => {
      current = false;
    };
  }, [sync, pageDate]);

  if (!kit || !start) return null;
  const resume =
    kit.deviceStart !== null || kit.status === 'in_progress' || kit.status === 'partial';
  return (
    <Card>
      <CardHeader title={t('cardTitle', { session: kit.title })} description={t('cardBody')} />
      <div className="flex flex-col gap-3">
        {failed ? <FormAlert>{t(failed)}</FormAlert> : null}
        <Button
          width="full"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              setFailed(await start(kit));
            })
          }
        >
          <Play aria-hidden="true" className="size-5" />
          {t(resume ? 'resume' : 'start')}
        </Button>
      </div>
    </Card>
  );
}
