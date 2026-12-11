import { useFormatter, useTranslations } from 'next-intl';
import { cn } from '@/lib/utils/cn';
import type { ConversationView } from '@/server/services/community';

// D116: the messages of one chat, oldest first, as a labelled list. Each says who sent it in text, not only by its
// side and colour (WCAG 2.2 AA). "Seen" shows under my latest message when allowed (never with a minor).
export function ChatThread({
  view,
  otherName,
  reportSlot,
}: {
  view: Pick<ConversationView, 'messages' | 'seen'>;
  otherName: string;
  /** D118: a "Report message" control for one of the other member's messages. */
  reportSlot?: (messageId: string) => React.ReactNode;
}) {
  const t = useTranslations('Community.chat');
  const format = useFormatter();
  const lastMine = view.messages.findLast((m) => m.fromMe)?.id;
  return (
    <ol aria-label={t('listLabel', { name: otherName })} className="flex flex-col gap-3">
      {view.messages.map((message) => (
        <li
          key={message.id}
          className={cn(
            'flex max-w-[85%] flex-col gap-1',
            message.fromMe ? 'items-end self-end' : 'items-start',
          )}
        >
          <span className="text-muted text-xs">
            <span className="font-semibold">{message.fromMe ? t('you') : otherName}</span>
            {' · '}
            <time dateTime={message.sentAt.toISOString()} className="tabular-nums">
              {format.dateTime(message.sentAt, { dateStyle: 'short', timeStyle: 'short' })}
            </time>
          </span>
          <p
            className={cn(
              'rounded-card px-4 py-2 break-words whitespace-pre-wrap',
              message.fromMe ? 'bg-accent text-accent-foreground' : 'bg-surface text-foreground',
            )}
          >
            {message.body}
          </p>
          {message.fromMe && message.id === lastMine && view.seen ? (
            <span className="text-muted text-xs">{t('seen')}</span>
          ) : null}
          {!message.fromMe && reportSlot ? reportSlot(message.id) : null}
        </li>
      ))}
    </ol>
  );
}
