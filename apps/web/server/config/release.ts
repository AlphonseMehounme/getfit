import { type Release, resolveRelease } from '../../../../content/schema/release.ts';

// D81 / D100: the release this deployment is for, read on the server so no environment value reaches the browser.
// The same rule decides the media check (scripts/media-check.ts) and the "Beta" label.
export function currentRelease(
  env: { GETFIT_RELEASE?: string; [name: string]: string | undefined } = process.env,
): Release {
  return resolveRelease(env);
}

/** D81: called by next.config.ts during `next build`, so an invalid GETFIT_RELEASE fails the build itself too. */
export const assertReleaseInBuild = (env: {
  GETFIT_RELEASE?: string;
  [name: string]: string | undefined;
}): void => {
  resolveRelease(env);
};
