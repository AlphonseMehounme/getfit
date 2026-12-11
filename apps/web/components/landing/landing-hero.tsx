import { Check } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { WeekPreview } from './week-preview';
import { buttonVariants } from '@/components/ui/button';
import { LOGIN_PATH, SIGN_UP_PATH } from '@/lib/auth/paths';
import type { ProgrammePreview } from '@/lib/landing/programme-preview';

const POINTS = ['beta', 'languages', 'offline'] as const;

// The first screen: what GetFit is, the two ways in, and the programme's real week 1 beside it. "Create an account"
// is reachable without scrolling on a 360 px phone (PRD §6.3's one-thumb rule, applied here too).
export function LandingHero({ preview }: { preview: ProgrammePreview }) {
  const t = useTranslations('Landing');
  return (
    <section aria-labelledby="landing-title">
      <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 sm:px-6 sm:py-20 lg:grid-cols-[1.1fr_1fr] lg:gap-16">
        <div className="flex flex-col gap-6">
          <p className="text-accent text-sm font-semibold tracking-wide uppercase">
            {t('hero.eyebrow')}
          </p>
          <h1
            id="landing-title"
            className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl lg:text-6xl"
          >
            {t('hero.title')}
          </h1>
          <p className="text-muted max-w-xl text-lg sm:text-xl">{t('hero.body')}</p>
          <div className="flex flex-wrap gap-3">
            <Link href={SIGN_UP_PATH} className={buttonVariants({ variant: 'primary' })}>
              {t('signUp')}
            </Link>
            <Link href={LOGIN_PATH} className={buttonVariants({ variant: 'secondary' })}>
              {t('login')}
            </Link>
          </div>
          <ul className="text-muted flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {POINTS.map((point) => (
              <li key={point} className="flex items-center gap-1.5">
                <Check aria-hidden="true" className="text-accent size-4" />
                {t(`hero.points.${point}`)}
              </li>
            ))}
          </ul>
        </div>
        <WeekPreview preview={preview} />
      </div>
    </section>
  );
}
