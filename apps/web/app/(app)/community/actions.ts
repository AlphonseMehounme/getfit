'use server';

import { revalidatePath } from 'next/cache';
import { COMMUNITY_PATH } from '@/lib/auth/paths';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getRequestClock } from '@/server/request-clock';
import {
  hideConversation,
  type JoinResult,
  joinCommunity,
  reportMember,
  type ReportResult,
  type SayHiResult,
  sayHi,
  type SendResult,
  sendMessage,
  setMemberBlocked,
  type SimpleResult,
  updateCommunityProfile,
  type UpdateProfileResult,
} from '@/server/services/community';

// D111–D122: Community's writes. The services validate again and apply the rules (AGENTS §5.4); errors stay generic
// (AGENTS §12). Every action refreshes Community's pages so lists and chats show the change.

const refresh = () => revalidatePath(COMMUNITY_PATH, 'layout');

export async function joinCommunityAction(input: unknown): Promise<JoinResult> {
  const result = await joinCommunity(
    await createSupabaseServerClient(),
    input,
    await getRequestClock(),
  );
  if (result.ok) refresh();
  return result;
}

export async function updateCommunityProfileAction(input: unknown): Promise<UpdateProfileResult> {
  const result = await updateCommunityProfile(await createSupabaseServerClient(), input);
  if (result.ok) refresh();
  return result;
}

export async function sayHiAction(input: unknown): Promise<SayHiResult> {
  const result = await sayHi(await createSupabaseServerClient(), input);
  if (result.ok) refresh();
  return result;
}

export async function sendMessageAction(input: unknown): Promise<SendResult> {
  const result = await sendMessage(await createSupabaseServerClient(), input);
  if (result.ok) refresh();
  return result;
}

export async function hideConversationAction(input: unknown): Promise<SimpleResult> {
  const result = await hideConversation(
    await createSupabaseServerClient(),
    input,
    await getRequestClock(),
  );
  if (result.ok) refresh();
  return result;
}

export async function setMemberBlockedAction(input: unknown): Promise<SimpleResult> {
  const result = await setMemberBlocked(await createSupabaseServerClient(), input);
  if (result.ok) refresh();
  return result;
}

export async function reportMemberAction(input: unknown): Promise<ReportResult> {
  return reportMember(await createSupabaseServerClient(), input);
}
