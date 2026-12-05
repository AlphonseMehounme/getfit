import { useTranslations } from 'next-intl';
import type { Release } from '../../../../content/schema/release.ts';
import { cn } from '@/lib/utils/cn';

// D100: a small "Beta" label while the release is the beta (D81). Neutral, because green, amber and red are statuses
// (AGENTS §9). The caller passes the release, read on the server (server/config/release.ts).
export function BetaBadge({ release, className }: { release: Release; className?: string }) {
  const t = useTranslations('Release');
  if (release !== 'beta') return null;
  return (
    <span
      className={cn(
        'border-border text-muted inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium',
        className,
      )}
    >
      {t('beta')}
    </span>
  );
}

/** D100: the desktop sidebar's first row, the product name and the label. */
export function SidebarBrand({ release }: { release: Release }) {
  const t = useTranslations('Release');
  return (
    <p className="flex items-center gap-2 text-lg font-semibold tracking-tight">
      <span className="text-accent">{t('product')}</span>
      <BetaBadge release={release} />
    </p>
  );
}
