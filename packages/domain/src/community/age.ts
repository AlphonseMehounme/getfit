import type { LocalDate } from '../time/local-date';

// D112: Community works from the birth year only (no birth date is collected). "Age this year" is the age the member
// reaches on their birthday in the current year, so their real age is that or one less.

/** D106 / D112: the app's minimum age, applied to Community too. */
export const COMMUNITY_MIN_AGE = 15;
/** D112: the safeguards for minors apply while the member may still be under this age. */
export const ADULT_AGE = 18;

export type AgeBand = 'under_min' | 'minor' | 'adult';

/** The age reached this year, from the user's local date (their time zone, ADR 0002). */
export function ageThisYear(birthYear: number, today: LocalDate): number {
  return Number(today.slice(0, 4)) - birthYear;
}

/**
 * D112: the member's age band.
 * - `under_min`: certainly under 15 this year, so Community is closed to them (D106).
 * - `minor`: may be under 18 today (they reach 18 or less this year), so the safeguards apply. This errs on the side of
 *   protection: a member who turns 18 this year keeps the safeguards until 1 January.
 * - `adult`: certainly 18 or over.
 */
export function ageBand(birthYear: number, today: LocalDate): AgeBand {
  const age = ageThisYear(birthYear, today);
  if (age < COMMUNITY_MIN_AGE) return 'under_min';
  return age <= ADULT_AGE ? 'minor' : 'adult';
}

/** D113: a member's place in the directory by default: adults are listed, minors hidden. */
export function listedByDefault(band: Exclude<AgeBand, 'under_min'>): boolean {
  return band === 'adult';
}
