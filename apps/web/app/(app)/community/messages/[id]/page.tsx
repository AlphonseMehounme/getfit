import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { AutoRefresh } from '@/components/community/auto-refresh';
import { BlockMember } from '@/components/community/block-member';
import { ChatThread } from '@/components/community/chat-thread';
import { DeleteConversation } from '@/components/community/delete-conversation';
import { MessageComposer } from '@/components/community/message-composer';
import { ReportMember } from '@/components/community/report-member';
import { Notice } from '@/components/ui/notice';
import { COMMUNITY_MESSAGES_PATH, communityMemberPath } from '@/lib/auth/paths';
import { openConversation } from '@/server/services/community';
import {
  hideConversationAction,
  reportMemberAction,
  sendMessageAction,
  setMemberBlockedAction,
} from '../../actions';
import { requireMember } from '../../access';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Community.messages');
  return { title: t('heading') };
}

// D115–D121: one chat. Opening it marks it read. It refreshes every 10 s while visible (D121). The composer is replaced
// by the reason when the member can't write (deleted account, a block, or 3 messages before a reply).
export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const t = await getTranslations('Community');
  const { client, clock } = await requireMember();
  const view = await openConversation(client, (await params).id, clock);
  if (!view) notFound();
  const otherName = view.other?.displayName ?? t('messages.deletedMember');

  let footer: React.ReactNode = (
    <MessageComposer conversationId={view.id} send={sendMessageAction} />
  );
  if (view.otherGone) footer = <p className="text-muted">{t('chat.gone')}</p>;
  else if (view.blockedByMe) footer = <p className="text-muted">{t('chat.blocked')}</p>;
  else if (view.waitingForReply)
    footer = <p className="text-muted">{t('chat.waitingForReply', { name: otherName })}</p>;

  return (
    <div className="flex flex-col gap-6">
      <AutoRefresh />
      <Link
        href={COMMUNITY_MESSAGES_PATH}
        className="text-muted hover:text-foreground focus-visible:outline-focus inline-flex min-h-12 items-center gap-2 self-start font-semibold focus-visible:outline-2"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        {t('chat.back')}
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight break-words">
        {view.other ? (
          <Link href={communityMemberPath(view.other.id)} className="hover:underline">
            {otherName}
          </Link>
        ) : (
          otherName
        )}
      </h1>
      {view.safeguarded ? (
        <Notice tone="info" title={t('chat.safeguarded')}>
          {t('chat.safeguardedBody')}
        </Notice>
      ) : null}
      {view.isRequest ? (
        <Notice tone="info" title={t('chat.requestTitle', { name: otherName })}>
          {t('chat.requestBody')}
        </Notice>
      ) : null}
      <ChatThread
        view={view}
        otherName={otherName}
        reportSlot={
          view.other
            ? (messageId) => (
                <ReportMember
                  memberId={view.other!.id}
                  memberName={otherName}
                  messageId={messageId}
                  label={t('chat.reportMessage')}
                  report={reportMemberAction}
                />
              )
            : undefined
        }
      />
      {footer}
      <div className="flex flex-wrap gap-3">
        {view.other ? (
          <BlockMember
            memberId={view.other.id}
            memberName={otherName}
            blocked={view.blockedByMe}
            setBlocked={setMemberBlockedAction}
          />
        ) : null}
        <DeleteConversation
          conversationId={view.id}
          otherName={otherName}
          hide={hideConversationAction}
        />
      </div>
    </div>
  );
}
