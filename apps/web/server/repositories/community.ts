import type { DbClient } from '@/server/db/client';
import type { Database } from '@/server/db/types';
import type { DirectoryFilter, ReportReason } from '@/lib/validation/community';

// Community phase 1 (D112–D122): typed data access with the user's own session, so the policies decide what each
// member can read and write (AGENTS §5.5). Refusals from the database functions come back as a fixed reason.

type Tables = Database['public']['Tables'];
export type BadgeKind = Database['public']['Enums']['badge_kind'];

export interface MemberRow {
  userId: string;
  displayName: string;
  city: string | null;
  bio: string | null;
  listed: boolean;
  acceptsNewConversations: boolean;
}

export interface OwnMembership extends MemberRow {
  birthYear: number;
}

const MEMBER_COLUMNS = 'user_id, display_name, city, bio, listed, accepts_new_conversations';

const toMember = (
  row: Pick<
    Tables['community_members']['Row'],
    'user_id' | 'display_name' | 'city' | 'bio' | 'listed' | 'accepts_new_conversations'
  >,
): MemberRow => ({
  userId: row.user_id,
  displayName: row.display_name,
  city: row.city,
  bio: row.bio,
  listed: row.listed,
  acceptsNewConversations: row.accepts_new_conversations,
});

const fail = (what: string, error: { code?: string } | null): never => {
  throw new Error(`community ${what}: ${error?.code ?? 'unknown'}`);
};

/** The reason a community function refused, from its fixed message (`community: <reason>`), or null. */
export function refusalOf(error: { code?: string; message?: string } | null): string | null {
  if (error?.code !== 'P0001') return null;
  const match = /^community: ([a-z_]+)$/.exec(error.message ?? '');
  return match ? match[1]! : null;
}

/** The facts the join step needs: the profile's birth year (to pre-fill), its time zone and the account's age. */
export async function readProfileFacts(client: DbClient, userId: string) {
  const { data, error } = await client
    .from('profiles')
    .select('birth_year, timezone, created_at')
    .eq('id', userId)
    .maybeSingle();
  if (error) fail('profile', error);
  return data
    ? { birthYear: data.birth_year, timeZone: data.timezone, createdAt: new Date(data.created_at) }
    : null;
}

export async function readOwnMembership(
  client: DbClient,
  userId: string,
): Promise<OwnMembership | null> {
  const [member, age] = await Promise.all([
    client.from('community_members').select(MEMBER_COLUMNS).eq('user_id', userId).maybeSingle(),
    client.from('community_ages').select('birth_year').eq('user_id', userId).maybeSingle(),
  ]);
  if (member.error) fail('membership', member.error);
  if (age.error) fail('age', age.error);
  if (!member.data || !age.data) return null;
  return { ...toMember(member.data), birthYear: age.data.birth_year };
}

export async function insertMembership(
  client: DbClient,
  input: Omit<OwnMembership, 'userId'>,
): Promise<void> {
  const { error } = await client.rpc('join_community', {
    p_display_name: input.displayName,
    p_city: input.city as string,
    p_bio: input.bio as string,
    p_birth_year: input.birthYear,
    p_listed: input.listed,
    p_accepts_new_conversations: input.acceptsNewConversations,
  });
  if (error) fail('join', error);
}

export async function updateMembership(
  client: DbClient,
  userId: string,
  input: Omit<MemberRow, 'userId'>,
): Promise<void> {
  const { error } = await client
    .from('community_members')
    .update({
      display_name: input.displayName,
      city: input.city,
      bio: input.bio,
      listed: input.listed,
      accepts_new_conversations: input.acceptsNewConversations,
    })
    .eq('user_id', userId);
  if (error) fail('update', error);
}

/** Badges of the given members, by member. */
export async function readBadges(
  client: DbClient,
  userIds: readonly string[],
): Promise<Map<string, BadgeKind[]>> {
  const badges = new Map<string, BadgeKind[]>();
  if (userIds.length === 0) return badges;
  const { data, error } = await client
    .from('badges')
    .select('user_id, kind')
    .in('user_id', [...userIds])
    .order('kind');
  if (error) fail('badges', error);
  for (const row of data ?? [])
    badges.set(row.user_id, [...(badges.get(row.user_id) ?? []), row.kind]);
  return badges;
}

/** `%` and `_` are wildcards in `ilike`; a search for them means the characters themselves. */
const escapeLike = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);

export const DIRECTORY_LIMIT = 100;

/**
 * D113: the listed members this member may see (the policy decides), except themselves, by name. "Coaches" keeps those
 * with a Coach badge.
 */
