import { describe, expect, it } from 'vitest';
import {
  canSendMessage,
  canStartConversation,
  involvesMinor,
  MAX_MESSAGES_BEFORE_REPLY,
  type ContactMember,
} from './contact';

const now = new Date('2026-12-11T12:00:00Z');
const old = new Date('2026-11-01T12:00:00Z');
const adult = (id: string, accepts = true): ContactMember => ({
  id,
  band: 'adult',
  acceptsNewConversations: accepts,
});
const minor = (id: string): ContactMember => ({ id, band: 'minor', acceptsNewConversations: true });

const start = (
  sender: ContactMember,
  recipient: ContactMember,
  extra: { blockedEitherWay?: boolean; createdAt?: Date } = {},
) =>
  canStartConversation({
    sender,
    recipient,
    blockedEitherWay: extra.blockedEitherWay ?? false,
    senderAccountCreatedAt: extra.createdAt ?? old,
    now,
  });

describe('canStartConversation (D115, D117)', () => {
  it('D115: an adult can say hi to an adult who takes messages', () => {
    expect(start(adult('a'), adult('b'))).toEqual({ ok: true });
  });

  it('D115: a minor can say hi first to an adult or a minor', () => {
    expect(start(minor('m'), adult('b'))).toEqual({ ok: true });
    expect(start(minor('m'), minor('n'))).toEqual({ ok: true });
  });

  it('D115: an adult can never say hi to a minor first', () => {
    expect(start(adult('a'), minor('m'))).toEqual({ ok: false, reason: 'minor_protected' });
  });

  it('D120: a member who takes no new conversations is unavailable', () => {
    expect(start(adult('a'), adult('b', false))).toEqual({ ok: false, reason: 'unavailable' });
  });

  it('D117: a block either way gives the same "unavailable", so the blocked member is not told', () => {
    expect(start(adult('a'), adult('b'), { blockedEitherWay: true })).toEqual({
      ok: false,
      reason: 'unavailable',
    });
  });

  it('D115: an account under 24 hours old waits; at 24 hours it can say hi', () => {
    expect(start(adult('a'), adult('b'), { createdAt: new Date('2026-12-10T12:00:01Z') })).toEqual({
      ok: false,
      reason: 'account_too_new',
    });
    expect(start(adult('a'), adult('b'), { createdAt: new Date('2026-12-10T12:00:00Z') })).toEqual({
      ok: true,
    });
  });

  it('nobody says hi to themselves', () => {
    expect(start(adult('a'), adult('a'))).toEqual({ ok: false, reason: 'self' });
  });
});

describe('involvesMinor (D116)', () => {
  it('D116: true when either member is a minor', () => {
    expect(involvesMinor('adult', 'adult')).toBe(false);
    expect(involvesMinor('minor', 'adult')).toBe(true);
    expect(involvesMinor('adult', 'minor')).toBe(true);
  });
});

describe('canSendMessage (D115–D117, D122)', () => {
  const base = {
    body: 'Hi!',
    blockedEitherWay: false,
    otherMemberGone: false,
    minorInvolved: false,
    awaitingReply: false,
    sentBySender: 0,
  };

  it('sends a plain message', () => {
    expect(canSendMessage(base)).toEqual({ ok: true });
  });

  it('D115: before a reply, the member who said hi sends at most 3 messages', () => {
    expect(
      canSendMessage({ ...base, awaitingReply: true, sentBySender: MAX_MESSAGES_BEFORE_REPLY - 1 }),
    ).toEqual({ ok: true });
    expect(
      canSendMessage({ ...base, awaitingReply: true, sentBySender: MAX_MESSAGES_BEFORE_REPLY }),
    ).toEqual({ ok: false, reason: 'awaiting_reply' });
  });

  it('D115: once replied, there is no cap', () => {
    expect(canSendMessage({ ...base, sentBySender: 50 })).toEqual({ ok: true });
  });

  it('D116: no links in a chat with a minor; links are fine between adults', () => {
    const body = 'see https://example.com';
    expect(canSendMessage({ ...base, body, minorInvolved: true })).toEqual({
      ok: false,
      reason: 'link_with_minor',
    });
    expect(canSendMessage({ ...base, body })).toEqual({ ok: true });
  });

  it('D117 / D122: a block or a deleted account makes the conversation unavailable', () => {
    expect(canSendMessage({ ...base, blockedEitherWay: true })).toEqual({
      ok: false,
      reason: 'unavailable',
    });
    expect(canSendMessage({ ...base, otherMemberGone: true })).toEqual({
      ok: false,
      reason: 'unavailable',
    });
  });
});
