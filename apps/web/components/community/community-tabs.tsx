import { Settings } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { COMMUNITY_MESSAGES_PATH, COMMUNITY_PATH, COMMUNITY_SETTINGS_PATH } from '@/lib/auth/paths';
import { cn } from '@/lib/utils/cn';

// D111: Community's sections. Gyms and Marketplace join this list when they are built (no dead links, AGENTS §9).
export function CommunityTabs({
  current,
  unread,
}: {
  current: 'friends' | 'messages';
  /** Conversations with something unread. */
  unread: number;
}) {
  const t = useTranslations('Community.tabs');
  const tabs = [
    { key: 'friends', href: COMMUNITY_PATH, label: t('friends') },
    { key: 'messages', href: COMMUNITY_MESSAGES_PATH, label: t('messages') },
  ] as const;
  return (
    <div className="flex items-center justify-between gap-2">
      <nav aria-label={t('label')}>
        <ul className="flex gap-2">
          {tabs.map((tab) => (
            <li key={tab.key}>
              <Link
                href={tab.href}
                aria-current={current === tab.key ? 'page' : undefined}
                className={cn(
                  'rounded-control focus-visible:outline-focus inline-flex min-h-12 items-center gap-2 border px-4 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2',
                  current === tab.key
                    ? 'border-accent text-accent'
                    : 'border-control hover:bg-surface',
                )}
              >
                {tab.label}
                {tab.key === 'messages' && unread > 0 ? (
                  <span className="bg-accent text-accent-foreground rounded-full px-2 text-xs tabular-nums">
                    <span aria-hidden="true">{unread}</span>
                    <span className="sr-only">{t('unread', { count: unread })}</span>
                  </span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <Link
        href={COMMUNITY_SETTINGS_PATH}
        aria-label={t('settings')}
        className="rounded-control text-muted hover:text-foreground focus-visible:outline-focus inline-flex size-12 items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <Settings aria-hidden="true" className="size-5" />
      </Link>
    </div>
  );
}
