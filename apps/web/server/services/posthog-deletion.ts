import * as Sentry from '@sentry/nextjs';

// D93: when an account is deleted, PostHog is asked to delete that user's events, by their distinct ID (the user's
// UUID, ADR 0006), with PostHog's bulk person deletion and `delete_events`. It runs only with a personal API key
// (person:write) and the project ID; without them (local, tests) it's skipped. A failure never stops the deletion: it
// is reported to Sentry with the UUID only, so AL can retry it by hand (docs/runbooks/account-deletion.md).

/** D17: PostHog's EU Cloud, for its private API. */
export const POSTHOG_EU_API_HOST = 'https://eu.posthog.com';

export interface PosthogDeletionConfig {
  personalApiKey: string | undefined;
  projectId: string | undefined;
}

export type PosthogDeletion = 'skipped' | 'requested' | 'failed';

const envConfig = (): PosthogDeletionConfig => ({
  personalApiKey: process.env.POSTHOG_PERSONAL_API_KEY,
  projectId: process.env.POSTHOG_PROJECT_ID,
});

export async function requestAnalyticsDeletion(
  userId: string,
  config: PosthogDeletionConfig = envConfig(),
  fetcher: typeof fetch = fetch,
): Promise<PosthogDeletion> {
  const { personalApiKey, projectId } = config;
  if (!personalApiKey || !projectId) return 'skipped';
  const url = `${POSTHOG_EU_API_HOST}/api/projects/${encodeURIComponent(projectId)}/persons/bulk_delete/`;
  try {
    const response = await fetcher(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${personalApiKey}`,
        'Content-Type': 'application/json',
      },
      // The flags go in the body: PostHog reads them there, not from the query string.
      body: JSON.stringify({ distinct_ids: [userId], delete_events: true }),
      signal: AbortSignal.timeout(5000),
    });
    if (response.ok) return 'requested';
    report(userId, `status ${response.status}`);
  } catch {
    report(userId, 'network');
  }
  return 'failed';
}

function report(userId: string, reason: string) {
  Sentry.captureMessage('posthog deletion failed', {
    level: 'warning',
    tags: { posthog_deletion: 'failed', reason },
    // The pseudonymous UUID only, to retry by hand; nothing else about the user.
    extra: { user_id: userId },
  });
}
