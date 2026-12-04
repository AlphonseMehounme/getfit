// D108: the app version sent with feedback is the deployment's commit, set on the server so a device can't choose it.
// Vercel sets VERCEL_GIT_COMMIT_SHA; anywhere else (local development, tests) it is `dev`.
export function appVersion(
  env: { VERCEL_GIT_COMMIT_SHA?: string; [name: string]: string | undefined } = process.env,
): string {
  return env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || 'dev';
}
