import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { ClearUserCaches } from '@/components/auth/clear-user-caches';
import { LandingCallToAction, LandingFaq } from '@/components/landing/landing-faq';
import { LandingFeatures, LandingPrinciples } from '@/components/landing/landing-features';
import { LandingHeader } from '@/components/landing/landing-header';
import { LandingHero } from '@/components/landing/landing-hero';
import { LandingHow } from '@/components/landing/landing-how';
import { LandingProgramme } from '@/components/landing/landing-programme';
import { LegalLinks } from '@/components/legal/legal-document';
import { Notice } from '@/components/ui/notice';
import { isLocale } from '@/lib/i18n/config';
import { programmePreview } from '@/lib/landing/programme-preview';
import { currentRelease } from '@/server/config/release';

// The public landing page (PRD §6.1): what GetFit does today, read from the programme's content, with the ways in.
// Server-rendered with no client component of its own, so it adds no JavaScript (D96).

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Metadata');
  const locale = await getLocale();
  return {
    openGraph: {
      type: 'website',
      siteName: t('title'),
      title: t('title'),
      description: t('description'),
      locale: locale === 'fr' ? 'fr_FR' : 'en_GB',
    },
  };
}

// D93: after an account is deleted, the landing page confirms it (`?account=deleted`).
export default async function LandingPage({
  searchParams,
}: {
  searchParams: Promise<{ account?: string | string[] }>;
}) {
  const t = await getTranslations('Landing');
  const locale = await getLocale();
  const { account } = await searchParams;
  const preview = programmePreview(isLocale(locale) ? locale : 'fr');

  return (
    <>
      {/* D100: the beta is labelled from the first screen. */}
      <LandingHeader release={currentRelease()} />
      <main>
        {account === 'deleted' ? (
          <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
            <Notice tone="info" title={t('deletedTitle')} live>
              {t('deleted')}
            </Notice>
            {/* AGENTS §12: the account is gone, so nothing of it stays in this device's caches. */}
            <ClearUserCaches />
          </div>
        ) : null}
        <LandingHero preview={preview} />
        <LandingHow />
        <LandingFeatures />
        <LandingProgramme preview={preview} />
        <LandingPrinciples />
        <LandingFaq />
        <LandingCallToAction />
      </main>
      <footer className="border-border border-t">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6 sm:px-6">
          <p className="text-accent text-lg font-semibold tracking-tight">{t('title')}</p>
          {/* D85: the privacy policy and the terms. */}
          <LegalLinks className="text-muted text-sm" />
        </div>
      </footer>
    </>
  );
}
