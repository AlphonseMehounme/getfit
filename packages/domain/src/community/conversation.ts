import type { Instant } from '../time/clock';

// D119: how a conversation shows for one member: whether it is listed, which messages they see, whether it is unread,
// and whether the other member's read state is shown (D116).

export interface MemberView {
  /** When this member deleted the conversation from their side, or null. */
  hiddenAt: Instant | null;
  /** When this member last read it, or null. */
  lastReadAt: Instant | null;
}

/** D119: a conversation deleted from my side comes back only when a newer message arrives. */
export function isConversationShown(view: MemberView, lastMessageAt: Instant | null): boolean {
  if (view.hiddenAt === null) return true;
  return lastMessageAt !== null && lastMessageAt.getTime() > view.hiddenAt.getTime();
}

/** D119: after deleting a conversation from my side, I only see messages sent after that. */
export function messagesShownTo<M extends { sentAt: Instant }>(
  view: MemberView,
  messages: readonly M[],
): M[] {
  const hiddenAt = view.hiddenAt;
  if (hiddenAt === null) return [...messages];
  return messages.filter((m) => m.sentAt.getTime() > hiddenAt.getTime());
}

/** Unread when the latest message is the other member's and came after my last read. */
export function isUnread(
  view: MemberView,
  latest: { sentAt: Instant; fromMe: boolean } | null,
): boolean {
  if (latest === null || latest.fromMe) return false;
  return view.lastReadAt === null || latest.sentAt.getTime() > view.lastReadAt.getTime();
}

/**
 * D116: "Seen" is shown under my latest message once the other member has read it, but never in a chat that involves a
 * minor (EU guidance on minors: no read receipts).
 */
export function isSeenByOther(input: {
  minorInvolved: boolean;
  myLatestSentAt: Instant | null;
  otherLastReadAt: Instant | null;
}): boolean {
  if (input.minorInvolved || input.myLatestSentAt === null || input.otherLastReadAt === null)
    return false;
  return input.otherLastReadAt.getTime() >= input.myLatestSentAt.getTime();
}
