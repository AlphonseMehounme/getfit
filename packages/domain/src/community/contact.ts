import type { Instant } from '../time/clock';
import { containsLink } from './links';
import type { MemberBand } from './directory';

// D115–D117: who can start a conversation ("Say hi") and send a message. The database enforces the same rules as its
// last line (AGENTS §12); these functions give the app the reason, so the screen can explain it.

/** D115: a new account waits this long before it can say hi. */
export const NEW_ACCOUNT_WAIT_MS = 24 * 60 * 60 * 1000;
/** D115: until the other member replies, the one who said hi can send this many messages in all. */
export const MAX_MESSAGES_BEFORE_REPLY = 3;

export interface ContactMember {
  id: string;
  band: MemberBand;
  /** D120: "Who can message me": everyone (true) or nobody (false). */
  acceptsNewConversations: boolean;
}

/**
 * - `unavailable`: the member doesn't take new conversations, or a block stands either way. One reason for both, so a
 *   blocked member is never told they were blocked (D117).
 * - `minor_protected`: an adult can't say hi to a minor first (D115).
 * - `account_too_new`: the sender's account is under 24 hours old (D115).
 * - `self`: nobody says hi to themselves.
 */
export type StartRefusal = 'self' | 'unavailable' | 'minor_protected' | 'account_too_new';

export type ContactDecision<R extends string> = { ok: true } | { ok: false; reason: R };

export function canStartConversation(input: {
  sender: ContactMember;
  recipient: ContactMember;
  blockedEitherWay: boolean;
  senderAccountCreatedAt: Instant;
  now: Instant;
}): ContactDecision<StartRefusal> {
  const { sender, recipient } = input;
  if (sender.id === recipient.id) return { ok: false, reason: 'self' };
  if (input.blockedEitherWay || !recipient.acceptsNewConversations) {
    return { ok: false, reason: 'unavailable' };
  }
  if (sender.band === 'adult' && recipient.band === 'minor') {
    return { ok: false, reason: 'minor_protected' };
  }
  if (input.now.getTime() - input.senderAccountCreatedAt.getTime() < NEW_ACCOUNT_WAIT_MS) {
    return { ok: false, reason: 'account_too_new' };
  }
  return { ok: true };
}

/** D116: a chat involves a minor when either member is one; it then carries no links and no read receipts. */
export function involvesMinor(a: MemberBand, b: MemberBand): boolean {
  return a === 'minor' || b === 'minor';
}

/**
 * - `unavailable`: a block stands either way, or the other member deleted their account (D117, D122).
 * - `awaiting_reply`: the sender said hi and has sent the most allowed before a reply (D115).
 * - `link_with_minor`: the text holds a link and the chat involves a minor (D116).
 */
export type SendRefusal = 'unavailable' | 'awaiting_reply' | 'link_with_minor';

export function canSendMessage(input: {
  body: string;
  blockedEitherWay: boolean;
  otherMemberGone: boolean;
  minorInvolved: boolean;
  /** True while the sender started the conversation and the other member hasn't replied yet. */
  awaitingReply: boolean;
  /** How many messages the sender has sent in this conversation so far. */
  sentBySender: number;
}): ContactDecision<SendRefusal> {
  if (input.blockedEitherWay || input.otherMemberGone) return { ok: false, reason: 'unavailable' };
  if (input.awaitingReply && input.sentBySender >= MAX_MESSAGES_BEFORE_REPLY) {
    return { ok: false, reason: 'awaiting_reply' };
  }
  if (input.minorInvolved && containsLink(input.body)) {
    return { ok: false, reason: 'link_with_minor' };
  }
  return { ok: true };
}
