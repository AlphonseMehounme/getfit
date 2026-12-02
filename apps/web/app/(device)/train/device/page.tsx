import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { DeviceStartPage } from '@/components/workout/device-start-page';
import {
  finishSessionAction,
  logSetAction,
  pauseSessionAction,
  resumeSessionAction,
} from '../../../(app)/train/actions';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Workout');
  return { title: t('exercises') };
}

// P4-05b · D90: the workout screen for a session started offline on this device. A shell with no user data: the
// service worker precaches it, and everything it shows comes from the device's own store (D89), so it needs no
// session to render (lib/auth/paths.ts). Its writes are sent to /api/sync, which does (D8). The online actions are the
// fallback where the device can't keep a write (P4-05a).
export default function DeviceWorkoutPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 pt-4 pb-32">
      <Suspense>
        <DeviceStartPage
          logSet={logSetAction}
          finish={finishSessionAction}
          pause={pauseSessionAction}
          resume={resumeSessionAction}
        />
      </Suspense>
    </main>
  );
}
