import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { BlockMember } from '@/components/community/block-member';
import { CommunityProfileForm } from '@/components/community/profile-form';
import { Card, CardHeader } from '@/components/ui/card';
import { COMMUNITY_PATH } from '@/lib/auth/paths';
import { listBlocked } from '@/server/services/community';
import { setMemberBlockedAction, updateCommunityProfileAction } from '../actions';
import { requireMember } from '../access';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Community.settings');
  return { title: t('title') };
}

// D120: the public profile, "Show me in the member list", who can start a chat, and the blocks to undo.
export default async function CommunitySettingsPage() {
  const t = await getTranslations('Community.settings');
  const { client, access } = await requireMember();
  const blocked = (await listBlocked(client)) ?? [];
  const { me } = access;
  return (
    <div className="flex flex-col gap-6">
      <Link
        href={COMMUNITY_PATH}
        className="text-muted hover:text-foreground focus-visible:outline-focus inline-flex min-h-12 items-center gap-2 self-start font-semibold focus-visible:outline-2"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        {t('back')}
      </Link>
      <h1 className="text-3xl font-semibold tracking-tight">{t('title')}</h1>
      <Card>
        <CardHeader title={t('profile')} />
        <CommunityProfileForm
          mode="edit"
          today={access.today}
          minor={access.band === 'minor'}
          initial={{
            displayName: me.displayName,
            city: me.city ?? '',
            bio: me.bio ?? '',
            birthYear: String(me.birthYear),
            listed: me.listed,
            acceptsNewConversations: me.acceptsNewConversations,
          }}
          submit={updateCommunityProfileAction}
        />
      </Card>
      <Card>
        <CardHeader title={t('blocked')} />
        {blocked.length === 0 ? (
          <p className="text-muted">{t('noBlocked')}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {blocked.map((member) => (
              <li key={member.id} className="flex flex-wrap items-center justify-between gap-3">
                <span className="font-semibold">{member.displayName ?? t('hiddenMember')}</span>
                <BlockMember
                  memberId={member.id}
                  memberName={member.displayName ?? t('hiddenMember')}
                  blocked
                  setBlocked={setMemberBlockedAction}
                />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
