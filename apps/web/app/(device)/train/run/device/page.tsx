import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { DeviceRunPage } from '@/components/running/device-run-page';
import { logRunAction, runLinkOptionAction } from '../../../../(app)/train/runs/actions';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Run');
  return { title: t('newTitle') };
}

// P4-06b · D87: log a run with no connection. A shell with no user data: the service worker precaches it, and what it
// needs comes from the device's own store (the run kit Today keeps, D89), so it renders with no session
// (lib/auth/paths.ts). Its writes are sent to /api/sync, which needs one (D8). The online actions are the fallback
// where the device can't keep a write, and the D33 question while the server can be reached.
export default function DeviceRunRoute() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 pt-4 pb-32">
      <Suspense>
        <DeviceRunPage save={logRunAction} linkOption={runLinkOptionAction} />
      </Suspense>
    </main>
  );
}
