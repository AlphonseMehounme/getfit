import type { AgeBand } from './age';

// D113: who appears in the Friends directory, as seen by one member. Blocking (D117) hides both ways.

export type MemberBand = Exclude<AgeBand, 'under_min'>;

export interface DirectoryViewer {
  band: MemberBand;
}

export interface DirectoryMember {
  band: MemberBand;
  listed: boolean;
}

/**
 * D113: a listed adult is seen by every member; a listed minor only by other minors, so adults never find a minor in
 * the directory. A hidden member is seen by nobody, and a block in either direction hides both members (D117).
 */
export function isVisibleInDirectory(
  viewer: DirectoryViewer,
  member: DirectoryMember,
  blockedEitherWay: boolean,
): boolean {
  if (!member.listed || blockedEitherWay) return false;
  return member.band === 'adult' || viewer.band === 'minor';
}
