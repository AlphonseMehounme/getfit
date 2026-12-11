import { BadgeCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { BadgeKind } from '@/server/services/community';

// D114: Coach, Gym owner, Seller. Accent-coloured, never a status colour (AGENTS §9).
export function BadgeList({ badges }: { badges: readonly BadgeKind[] }) {
  const t = useTranslations('Community.badges');
  if (badges.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2">
      {badges.map((badge) => (
        <li
          key={badge}
          className="border-accent text-accent inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold"
        >
          <BadgeCheck aria-hidden="true" className="size-3.5" />
          {t(badge)}
        </li>
      ))}
    </ul>
  );
}
