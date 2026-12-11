import { describe, expect, it } from 'vitest';
import {
  blockSchema,
  conversationIdSchema,
  directoryQuerySchema,
  joinCommunitySchema,
  publicProfileSchema,
  reportSchema,
  sayHiSchema,
  sendMessageSchema,
} from './community';

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const profile = {
  displayName: 'Alex',
  city: 'Lyon',
  bio: 'Runs on Sundays',
  listed: true,
  acceptsNewConversations: true,
};
const issue = (
  schema: { safeParse: (v: unknown) => { error?: { issues: { message: string }[] } } },
  v: unknown,
) => schema.safeParse(v).error?.issues[0]?.message;

describe('public profile (D113, D114, D120)', () => {
  it('D114: a trimmed display name of 2 to 40 characters', () => {
    expect(publicProfileSchema.parse({ ...profile, displayName: '  Al  ' }).displayName).toBe('Al');
    expect(issue(publicProfileSchema, { ...profile, displayName: 'A' })).toBe(
      'displayNameTooShort',
    );
    expect(issue(publicProfileSchema, { ...profile, displayName: 'x'.repeat(41) })).toBe(
      'displayNameTooLong',
    );
  });

  it('D114: city and bio are optional; empty becomes null', () => {
    const parsed = publicProfileSchema.parse({ ...profile, city: '  ', bio: null });
    expect(parsed.city).toBeNull();
    expect(parsed.bio).toBeNull();
    expect(issue(publicProfileSchema, { ...profile, city: 'x'.repeat(61) })).toBe('cityTooLong');
    expect(issue(publicProfileSchema, { ...profile, bio: 'x'.repeat(281) })).toBe('bioTooLong');
  });

  it('nothing else is accepted', () => {
    expect(publicProfileSchema.safeParse({ ...profile, email: 'a@b.c' }).success).toBe(false);
  });
});

describe('joining (D112)', () => {
  it('D112: needs a whole birth year', () => {
    expect(joinCommunitySchema.safeParse({ ...profile, birthYear: 2000 }).success).toBe(true);
    expect(issue(joinCommunitySchema, { ...profile, birthYear: 1899 })).toBe('birthYearInvalid');
    expect(issue(joinCommunitySchema, { ...profile, birthYear: 2101 })).toBe('birthYearInvalid');
    expect(issue(joinCommunitySchema, { ...profile, birthYear: 2000.5 })).toBe('birthYearRequired');
  });
});

describe('messages (D115, D116)', () => {
  it('D115: say hi with device IDs and a trimmed text of 1 to 2,000 characters', () => {
    const hi = { conversationId: id(1), messageId: id(2), recipientId: id(3), body: ' Hi ' };
    expect(sayHiSchema.parse(hi).body).toBe('Hi');
    expect(issue(sayHiSchema, { ...hi, body: '  ' })).toBe('messageRequired');
    expect(issue(sayHiSchema, { ...hi, body: 'x'.repeat(2001) })).toBe('messageTooLong');
    expect(sayHiSchema.safeParse({ ...hi, recipientId: 'nope' }).success).toBe(false);
  });

  it('a message names its conversation', () => {
    expect(
      sendMessageSchema.safeParse({ conversationId: id(1), messageId: id(2), body: 'ok' }).success,
    ).toBe(true);
    expect(conversationIdSchema.safeParse({ conversationId: id(1) }).success).toBe(true);
  });
});

describe('reports and blocks (D117, D118)', () => {
  const report = { id: id(1), memberId: id(2), messageId: null, reason: 'spam', note: null };

  it('D118: a reason from the list and an optional note up to 1,000 characters', () => {
    expect(reportSchema.safeParse(report).success).toBe(true);
    expect(reportSchema.safeParse({ ...report, reason: 'rude' }).success).toBe(false);
    expect(issue(reportSchema, { ...report, note: 'x'.repeat(1001) })).toBe('noteTooLong');
    expect(reportSchema.parse({ ...report, note: ' ' }).note).toBeNull();
  });

  it('D117: block or unblock a member', () => {
    expect(blockSchema.safeParse({ memberId: id(1), blocked: true }).success).toBe(true);
  });
});

describe('directory query', () => {
  it('reads the search and the Everyone / Coaches filter, with safe defaults', () => {
    expect(directoryQuerySchema.parse({})).toEqual({ q: '', filter: 'everyone' });
    expect(directoryQuerySchema.parse({ q: ' Sam ', filter: 'coaches' })).toEqual({
      q: 'Sam',
      filter: 'coaches',
    });
    expect(directoryQuerySchema.parse({ q: ['a'], filter: 'gyms' })).toEqual({
      q: '',
      filter: 'everyone',
    });
  });
});
