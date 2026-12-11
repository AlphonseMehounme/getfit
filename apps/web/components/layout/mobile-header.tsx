import { UserRound } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { Release } from '../../../../content/schema/release.ts';
import { PROFILE_PATH } from '@/lib/auth/paths';
import { BetaBadge } from './beta-badge';

// D111: on mobile, Profile moves from the bottom bar to an avatar button in this header, so Community fits in the bar.
// From `md` the sidebar shows the brand and Profile, so the header is hidden there.
export function MobileHeader({ release }: { release: Release }) {
  const t = useTranslations('Nav');
  const brand = useTranslations('Release');
  return (
    <header className="border-border bg-background flex items-center justify-between border-b px-4 py-2 md:hidden">
      <p className="flex items-center gap-2 text-lg font-semibold tracking-tight">
        <span className="text-accent">{brand('product')}</span>
        <BetaBadge release={release} />
      </p>
      <Link
        href={PROFILE_PATH}
        aria-label={t('profileButton')}
        className="rounded-control text-muted hover:text-foreground focus-visible:outline-focus flex size-12 items-center justify-center focus-visible:outline-2 focus-visible:-outline-offset-2"
      >
        <UserRound aria-hidden="true" className="size-6" />
      </Link>
    </header>
  );
}
