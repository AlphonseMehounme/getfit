import Link from 'next/link';
import { useFormatter, useTranslations } from 'next-intl';
import { conversationPath } from '@/lib/auth/paths';
import { cn } from '@/lib/utils/cn';
import type { ConversationSummary } from '@/server/services/community';
import { MemberAvatar } from './member-avatar';

// D115 / D119: my chats, newest first: who, the latest message, when, and whether it's unread, a new chat request
// or waiting for their reply. Unread is shown by weight and a label, never by colour alone (WCAG 2.2 AA).
export function ConversationList({
  conversations,
}: {
  conversations: readonly ConversationSummary[];
}) {
  const t = useTranslations('Community.messages');
  const format = useFormatter();
  return (
    <ul className="flex flex-col gap-2">
      {conversations.map((chat) => {
        const name = chat.other?.displayName ?? t('deletedMember');
        const preview = chat.preview
          ? chat.previewFromMe
            ? t('you', { text: chat.preview })
            : chat.preview
          : t('noMessages');
        const status = chat.unread
          ? t('unread')
          : chat.isRequest
            ? t('request')
            : chat.awaitingReply
              ? t('awaitingReply')
              : null;
        return (
          <li key={chat.id}>
            <Link
              href={conversationPath(chat.id)}
              aria-label={t('chatWith', { name })}
              className="border-border hover:bg-surface rounded-card focus-visible:outline-focus flex min-h-12 items-center gap-3 border p-4 focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <MemberAvatar name={chat.other?.displayName ?? null} />
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className={cn('truncate', chat.unread ? 'font-bold' : 'font-semibold')}>
                    {name}
                  </span>
                  {chat.lastMessageAt ? (
                    <time
                      dateTime={chat.lastMessageAt.toISOString()}
                      className="text-muted shrink-0 text-xs tabular-nums"
                    >
                      {format.dateTime(chat.lastMessageAt, {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </time>
                  ) : null}
                </span>
                <span
                  className={cn('truncate text-sm', chat.unread ? 'text-foreground' : 'text-muted')}
                >
                  {preview}
                </span>
                {status ? (
                  <span className="border-accent text-accent self-start rounded-full border px-2 text-xs font-semibold">
                    {status}
                  </span>
                ) : null}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
