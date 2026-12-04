import { describe, expect, it } from 'vitest';
import { appVersion } from './app-version';

describe('appVersion (D108)', () => {
  it('is the commit’s first 7 characters on Vercel, and `dev` elsewhere', () => {
    expect(appVersion({ VERCEL_GIT_COMMIT_SHA: 'e970f0e1234567890abcdef' })).toBe('e970f0e');
    expect(appVersion({ VERCEL_GIT_COMMIT_SHA: '' })).toBe('dev');
    expect(appVersion({})).toBe('dev');
  });
});