export async function readDirectory(
  client: DbClient,
  userId: string,
  query: { q: string; filter: DirectoryFilter },
): Promise<MemberRow[]> {
  let request = client
    .from('community_members')
    .select(MEMBER_COLUMNS)
    .eq('listed', true)
    .neq('user_id', userId);
  if (query.q) request = request.ilike('display_name', `%${escapeLike(query.q)}%`);
  if (query.filter === 'coaches') {
    const { data, error } = await client.from('badges').select('user_id').eq('kind', 'coach');
    if (error) fail('coaches', error);
    request = request.in(
      'user_id',
      (data ?? []).map((row) => row.user_id),
    );
  }
  const { data, error } = await request.order('display_name').limit(DIRECTORY_LIMIT);
  if (error) fail('directory', error);
  return (data ?? []).map(toMember);
}

/** One member, if the policies let this member see them (listed and visible, or a conversation partner). */
export async function readMember(client: DbClient, memberId: string): Promise<MemberRow | null> {
  const { data, error } = await client
    .from('community_members')
    .select(MEMBER_COLUMNS)
    .eq('user_id', memberId)
    .maybeSingle();
  if (error) fail('member', error);
  return data ? toMember(data) : null;
}

export async function readMembers(
  client: DbClient,
  memberIds: readonly string[],
): Promise<Map<string, MemberRow>> {
  const members = new Map<string, MemberRow>();
  if (memberIds.length === 0) return members;
  const { data, error } = await client
    .from('community_members')
    .select(MEMBER_COLUMNS)
    .in('user_id', [...memberIds]);
  if (error) fail('members', error);
  for (const row of data ?? []) members.set(row.user_id, toMember(row));
  return members;
}

/** D117: the members this member blocked (only the blocker can read their blocks). */
export async function readBlockedIds(client: DbClient): Promise<Set<string>> {
  const { data, error } = await client.from('blocks').select('blocked_id');
  if (error) fail('blocks', error);
  return new Set((data ?? []).map((row) => row.blocked_id));
}

export async function setBlocked(
  client: DbClient,
  userId: string,
  memberId: string,
  blocked: boolean,
): Promise<void> {
  const { error } = blocked
    ? await client
        .from('blocks')
        .upsert(
          { blocker_id: userId, blocked_id: memberId },
          { onConflict: 'blocker_id,blocked_id', ignoreDuplicates: true },
        )
    : await client.from('blocks').delete().eq('blocker_id', userId).eq('blocked_id', memberId);
  if (error) fail('block', error);
}

export interface ConversationRow {
  id: string;
  initiatorId: string | null;
  recipientId: string | null;
  createdAt: Date;
  lastMessageAt: Date | null;
  lastMessageSenderId: string | null;
  repliedAt: Date | null;
}

export interface MembershipState {
  userId: string;
  lastReadAt: Date | null;
  hiddenAt: Date | null;
}

export interface MessageRow {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  sentAt: Date;
}

const date = (value: string | null) => (value === null ? null : new Date(value));

const toConversation = (row: Tables['conversations']['Row']): ConversationRow => ({
  id: row.id,
  initiatorId: row.initiator_id,
  recipientId: row.recipient_id,
  createdAt: new Date(row.created_at),
  lastMessageAt: date(row.last_message_at),
  lastMessageSenderId: row.last_message_sender_id,
  repliedAt: date(row.replied_at),
});

const toMessage = (row: Tables['messages']['Row']): MessageRow => ({
  id: row.id,
  conversationId: row.conversation_id,
  senderId: row.sender_id,
  body: row.body,
  sentAt: new Date(row.sent_at),
});

export const CONVERSATION_LIMIT = 100;

/** This member's conversations, newest first. */
export async function readConversations(client: DbClient): Promise<ConversationRow[]> {
  const { data, error } = await client
    .from('conversations')
    .select('*')
    .order('last_message_at', { ascending: false, nullsFirst: false })
    .limit(CONVERSATION_LIMIT);
  if (error) fail('conversations', error);
  return (data ?? []).map(toConversation);
}

export async function readConversation(
  client: DbClient,
  conversationId: string,
): Promise<ConversationRow | null> {
  const { data, error } = await client
    .from('conversations')
    .select('*')
    .eq('id', conversationId)
    .maybeSingle();
  if (error) fail('conversation', error);
  return data ? toConversation(data) : null;
}

