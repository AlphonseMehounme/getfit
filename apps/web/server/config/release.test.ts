import { describe, expect, it } from 'vitest';
import { assertReleaseInBuild, currentRelease } from './release';

describe('currentRelease (D81, D100)', () => {
  it('is beta unless GETFIT_RELEASE says public', () => {
    expect(currentRelease({})).toBe('beta');
    expect(currentRelease({ GETFIT_RELEASE: 'public' })).toBe('public');
  });

  it('reads the process environment by default', () => {
    expect(currentRelease()).toBe('beta');
  });

  it('D81: an invalid value fails the build', () => {
    expect(() => assertReleaseInBuild({ GETFIT_RELEASE: 'beta' })).not.toThrow();
    expect(() => assertReleaseInBuild({ GETFIT_RELEASE: 'publc' })).toThrow(/D81/);
  });
});
