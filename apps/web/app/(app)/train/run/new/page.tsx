import { distanceUnitFor, isLocalDate } from '@getfit/domain';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { RunForm } from '@/components/running/run-form';
import { RunSync } from '@/components/running/run-sync';
import { redirectToLogin } from '@/lib/auth/redirect-to-login';
import { runFormDefaults } from '@/lib/running/run-form-values';
import { SyncProvider } from '@/lib/offline/sync-provider';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getRequestClock } from '@/server/request-clock';
import { getRunFormContext } from '@/server/services/running';
import { logRunAction, runLinkOptionAction } from '../../runs/actions';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Run');
  return { title: t('newTitle') };
}

const actions = { save: logRunAction, linkOption: runLinkOptionAction };

// PRD §6.6: log a run. `?date=` pre-fills the day (from Today or a session); otherwise it is now in the user's zone.
export default async function NewRunPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string | string[] }>;
}) {
  const context = await getRunFormContext(
    await createSupabaseServerClient(),
    await getRequestClock(),
  );
  if (!context) return redirectToLogin();
  const t = await getTranslations('Run');
  const { date } = await searchParams;
  const start = {
    date: typeof date === 'string' && isLocalDate(date) ? date : context.date,
    time: context.time,
  };
  const unit = distanceUnitFor(context.units);

  // P4-06a · D89: the outbox is opened in the page, not the layout (P4-05b). The run's ID is made on the device.
  return (
    <SyncProvider userId={context.userId}>
      <div className="flex flex-col gap-6">
        <header className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight">{t('newTitle')}</h1>
          <p className="text-muted">{t('intro')}</p>
        </header>
        <RunSync />
        <RunForm
          runId={null}
          initial={runFormDefaults(null, start, unit)}
          unit={unit}
          timeZone={context.timeZone}
          keepsLink={null}
          submitLabel={t('save')}
          actions={actions}
        />
      </div>
    </SyncProvider>
  );
}
