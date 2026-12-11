import {
  ageBand,
  type AgeBand,
  type Clock,
  isConversationShown,
  isSeenByOther,
  isUnread,
  type LocalDate,
  localDateAt,
  MAX_MESSAGES_BEFORE_REPLY,
  messagesShownTo,
  NEW_ACCOUNT_WAIT_MS,
  type SendRefusal,
  type StartRefusal,
} from '@getfit/domain';
import { type Track, track } from '@/lib/observability/analytics';
import {
  blockSchema,
  conversationIdSchema,
  type DirectoryQuery,
  joinCommunitySchema,
  publicProfileSchema,
  reportSchema,
  sayHiSchema,
  sendMessageSchema,
} from '@/lib/validation/community';
import type { DbClient } from '@/server/db/client';
import { checkRateLimit, RATE_LIMITS } from '@/server/rate-limit';
import {
  type BadgeKind,
  type MemberRow,
  type MessageRow,
  type OwnMembership,
  insertMembership,
  insertReport,
  readBadges,
  readBlockedIds,
  readConversation,
  readConversations,
  readConversationWith,
  readDirectory,
  readLatestMessages,
  readMember,
  readMembers,
  readMembershipStates,
  readMessages,
  readOwnMembership,
  readProfileFacts,
  readSafeguarded,
  sendMessage as sendMessageRow,
  setBlocked,
  startConversation,
  updateMembership,
  updateOwnState,
} from '@/server/repositories/community';
import { getCurrentUser } from './auth';

// Community phase 1 · Friends (D111–D122): joining, the directory, "Say hi", chat, blocks and reports. Every input is
// validated again here (AGENTS §5.4); the domain gives the rules, and the database applies them again as their last
// line. Names and message text never go to logs, Sentry or analytics (AGENTS §12): events carry IDs only.

type NotSignedIn = { ok: false; error: 'not_signed_in' };
const NOT_SIGNED_IN: NotSignedIn = { ok: false, error: 'not_signed_in' };

export interface PublicMember {
  id: string;
  displayName: string;
  city: string | null;
  bio: string | null;
  badges: BadgeKind[];
}

const toPublic = (member: MemberRow, badges: Map<string, BadgeKind[]>): PublicMember => ({
  id: member.userId,
  displayName: member.displayName,
  city: member.city,
  bio: member.bio,
  badges: badges.get(member.userId) ?? [],
});

// ---------------------------------------------------------------------------
// Joining and the member's own profile (D112–D114, D120)
// ---------------------------------------------------------------------------

export type CommunityAccess =
  | { state: 'not_signed_in' }
  /** D112: certainly under 15 this year (D106). */
  | { state: 'under_min' }
  | {
      state: 'not_member';
      /** Pre-fills the join step from Profile, when known. */
      birthYear: number | null;
      /** The user's local date, for the age band while they type a birth year (D112). */
      today: LocalDate;
    }
  | { state: 'member'; me: OwnMembership; band: Exclude<AgeBand, 'under_min'>; today: LocalDate };

/** Where this user stands with Community, for the Community pages. */
export async function getCommunityAccess(client: DbClient, clock: Clock): Promise<CommunityAccess> {
  const user = await getCurrentUser(client);
  if (!user) return { state: 'not_signed_in' };
  const [facts, me] = await Promise.all([
    readProfileFacts(client, user.id),
    readOwnMembership(client, user.id),
  ]);
  if (!facts) return { state: 'not_signed_in' };
  const today = localDateAt(clock.now(), facts.timeZone);
  if (me) {
    const band = ageBand(me.birthYear, today);
    // A member's band only grows older, so `under_min` can't come back once joined.
    return { state: 'member', me, band: band === 'under_min' ? 'minor' : band, today };
  }
  if (facts.birthYear !== null && ageBand(facts.birthYear, today) === 'under_min') {
    return { state: 'under_min' };
  }
  return { state: 'not_member', birthYear: facts.birthYear, today };
}

export type JoinResult =
  | { ok: true }
  | NotSignedIn
  | { ok: false; error: 'invalid_input' | 'too_young' | 'already_member' };

/** D112 / D113: joins Community after the one-time notice. */
export async function joinCommunity(
  client: DbClient,
  input: unknown,
  clock: Clock,
  trackEvent: Track = track,
): Promise<JoinResult> {
  const parsed = joinCommunitySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid_input' };
  const user = await getCurrentUser(client);
  if (!user) return NOT_SIGNED_IN;
  const facts = await readProfileFacts(client, user.id);
  if (!facts) return NOT_SIGNED_IN;
  if (ageBand(parsed.data.birthYear, localDateAt(clock.now(), facts.timeZone)) === 'under_min') {
    return { ok: false, error: 'too_young' };
  }
  if (await readOwnMembership(client, user.id)) return { ok: false, error: 'already_member' };
  await insertMembership(client, parsed.data);
  await trackEvent(
    { name: 'community_joined', properties: { listed: parsed.data.listed } },
    user.id,
  );
  return { ok: true };
}

