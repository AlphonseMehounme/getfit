import { describe, expect, it } from 'vitest';
import { isConversationShown, isSeenByOther, isUnread, messagesShownTo } from './conversation';

const at = (time: string) => new Date(`2026-12-11T${time}Z`);
const open = { hiddenAt: null, lastReadAt: null };

describe('isConversationShown (D119)', () => {
  it('D119: shown while not deleted from my side', () => {
    expect(isConversationShown(open, null)).toBe(true);
  });

  it('D119: deleted from my side, it stays hidden until a newer message arrives', () => {
    const hidden = { hiddenAt: at('10:00:00'), lastReadAt: null };
    expect(isConversationShown(hidden, null)).toBe(false);
    expect(isConversationShown(hidden, at('10:00:00'))).toBe(false);
    expect(isConversationShown(hidden, at('10:00:01'))).toBe(true);
  });
});

describe('messagesShownTo (D119)', () => {
  const messages = [{ sentAt: at('09:00:00') }, { sentAt: at('11:00:00') }];

  it('D119: shows every message when not deleted', () => {
    expect(messagesShownTo(open, messages)).toEqual(messages);
  });

  it('D119: after deleting, only newer messages are shown', () => {
    expect(messagesShownTo({ hiddenAt: at('10:00:00'), lastReadAt: null }, messages)).toEqual([
      messages[1],
    ]);
  });
});

describe('isUnread', () => {
  it('nothing to read, or my own latest message, is not unread', () => {
    expect(isUnread(open, null)).toBe(false);
    expect(isUnread(open, { sentAt: at('10:00:00'), fromMe: true })).toBe(false);
  });

  it('the other member’s message after my last read is unread', () => {
    const latest = { sentAt: at('10:00:00'), fromMe: false };
    expect(isUnread(open, latest)).toBe(true);
    expect(isUnread({ hiddenAt: null, lastReadAt: at('09:00:00') }, latest)).toBe(true);
    expect(isUnread({ hiddenAt: null, lastReadAt: at('10:00:00') }, latest)).toBe(false);
  });
});

describe('isSeenByOther (D116)', () => {
  it('D116: "Seen" once the other member read my latest message', () => {
    expect(
      isSeenByOther({
        minorInvolved: false,
        myLatestSentAt: at('10:00:00'),
        otherLastReadAt: at('10:00:00'),
      }),
    ).toBe(true);
    expect(
      isSeenByOther({
        minorInvolved: false,
        myLatestSentAt: at('10:00:00'),
        otherLastReadAt: at('09:59:59'),
      }),
    ).toBe(false);
  });

  it('D116: never in a chat with a minor', () => {
    expect(
      isSeenByOther({
        minorInvolved: true,
        myLatestSentAt: at('10:00:00'),
        otherLastReadAt: at('11:00:00'),
      }),
    ).toBe(false);
  });

  it('nothing sent, or never read: not seen', () => {
    expect(
      isSeenByOther({
        minorInvolved: false,
        myLatestSentAt: null,
        otherLastReadAt: at('11:00:00'),
      }),
    ).toBe(false);
    expect(
      isSeenByOther({
        minorInvolved: false,
        myLatestSentAt: at('10:00:00'),
        otherLastReadAt: null,
      }),
    ).toBe(false);
  });
});
