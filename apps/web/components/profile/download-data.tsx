'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { useHydrated } from '@/lib/hooks/use-hydrated';

// P4-09 · D92 / PRD §6.1: "Download my data". It asks the server for the ZIP (`/api/export`) and saves it under the
// server's file name. The export needs a connection, and says so (D87); three an hour (D86), and the reason is shown.

export const EXPORT_PATH = '/api/export';

type State = 'idle' | 'preparing' | 'done' | 'offline' | 'rate_limited' | 'error';

/** The file name from `Content-Disposition`, or the D92 pattern with no date. */
function filenameOf(response: Response) {
  const match = /filename="([^"]+)"/.exec(response.headers.get('content-disposition') ?? '');
  return match?.[1] ?? 'getfit-export.zip';
}

function save(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

async function download(): Promise<State> {
  if (!navigator.onLine) return 'offline';
  const response = await fetch(EXPORT_PATH, { cache: 'no-store' }).catch(() => null);
  if (!response) return 'offline';
  if (response.status === 429) return 'rate_limited';
  if (!response.ok) return 'error';
  save(await response.blob(), filenameOf(response));
  return 'done';
}

export function DownloadData() {
  const t = useTranslations('Profile.data');
  const hydrated = useHydrated();
  const [state, setState] = useState<State>('idle');
  const preparing = state === 'preparing';

  const start = async () => {
    setState('preparing');
    setState(await download().catch((): State => 'error'));
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted">{t('body')}</p>
      {state === 'done' ? (
        <Notice tone="info" title={t('doneTitle')} live>
          {t('done')}
        </Notice>
      ) : null}
      {state === 'offline' || state === 'rate_limited' || state === 'error' ? (
        <Notice tone="warning" title={t('failedTitle')} live>
          {t(state === 'rate_limited' ? 'rateLimited' : state)}
        </Notice>
      ) : null}
      <Button onClick={start} disabled={!hydrated || preparing} className="self-start">
        {preparing ? t('preparing') : t('action')}
      </Button>
    </div>
  );
}