export type UpdateProfileResult =
  { ok: true } | NotSignedIn | { ok: false; error: 'invalid_input' | 'not_member' };

/** D113 / D114 / D120: edits the public profile, the directory choice and who can message. */
export async function updateCommunityProfile(
  client: DbClient,
  input: unknown,
): Promise<UpdateProfileResult> {
  const parsed = publicProfileSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid_input' };
  const user = await getCurrentUser(client);
  if (!user) return NOT_SIGNED_IN;
  if (!(await readOwnMembership(client, user.id))) return { ok: false, error: 'not_member' };
  await updateMembership(client, user.id, parsed.data);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// The directory and member pages (D113, D114, D117)
// ---------------------------------------------------------------------------

/** D113: the members this member may see, by name, with the Everyone / Coaches filter. */
export async function listDirectory(
  client: DbClient,
  query: DirectoryQuery,
): Promise<PublicMember[] | null> {
  const user = await getCurrentUser(client);
  if (!user) return null;
  // D117: the policies let a blocker see whom they blocked (to unblock them); the directory leaves them out.
  const [found, blocked] = await Promise.all([
    readDirectory(client, user.id, query),
    readBlockedIds(client),
  ]);
  const members = found.filter((member) => !blocked.has(member.userId));
  const badges = await readBadges(
    client,
    members.map((m) => m.userId),
  );
  return members.map((member) => toPublic(member, badges));
}

export interface MemberPage {
  member: PublicMember;
  /** The conversation with them, if any. */
  conversationId: string | null;
  blockedByMe: boolean;
  /** D120: they take no new conversations. */
  acceptsNewConversations: boolean;
  /** D115: this account is under 24 hours old, so it can't say hi yet; when it can. */
  canSayHiFrom: Date | null;
}

/** One member's page, if this member may see them (null otherwise, as if they didn't exist). */
export async function getMemberPage(
  client: DbClient,
  memberId: string,
  clock: Clock,
): Promise<MemberPage | null> {
  const user = await getCurrentUser(client);
  if (!user || !conversationIdSchema.safeParse({ conversationId: memberId }).success) return null;
  if (memberId === user.id) return null;
  const [member, facts] = await Promise.all([
    readMember(client, memberId),
    readProfileFacts(client, user.id),
  ]);
  if (!member || !facts) return null;
  const [badges, blocked, conversationId] = await Promise.all([
    readBadges(client, [member.userId]),
    readBlockedIds(client),
    readConversationWith(client, user.id, member.userId),
  ]);
  const opensAt = facts.createdAt.getTime() + NEW_ACCOUNT_WAIT_MS;
  return {
    member: toPublic(member, badges),
    conversationId,
    blockedByMe: blocked.has(member.userId),
    acceptsNewConversations: member.acceptsNewConversations,
    canSayHiFrom: clock.now().getTime() < opensAt ? new Date(opensAt) : null,
  };
}

export interface BlockedMember {
  id: string;
  displayName: string | null;
}

/** D117: the members I blocked, for Community settings. */
export async function listBlocked(client: DbClient): Promise<BlockedMember[] | null> {
  const user = await getCurrentUser(client);
  if (!user) return null;
  const ids = [...(await readBlockedIds(client))];
  const members = await readMembers(client, ids);
  return ids.map((id) => ({ id, displayName: members.get(id)?.displayName ?? null }));
}

// ---------------------------------------------------------------------------
// Say hi and chat (D115, D116, D119)
// ---------------------------------------------------------------------------

export type SayHiError =
  'invalid_input' | 'rate_limited' | 'not_member' | 'exists' | 'link_with_minor' | StartRefusal;

export type SayHiResult =
  { ok: true; conversationId: string } | NotSignedIn | { ok: false; error: SayHiError };

const START_REFUSALS = new Set<string>([
  'self',
  'unavailable',
  'minor_protected',
  'account_too_new',
  'exists',
  'not_member',
  'link_with_minor',
]);

/** D115: "Say hi" opens a conversation with a first message; the other member replies or not. */
export async function sayHi(
  client: DbClient,
  input: unknown,
  trackEvent: Track = track,
): Promise<SayHiResult> {
  const parsed = sayHiSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid_input' };
  const user = await getCurrentUser(client);
  if (!user) return NOT_SIGNED_IN;
  const allowed = await checkRateLimit(
    client,
    [{ scope: 'community-hi', subject: user.id }],
    RATE_LIMITS.communityHi,
  );
  if (!allowed) return { ok: false, error: 'rate_limited' };
  const refusal = await startConversation(client, parsed.data);
  if (refusal !== null) {
    return {
      ok: false,
      error: (START_REFUSALS.has(refusal) ? refusal : 'unavailable') as SayHiError,
    };
  }
  await trackEvent(
    { name: 'hi_sent', properties: { conversation_id: parsed.data.conversationId } },
    user.id,
  );
  return { ok: true, conversationId: parsed.data.conversationId };
}

export type SendResult =
  | { ok: true }
  | NotSignedIn
  | { ok: false; error: 'invalid_input' | 'rate_limited' | 'not_found' | SendRefusal };

const SEND_REFUSALS = new Set<string>(['unavailable', 'awaiting_reply', 'link_with_minor']);

/** D115–D117: sends a message in a conversation this member is in. */
export async function sendMessage(
  client: DbClient,
  input: unknown,
  trackEvent: Track = track,
): Promise<SendResult> {
  const parsed = sendMessageSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid_input' };
  const user = await getCurrentUser(client);
  if (!user) return NOT_SIGNED_IN;
  const allowed = await checkRateLimit(
    client,
    [{ scope: 'community-message', subject: user.id }],
    RATE_LIMITS.communityMessage,
  );
  if (!allowed) return { ok: false, error: 'rate_limited' };
  const before = await readConversation(client, parsed.data.conversationId);
  const refusal = await sendMessageRow(client, parsed.data);
  if (refusal !== null) {
    return {
      ok: false,
      error: SEND_REFUSALS.has(refusal) ? (refusal as SendRefusal) : 'not_found',
    };
  }
  // D115: the first reply "accepts" the chat; sent once, with the conversation's ID only.
  if (before && before.repliedAt === null && before.recipientId === user.id) {
    await trackEvent(
      { name: 'chat_accepted', properties: { conversation_id: before.id } },
      user.id,
    );
  }
  return { ok: true };
}

export interface ConversationSummary {
  id: string;
  /** Null when the other member deleted their account (D122). */
  other: { id: string; displayName: string } | null;
  lastMessageAt: Date | null;
  /** The latest message's text, shortened by the screen. */
  preview: string | null;
  previewFromMe: boolean;
  unread: boolean;
  /** D115: I said hi and they haven't replied. */
  awaitingReply: boolean;
  /** D115: they said hi and I haven't replied: a new chat request. */
  isRequest: boolean;
}

/** D119: my conversations, newest first, without those I deleted from my side (until a newer message). */
export async function listConversations(client: DbClient): Promise<ConversationSummary[] | null> {
  const user = await getCurrentUser(client);
  if (!user) return null;
  const conversations = await readConversations(client);
  const ids = conversations.map((c) => c.id);
  const otherIds = conversations
    .map((c) => (c.initiatorId === user.id ? c.recipientId : c.initiatorId))
    .filter((id): id is string => id !== null);
  const [states, latest, members] = await Promise.all([
    readMembershipStates(client, ids),
    readLatestMessages(client, ids),
    readMembers(client, otherIds),
  ]);
  const summaries: ConversationSummary[] = [];
  for (const conversation of conversations) {
    const mine = states.get(conversation.id)?.find((s) => s.userId === user.id);
    const view = { hiddenAt: mine?.hiddenAt ?? null, lastReadAt: mine?.lastReadAt ?? null };
    if (!isConversationShown(view, conversation.lastMessageAt)) continue;
    const otherId =
      conversation.initiatorId === user.id ? conversation.recipientId : conversation.initiatorId;
    const other = otherId ? members.get(otherId) : undefined;
    const last = latest.get(conversation.id) ?? null;
    const iStarted = conversation.initiatorId === user.id;
    summaries.push({
      id: conversation.id,
      other: other ? { id: other.userId, displayName: other.displayName } : null,
      lastMessageAt: conversation.lastMessageAt,
      preview: last?.body ?? null,
      previewFromMe: last?.senderId === user.id,
      unread: isUnread(
        view,
        last ? { sentAt: last.sentAt, fromMe: last.senderId === user.id } : null,
      ),
      awaitingReply: iStarted && conversation.repliedAt === null,
      isRequest: !iStarted && conversation.repliedAt === null,
    });
  }
  return summaries;
}

/** The number of conversations with something unread, for the Community tab. */
export async function countUnread(client: DbClient): Promise<number> {
  const conversations = await listConversations(client);
  return (conversations ?? []).filter((c) => c.unread).length;
}

export interface ConversationView {
  id: string;
  other: { id: string; displayName: string } | null;
  messages: (Pick<MessageRow, 'id' | 'body' | 'sentAt'> & { fromMe: boolean })[];
  /** D116: a chat with a minor: no links, no read receipts. */
  safeguarded: boolean;
  /** D116: "Seen" under my latest message. */
  seen: boolean;
  /** D115: I said hi, they haven't replied, and I've sent the most allowed. */
  waitingForReply: boolean;
  /** I can still send: the other member is here and not blocked by me (their blocks stay unseen, D117). */
  blockedByMe: boolean;
  otherGone: boolean;
  isRequest: boolean;
}

/** One conversation for me, marked read up to now. Null if I'm not in it. */
export async function openConversation(
  client: DbClient,
  conversationId: string,
  clock: Clock,
): Promise<ConversationView | null> {
  if (!conversationIdSchema.safeParse({ conversationId }).success) return null;
  const user = await getCurrentUser(client);
  if (!user) return null;
  const conversation = await readConversation(client, conversationId);
  if (!conversation) return null;
  const otherId =
    conversation.initiatorId === user.id ? conversation.recipientId : conversation.initiatorId;
  const [states, messages, safeguarded, members, blocked] = await Promise.all([
    readMembershipStates(client, [conversation.id]),
    readMessages(client, conversation.id),
    readSafeguarded(client, conversation.id),
    readMembers(client, otherId ? [otherId] : []),
    readBlockedIds(client),
  ]);
  const all = states.get(conversation.id) ?? [];
  const mine = all.find((s) => s.userId === user.id);
  const theirs = all.find((s) => s.userId !== user.id);
  const view = { hiddenAt: mine?.hiddenAt ?? null, lastReadAt: mine?.lastReadAt ?? null };
  const shown = messagesShownTo(view, messages);
  const mySent = messages.filter((m) => m.senderId === user.id);
  const myLatest = mySent.at(-1)?.sentAt ?? null;
  const other = otherId ? members.get(otherId) : undefined;
  const iStarted = conversation.initiatorId === user.id;
  await updateOwnState(client, conversation.id, user.id, {
    last_read_at: clock.now().toISOString(),
  });
  return {
    id: conversation.id,
    other: other ? { id: other.userId, displayName: other.displayName } : null,
    messages: shown.map((m) => ({
      id: m.id,
      body: m.body,
      sentAt: m.sentAt,
      fromMe: m.senderId === user.id,
    })),
    safeguarded,
    seen: isSeenByOther({
      minorInvolved: safeguarded,
      myLatestSentAt: myLatest,
      otherLastReadAt: theirs?.lastReadAt ?? null,
    }),
    waitingForReply:
      iStarted && conversation.repliedAt === null && mySent.length >= MAX_MESSAGES_BEFORE_REPLY,
    blockedByMe: otherId !== null && blocked.has(otherId),
    otherGone: otherId === null,
    isRequest: !iStarted && conversation.repliedAt === null,
  };
}

export type SimpleResult = { ok: true } | NotSignedIn | { ok: false; error: 'invalid_input' };

/** D119: deletes the conversation from my side; it comes back if a newer message arrives. */
export async function hideConversation(
  client: DbClient,
  input: unknown,
  clock: Clock,
): Promise<SimpleResult> {
  const parsed = conversationIdSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid_input' };
  const user = await getCurrentUser(client);
  if (!user) return NOT_SIGNED_IN;
  await updateOwnState(client, parsed.data.conversationId, user.id, {
    hidden_at: clock.now().toISOString(),
  });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Blocks and reports (D117, D118)
// ---------------------------------------------------------------------------

/** D117: blocks or unblocks a member. The blocked member is not told. */
export async function setMemberBlocked(client: DbClient, input: unknown): Promise<SimpleResult> {
  const parsed = blockSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid_input' };
  const user = await getCurrentUser(client);
  if (!user) return NOT_SIGNED_IN;
  if (parsed.data.memberId === user.id) return { ok: false, error: 'invalid_input' };
  await setBlocked(client, user.id, parsed.data.memberId, parsed.data.blocked);
  return { ok: true };
}

export type ReportResult =
  { ok: true } | NotSignedIn | { ok: false; error: 'invalid_input' | 'rate_limited' };

/** D118: reports a member, or one of their messages. Admins handle reports from phase 2. */
export async function reportMember(
  client: DbClient,
  input: unknown,
  trackEvent: Track = track,
): Promise<ReportResult> {
  const parsed = reportSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid_input' };
  const user = await getCurrentUser(client);
  if (!user) return NOT_SIGNED_IN;
  if (parsed.data.memberId === user.id) return { ok: false, error: 'invalid_input' };
  const allowed = await checkRateLimit(
    client,
    [{ scope: 'community-report', subject: user.id }],
    RATE_LIMITS.communityReport,
  );
  if (!allowed) return { ok: false, error: 'rate_limited' };
  const saved = await insertReport(client, { ...parsed.data, reporterId: user.id });
  if (!saved) return { ok: false, error: 'invalid_input' };
  await trackEvent(
    {
      name: 'community_report_filed',
      properties: { report_id: parsed.data.id, reason: parsed.data.reason },
    },
    user.id,
  );
  return { ok: true };
}

export type { BadgeKind };
