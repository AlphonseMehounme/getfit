import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { ClearUserCaches } from '@/components/auth/clear-user-caches';
import { BetaBadge } from '@/components/layout/beta-badge';
import { LegalLinks } from '@/components/legal/legal-document';
import { Notice } from '@/components/ui/notice';
import { LOGIN_PATH, SIGN_UP_PATH } from '@/lib/auth/paths';
import { currentRelease } from '@/server/config/release';

// D93: after an account is deleted, the landing page confirms it (`?account=deleted`).
export default async function LandingPage({
  searchParams,
}: {
  searchParams: Promise<{ account?: string | string[] }>;
}) {
  const t = await getTranslations('Landing');
  const { account } = await searchParams;

  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-4 px-4 py-16">
      {account === 'deleted' ? (
        <>
          <Notice tone="info" title={t('deletedTitle')} live>
            {t('deleted')}
          </Notice>
          {/* AGENTS §12: the account is gone, so nothing of it stays in this device's caches. */}
          <ClearUserCaches />
        </>
      ) : null}
      {/* D100: the beta is labelled from the first screen. */}
      <div className="flex items-center gap-3">
        <h1 className="text-accent text-4xl font-semibold tracking-tight">{t('title')}</h1>
        <BetaBadge release={currentRelease()} />
      </div>
      <p className="text-2xl font-medium">{t('tagline')}</p>
      <p className="text-muted text-lg">{t('subtitle')}</p>
      <div className="mt-4 flex flex-wrap gap-3">
        <Link
          href={SIGN_UP_PATH}
          className="bg-accent text-accent-foreground hover:bg-accent-hover focus-visible:outline-focus inline-flex min-h-12 items-center rounded-control duration-fast ease-standard transition-colors px-5 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {t('signUp')}
        </Link>
        <Link
          href={LOGIN_PATH}
          className="border-control hover:bg-surface focus-visible:outline-focus inline-flex min-h-12 items-center rounded-control duration-fast ease-standard transition-colors border px-5 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {t('login')}
        </Link>
      </div>
      {/* D85: the privacy policy and the terms. */}
      <LegalLinks className="text-muted mt-8 text-sm" />
    </main>
  );
}