/** The conversation with this member, if any (one per pair). */
export async function readConversationWith(
  client: DbClient,
  userId: string,
  memberId: string,
): Promise<string | null> {
  const { data, error } = await client
    .from('conversations')
    .select('id')
    .or(
      `and(initiator_id.eq.${userId},recipient_id.eq.${memberId}),and(initiator_id.eq.${memberId},recipient_id.eq.${userId})`,
    )
    .maybeSingle();
  if (error) fail('conversation with', error);
  return data?.id ?? null;
}

/** Both members' read and hidden times for the given conversations. */
export async function readMembershipStates(
  client: DbClient,
  conversationIds: readonly string[],
): Promise<Map<string, MembershipState[]>> {
  const states = new Map<string, MembershipState[]>();
  if (conversationIds.length === 0) return states;
  const { data, error } = await client
    .from('conversation_members')
    .select('conversation_id, user_id, last_read_at, hidden_at')
    .in('conversation_id', [...conversationIds]);
  if (error) fail('states', error);
  for (const row of data ?? []) {
    states.set(row.conversation_id, [
      ...(states.get(row.conversation_id) ?? []),
      { userId: row.user_id, lastReadAt: date(row.last_read_at), hiddenAt: date(row.hidden_at) },
    ]);
  }
  return states;
}

export async function readLatestMessages(
  client: DbClient,
  conversationIds: readonly string[],
): Promise<Map<string, MessageRow>> {
  const latest = new Map<string, MessageRow>();
  if (conversationIds.length === 0) return latest;
  const { data, error } = await client.rpc('latest_messages', {
    p_conversation_ids: [...conversationIds],
  });
  if (error) fail('latest', error);
  for (const row of data ?? []) latest.set(row.conversation_id, toMessage(row));
  return latest;
}

export const MESSAGE_LIMIT = 200;

/** The latest messages of a conversation, oldest first. */
export async function readMessages(
  client: DbClient,
  conversationId: string,
): Promise<MessageRow[]> {
  const { data, error } = await client
    .from('messages')
    .select('*')
    .eq('conversation_id', conversationId)
    .order('sent_at', { ascending: false })
    .limit(MESSAGE_LIMIT);
  if (error) fail('messages', error);
  return (data ?? []).map(toMessage).reverse();
}

export async function readSafeguarded(client: DbClient, conversationId: string): Promise<boolean> {
  const { data, error } = await client.rpc('conversation_safeguarded', {
    p_conversation_id: conversationId,
  });
  if (error) fail('safeguarded', error);
  return data === true;
}

export async function updateOwnState(
  client: DbClient,
  conversationId: string,
  userId: string,
  change: { last_read_at?: string; hidden_at?: string },
): Promise<void> {
  const { error } = await client
    .from('conversation_members')
    .update(change)
    .eq('conversation_id', conversationId)
    .eq('user_id', userId);
  if (error) fail('state', error);
}

/** D115: starts a conversation with its first message. Returns the refusal reason, or null when started. */
export async function startConversation(
  client: DbClient,
  input: { conversationId: string; recipientId: string; messageId: string; body: string },
): Promise<string | null> {
  const { error } = await client.rpc('start_conversation', {
    p_conversation_id: input.conversationId,
    p_recipient_id: input.recipientId,
    p_message_id: input.messageId,
    p_body: input.body,
  });
  if (!error) return null;
  return refusalOf(error) ?? fail('start', error);
}

/** D115–D117: sends a message. Returns the refusal reason, or null when sent. */
export async function sendMessage(
  client: DbClient,
  input: { conversationId: string; messageId: string; body: string },
): Promise<string | null> {
  const { error } = await client.rpc('send_message', {
    p_message_id: input.messageId,
    p_conversation_id: input.conversationId,
    p_body: input.body,
  });
  if (!error) return null;
  return refusalOf(error) ?? fail('send', error);
}

/** D118: a report. A retry with the same ID changes nothing. */
export async function insertReport(
  client: DbClient,
  row: {
    id: string;
    reporterId: string;
    memberId: string;
    messageId: string | null;
    reason: ReportReason;
    note: string | null;
  },
): Promise<boolean> {
  const { error } = await client.from('reports').upsert(
    {
      id: row.id,
      reporter_id: row.reporterId,
      reported_user_id: row.memberId,
      message_id: row.messageId,
      reason: row.reason,
      note: row.note,
    },
    { onConflict: 'id', ignoreDuplicates: true },
  );
  // A message the reporter can't read is refused by the database (42501): the report is invalid, not a failure.
  if (error?.code === '42501') return false;
  if (error) fail('report', error);
  return true;
}
