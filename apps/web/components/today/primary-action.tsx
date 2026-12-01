'use client';

import { Play } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useRef, useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { useHydrated } from '@/lib/hooks/use-hydrated';
import { readStartKit } from '@/lib/offline/start-kit';
import { useOfflineSync } from '@/lib/offline/sync-provider';
import { useOfflineStart } from '@/lib/offline/use-offline-start';

// PRD §6.3: Today's one primary action, reachable without scrolling at 360 px. The session ID is generated on the
// device (D21); the service resumes the day's open session instead when there is one (D32). Starting also asks the
// browser to keep this site's storage, so the workout's outbox isn't evicted (P4-05, D89; Safari evicts otherwise).
// P4-05b · D90: when the server can't be reached, the session starts on the device from its start kit. A refusal from
// the server is never overridden. A session already started on this device keeps its ID, so it's never started twice.

export type StartWorkoutAction = (input: {
  sessionId: string;
  programmeDayId: string;
}) => Promise<{ ok: true; sessionId: string } | { ok: false }>;

type Failure = 'error' | 'tooEarly' | 'windowClosed' | 'needsConnection' | 'refused';

export function PrimaryAction({
  programmeDayId,
  mode,
  action,
  trainPath,
}: {
  programmeDayId: string;
  mode: 'start' | 'resume';
  action: StartWorkoutAction;
  /** e.g. "/train": the session ID is appended. */
  trainPath: string;
}) {
  const t = useTranslations('Today');
  const router = useRouter();
  const [failed, setFailed] = useState<Failure | null>(null);
  const [pending, startTransition] = useTransition();
  const sessionId = useRef<string | null>(null);
  const hydrated = useHydrated();
  const sync = useOfflineSync();
  const startOnDevice = useOfflineStart();

  const open = () =>
    startTransition(async () => {
      setFailed(null);
      void navigator.storage?.persist?.().catch(() => false);
      const kit = sync ? await readStartKit(sync.db, programmeDayId) : null;
      if (kit?.deviceStart && startOnDevice) {
        await startOnDevice(kit);
        return;
      }
      sessionId.current ??= crypto.randomUUID();
      let result: Awaited<ReturnType<StartWorkoutAction>>;
      try {
        result = await action({ sessionId: sessionId.current, programmeDayId });
      } catch {
        // The server couldn't be reached: start on the device, from the kit Today kept.
        setFailed(kit && startOnDevice ? await startOnDevice(kit) : 'error');
        return;
      }
      if (result.ok) router.push(`${trainPath}/${result.sessionId}`);
      else setFailed('error');
    });

  return (
    <div className="flex flex-col gap-3">
      {failed ? (
        <FormAlert>{t(failed === 'error' ? 'action.error' : `offlineStart.${failed}`)}</FormAlert>
      ) : null}
      <Button width="full" onClick={open} disabled={!hydrated || pending}>
        <Play aria-hidden="true" className="size-5" />
        {pending ? t('action.pending') : t(`action.${mode}`)}
      </Button>
    </div>
  );
}
