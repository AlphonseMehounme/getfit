import { describe, expect, it } from 'vitest';
import { resolveRelease } from './release.ts';

describe('resolveRelease', () => {
  it('D81: unset or empty means beta', () => {
    expect(resolveRelease({})).toBe('beta');
    expect(resolveRelease({ GETFIT_RELEASE: '' })).toBe('beta');
    expect(resolveRelease({ GETFIT_RELEASE: '  ' })).toBe('beta');
  });

  it('D81: reads beta and public', () => {
    expect(resolveRelease({ GETFIT_RELEASE: 'beta' })).toBe('beta');
    expect(resolveRelease({ GETFIT_RELEASE: ' public ' })).toBe('public');
  });

  it('D81: any other value throws, so a typo never ships placeholders publicly', () => {
    expect(() => resolveRelease({ GETFIT_RELEASE: 'Public' })).toThrow(
      'GETFIT_RELEASE must be "beta" or "public", not "Public" (D81)',
    );
    expect(() => resolveRelease({ GETFIT_RELEASE: 'production' })).toThrow(/D81/);
  });
});
