import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { LandingSection } from './section';
import { buttonVariants } from '@/components/ui/button';
import { SIGN_UP_PATH } from '@/lib/auth/paths';

const QUESTIONS = ['who', 'equipment', 'offline', 'devices', 'language', 'age', 'beta'] as const;

// Native <details>: keyboard and screen-reader support built in, and no JavaScript on the page.
export function LandingFaq() {
  const t = useTranslations('Landing.faq');
  return (
    <LandingSection id="faq" title={t('title')} tinted>
      <div className="flex max-w-3xl flex-col gap-3">
        {QUESTIONS.map((q) => (
          <details
            key={q}
            className="group border-border bg-background rounded-card border open:pb-4"
          >
            <summary className="focus-visible:outline-focus rounded-card flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 px-5 py-3 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 [&::-webkit-details-marker]:hidden">
              {t(`items.${q}.q`)}
              <ChevronDown
                aria-hidden="true"
                className="text-muted duration-base ease-standard size-5 shrink-0 transition-transform group-open:rotate-180"
              />
            </summary>
            <p className="text-muted px-5">{t(`items.${q}.a`)}</p>
          </details>
        ))}
      </div>
    </LandingSection>
  );
}

export function LandingCallToAction() {
  const t = useTranslations('Landing');
  return (
    <section aria-labelledby="cta-title">
      <div className="mx-auto flex max-w-3xl flex-col items-center gap-5 px-4 py-16 text-center sm:px-6 sm:py-24">
        <h2 id="cta-title" className="text-3xl font-semibold tracking-tight sm:text-4xl">
          {t('cta.title')}
        </h2>
        <p className="text-muted text-lg">{t('cta.body')}</p>
        <Link href={SIGN_UP_PATH} className={buttonVariants({ variant: 'primary' })}>
          {t('signUp')}
        </Link>
      </div>
    </section>
  );
}
