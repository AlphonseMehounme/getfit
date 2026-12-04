import { describe, expect, it } from 'vitest';
import { feedbackSchema } from './feedback';

const valid = {
  id: '00000000-0000-4000-8000-000000000001',
  message: 'Great app',
  screen: 'today',
  rating: 5,
};
const issue = (input: unknown) => feedbackSchema.safeParse(input).error?.issues[0]?.message;

describe('feedback input (D82, D108)', () => {
  it('a trimmed message of 1 to 2,000 characters', () => {
    expect(feedbackSchema.parse({ ...valid, message: '  Hi  ' }).message).toBe('Hi');
    expect(issue({ ...valid, message: '   ' })).toBe('messageRequired');
    expect(issue({ ...valid, message: 'x'.repeat(2001) })).toBe('messageTooLong');
    expect(feedbackSchema.safeParse({ ...valid, message: 'x'.repeat(2000) }).success).toBe(true);
  });

  it('a screen from the list and a rating from 1 to 5, both optional', () => {
    expect(feedbackSchema.safeParse({ ...valid, screen: null, rating: null }).success).toBe(true);
    for (const bad of [{ screen: 'settings' }, { rating: 0 }, { rating: 6 }, { rating: 2.5 }]) {
      expect(feedbackSchema.safeParse({ ...valid, ...bad }).success).toBe(false);
    }
  });

  it('nothing else: the version is the server’s', () => {
    expect(feedbackSchema.safeParse({ ...valid, appVersion: 'x' }).success).toBe(false);
  });
});
