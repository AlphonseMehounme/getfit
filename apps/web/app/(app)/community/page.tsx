import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { CommunityTabs } from '@/components/community/community-tabs';
import { DirectoryFilters } from '@/components/community/directory-filters';
import { MemberCard } from '@/components/community/member-card';
import { CommunityProfileForm } from '@/components/community/profile-form';
import { EmptyState } from '@/components/ui/empty-state';
import { Notice } from '@/components/ui/notice';
import { redirectToLogin } from '@/lib/auth/redirect-to-login';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { directoryQuerySchema } from '@/lib/validation/community';
import { getRequestClock } from '@/server/request-clock';
import { countUnread, getCommunityAccess, listDirectory } from '@/server/services/community';
import { joinCommunityAction } from './actions';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Community');
  return { title: t('title') };
}

// D111–D114: Community's first page. Not yet a member: the join step with its one-time notice. A member: Friends, the
// directory with search and the Everyone / Coaches filter.
export default async function CommunityPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const t = await getTranslations('Community');
  const client = await createSupabaseServerClient();
  const access = await getCommunityAccess(client, await getRequestClock());
  if (access.state === 'not_signed_in') return redirectToLogin();

  if (access.state === 'under_min') {
    return (
      <div className="flex flex-col gap-6">
        <h1 className="text-3xl font-semibold tracking-tight">{t('title')}</h1>
        <Notice tone="info" title={t('underMin.title')}>
          {t('underMin.body')}
        </Notice>
      </div>
    );
  }

  if (access.state === 'not_member') {
    return (
      <div className="flex flex-col gap-6">
        <h1 className="text-3xl font-semibold tracking-tight">{t('join.title')}</h1>
        <CommunityProfileForm
          mode="join"
          today={access.today}
          initial={{
            displayName: '',
            city: '',
            bio: '',
            birthYear: access.birthYear === null ? '' : String(access.birthYear),
            listed: true,
            acceptsNewConversations: true,
          }}
          submit={joinCommunityAction}
          intro={<p className="text-muted">{t('join.intro')}</p>}
        />
      </div>
    );
  }

  const query = directoryQuerySchema.parse(await searchParams);
  const [members, unread] = await Promise.all([listDirectory(client, query), countUnread(client)]);
  const list = members ?? [];
  const empty =
    query.filter === 'coaches'
      ? { title: t('directory.noCoachesTitle'), body: t('directory.noCoachesBody') }
      : query.q
        ? { title: t('directory.noMatchTitle'), body: t('directory.noMatchBody') }
        : { title: t('directory.emptyTitle'), body: t('directory.emptyBody') };

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-semibold tracking-tight">{t('title')}</h1>
      <CommunityTabs current="friends" unread={unread} />
      <section aria-labelledby="directory-heading" className="flex flex-col gap-4">
        <h2 id="directory-heading" className="text-xl font-semibold">
          {t('directory.heading')}
        </h2>
        <DirectoryFilters query={query} />
        {list.length === 0 ? (
          <EmptyState headingLevel={3} title={empty.title} description={empty.body} />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {list.map((member) => (
              <li key={member.id}>
                <MemberCard member={member} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
