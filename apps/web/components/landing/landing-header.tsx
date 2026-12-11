import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { Release } from '../../../../content/schema/release.ts';
import { BetaBadge } from '@/components/layout/beta-badge';
import { buttonVariants } from '@/components/ui/button';
import { LOGIN_PATH, SIGN_UP_PATH } from '@/lib/auth/paths';
import { cn } from '@/lib/utils/cn';

// The landing page's top bar: the product name with the beta label (D100), then the two ways in. On a 360 px phone
// only "Log in" fits next to the name; the hero carries "Create an account" just below.
export function LandingHeader({ release }: { release: Release }) {
  const t = useTranslations('Landing');
  return (
    <header className="border-border border-b">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <p className="flex items-center gap-2">
          <Link
            href="/"
            aria-label={t('home')}
            className="text-accent focus-visible:outline-focus rounded-control inline-flex min-h-12 items-center text-2xl font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            {t('title')}
          </Link>
          <BetaBadge release={release} />
        </p>
        <nav aria-label={t('navLabel')} className="flex items-center gap-2">
          <Link href={LOGIN_PATH} className={cn(buttonVariants({ variant: 'secondary' }), 'px-4')}>
            {t('login')}
          </Link>
          <Link
            href={SIGN_UP_PATH}
            className={cn(buttonVariants({ variant: 'primary' }), 'hidden px-4 sm:inline-flex')}
          >
            {t('signUp')}
          </Link>
        </nav>
      </div>
    </header>
  );
}
