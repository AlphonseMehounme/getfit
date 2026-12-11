import { describe, expect, it } from 'vitest';
import type { LocalDate } from '../time/local-date';
import { ageBand, ageThisYear, listedByDefault } from './age';

const day = (value: string) => value as LocalDate;

describe('community age (D112)', () => {
  it('D112: the age this year is the year of the local date minus the birth year', () => {
    expect(ageThisYear(2000, day('2026-12-11'))).toBe(26);
    // The local date decides: 31 Dec in Paris and 1 Jan in Tokyo give different years.
    expect(ageThisYear(2000, day('2027-01-01'))).toBe(27);
  });

  it('D106 / D112: under 15 this year is closed to Community', () => {
    expect(ageBand(2012, day('2026-06-01'))).toBe('under_min');
  });

  it('D112: 15 to 18 this year gets the minor safeguards (18 errs on the side of protection)', () => {
    expect(ageBand(2011, day('2026-06-01'))).toBe('minor');
    expect(ageBand(2008, day('2026-06-01'))).toBe('minor');
    expect(ageBand(2008, day('2026-12-31'))).toBe('minor');
  });

  it('D112: 19 or more this year is an adult', () => {
    expect(ageBand(2007, day('2026-01-01'))).toBe('adult');
    expect(ageBand(1980, day('2026-06-01'))).toBe('adult');
  });

  it('D113: adults are listed by default, minors hidden', () => {
    expect(listedByDefault('adult')).toBe(true);
    expect(listedByDefault('minor')).toBe(false);
  });
});
