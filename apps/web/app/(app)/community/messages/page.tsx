import type { Metadata } from 'next';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { CommunityTabs } from '@/components/community/community-tabs';
import { ConversationList } from '@/components/community/conversation-list';
import { buttonVariants } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { COMMUNITY_PATH } from '@/lib/auth/paths';
import { listConversations } from '@/server/services/community';
import { requireMember } from '../access';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Community.messages');
  return { title: t('heading') };
}

// D115 / D119: my chats, newest first.
export default async function MessagesPage() {
  const t = await getTranslations('Community');
  const { client } = await requireMember();
  const conversations = (await listConversations(client)) ?? [];
  const unread = conversations.filter((c) => c.unread).length;
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-semibold tracking-tight">{t('title')}</h1>
      <CommunityTabs current="messages" unread={unread} />
      <section aria-labelledby="messages-heading" className="flex flex-col gap-4">
        <h2 id="messages-heading" className="text-xl font-semibold">
          {t('messages.heading')}
        </h2>
        {conversations.length === 0 ? (
          <EmptyState
            headingLevel={3}
            title={t('messages.emptyTitle')}
            description={t('messages.emptyBody')}
            action={
              <Link href={COMMUNITY_PATH} className={buttonVariants({ variant: 'secondary' })}>
                {t('messages.findMembers')}
              </Link>
            }
          />
        ) : (
          <ConversationList conversations={conversations} />
        )}
      </section>
    </div>
  );
}
