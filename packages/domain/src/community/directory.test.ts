import { describe, expect, it } from 'vitest';
import { isVisibleInDirectory } from './directory';

describe('isVisibleInDirectory (D113, D117)', () => {
  const adult = { band: 'adult' } as const;
  const minor = { band: 'minor' } as const;

  it('D113: a listed adult is seen by adults and minors', () => {
    expect(isVisibleInDirectory(adult, { band: 'adult', listed: true }, false)).toBe(true);
    expect(isVisibleInDirectory(minor, { band: 'adult', listed: true }, false)).toBe(true);
  });

  it('D113: a listed minor is seen by minors only, never by adults', () => {
    expect(isVisibleInDirectory(minor, { band: 'minor', listed: true }, false)).toBe(true);
    expect(isVisibleInDirectory(adult, { band: 'minor', listed: true }, false)).toBe(false);
  });

  it('D113: a hidden member is seen by nobody', () => {
    expect(isVisibleInDirectory(adult, { band: 'adult', listed: false }, false)).toBe(false);
    expect(isVisibleInDirectory(minor, { band: 'minor', listed: false }, false)).toBe(false);
  });

  it('D117: a block in either direction hides the member', () => {
    expect(isVisibleInDirectory(adult, { band: 'adult', listed: true }, true)).toBe(false);
  });
});
