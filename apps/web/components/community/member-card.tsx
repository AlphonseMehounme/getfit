import Link from 'next/link';
import { communityMemberPath } from '@/lib/auth/paths';
import type { PublicMember } from '@/server/services/community';
import { BadgeList } from './badge-list';
import { MemberAvatar } from './member-avatar';

// D114: a directory card: initials, display name, city, badges and the start of the bio. The whole card opens the
// member's page (≥ 48 px).
export function MemberCard({ member }: { member: PublicMember }) {
  return (
    <Link
      href={communityMemberPath(member.id)}
      className="border-border hover:bg-surface rounded-card focus-visible:outline-focus flex min-h-12 items-start gap-3 border p-4 focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      <MemberAvatar name={member.displayName} />
      <span className="flex min-w-0 flex-col gap-1">
        <span className="font-semibold break-words">{member.displayName}</span>
        {member.city ? <span className="text-muted text-sm">{member.city}</span> : null}
        <BadgeList badges={member.badges} />
        {member.bio ? <span className="text-muted line-clamp-2 text-sm">{member.bio}</span> : null}
      </span>
    </Link>
  );
}
