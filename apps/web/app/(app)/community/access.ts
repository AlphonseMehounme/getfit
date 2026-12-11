import { redirect } from 'next/navigation';
import { COMMUNITY_PATH } from '@/lib/auth/paths';
import { redirectToLogin } from '@/lib/auth/redirect-to-login';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getRequestClock } from '@/server/request-clock';
import { getCommunityAccess } from '@/server/services/community';

// Pages render in parallel with their layout, so each Community page checks the session itself. A page inside
// Community needs a member: anyone else goes to /community, which shows the join step (D113).
export async function requireMember() {
  const client = await createSupabaseServerClient();
  const clock = await getRequestClock();
  const access = await getCommunityAccess(client, clock);
  if (access.state === 'not_signed_in') return redirectToLogin();
  if (access.state !== 'member') redirect(COMMUNITY_PATH);
  return { client, clock, access };
}
