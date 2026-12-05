// D81: the release a build is for. A beta build may ship the placeholder images; the public launch may not.
// Unset means beta, as D81 says. Any other value throws, so a typo can't turn the public launch into a beta.

export const RELEASES = ['beta', 'public'] as const;
export type Release = (typeof RELEASES)[number];

export function resolveRelease(env: {
  GETFIT_RELEASE?: string;
  [name: string]: string | undefined;
}): Release {
  const value = env.GETFIT_RELEASE?.trim();
  if (!value) return 'beta';
  if ((RELEASES as readonly string[]).includes(value)) return value as Release;
  throw new Error(`GETFIT_RELEASE must be "beta" or "public", not "${value}" (D81)`);
}
