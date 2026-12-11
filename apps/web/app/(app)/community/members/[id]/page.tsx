import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getFormatter, getTranslations } from 'next-intl/server';
import { BadgeList } from '@/components/community/badge-list';
import { BlockMember } from '@/components/community/block-member';
import { MemberAvatar } from '@/components/community/member-avatar';
import { ReportMember } from '@/components/community/report-member';
import { SayHi } from '@/components/community/say-hi';
import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Notice } from '@/components/ui/notice';
import { COMMUNITY_PATH, conversationPath } from '@/lib/auth/paths';
import { getMemberPage } from '@/server/services/community';
import { reportMemberAction, sayHiAction, setMemberBlockedAction } from '../../actions';
import { requireMember } from '../../access';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Community');
  return { title: t('title') };
}

// D114–D118: a member's public profile, with Say hi (or the open chat), Block and Report. A member this member can't
// see is "not found", so the page never confirms that a hidden or blocking member exists.
export default async function MemberPage({ params }: { params: Promise<{ id: string }> }) {
  const t = await getTranslations('Community.member');
  const format = await getFormatter();
  const { client, clock } = await requireMember();
  const page = await getMemberPage(client, (await params).id, clock);
  if (!page) notFound();
  const { member } = page;

  let contact: React.ReactNode;
  if (page.blockedByMe) {
    contact = (
      <Notice tone="info" title={t('youBlocked', { name: member.displayName })}>
        {null}
      </Notice>
    );
  } else if (page.conversationId) {
    contact = (
      <Link href={conversationPath(page.conversationId)} className={buttonVariants()}>
        {t('openChat')}
      </Link>
    );
  } else if (page.canSayHiFrom) {
    contact = (
      <Notice tone="info" title={t('errors.account_too_new')}>
        {t('waitUntil', {
          time: format.dateTime(page.canSayHiFrom, { dateStyle: 'medium', timeStyle: 'short' }),
        })}
      </Notice>
    );
  } else if (!page.acceptsNewConversations) {
    contact = (
      <Notice tone="info" title={t('notAccepting', { name: member.displayName })}>
        {null}
      </Notice>
    );
  } else {
    contact = (
      <SayHi recipientId={member.id} recipientName={member.displayName} sayHi={sayHiAction} />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <Link
        href={COMMUNITY_PATH}
        className="text-muted hover:text-foreground focus-visible:outline-focus inline-flex min-h-12 items-center gap-2 self-start font-semibold focus-visible:outline-2"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        {t('back')}
      </Link>
      <Card className="flex flex-col gap-4">
        <div className="flex items-center gap-4">
          <MemberAvatar name={member.displayName} size="lg" />
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="text-2xl font-semibold tracking-tight break-words">
              {member.displayName}
            </h1>
            {member.city ? <p className="text-muted">{member.city}</p> : null}
          </div>
        </div>
        <BadgeList badges={member.badges} />
        {member.bio ? <p className="whitespace-pre-wrap">{member.bio}</p> : null}
      </Card>
      {contact}
      <div className="flex flex-wrap gap-3">
        <BlockMember
          memberId={member.id}
          memberName={member.displayName}
          blocked={page.blockedByMe}
          setBlocked={setMemberBlockedAction}
        />
        <ReportMember
          memberId={member.id}
          memberName={member.displayName}
          report={reportMemberAction}
        />
      </div>
    </div>
  );
}
