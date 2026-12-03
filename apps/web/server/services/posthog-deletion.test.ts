import * as Sentry from '@sentry/nextjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { POSTHOG_EU_API_HOST, requestAnalyticsDeletion } from './posthog-deletion';

vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn() }));
const USER = '7b0c2a52-0000-4000-8000-000000000001';
const config = { personalApiKey: 'phx_test', projectId: '12345' };

afterEach(() => {
  vi.mocked(Sentry.captureMessage).mockClear();
  vi.unstubAllEnvs();
});

describe('asking PostHog to delete a user’s events (D93)', () => {
  it('posts the user’s distinct ID to the EU bulk deletion, with delete_events in the body', async () => {
    const fetcher = vi.fn(async () => new Response('{}', { status: 202 }));
    expect(await requestAnalyticsDeletion(USER, config, fetcher)).toBe('requested');
    expect(fetcher).toHaveBeenCalledWith(
      `${POSTHOG_EU_API_HOST}/api/projects/12345/persons/bulk_delete/`,
      expect.objectContaining({
        method: 'POST',
        headers: { Authorization: 'Bearer phx_test', 'Content-Type': 'application/json' },
        body: JSON.stringify({ distinct_ids: [USER], delete_events: true }),
      }),
    );
    expect(POSTHOG_EU_API_HOST).toBe('https://eu.posthog.com');
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
  });

  it('is skipped without a key or a project (local, tests)', async () => {
    const fetcher = vi.fn();
    expect(
      await requestAnalyticsDeletion(USER, { personalApiKey: '', projectId: '1' }, fetcher),
    ).toBe('skipped');
    expect(
      await requestAnalyticsDeletion(USER, { personalApiKey: 'k', projectId: undefined }, fetcher),
    ).toBe('skipped');
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('reads its keys from the environment by default', async () => {
    vi.stubEnv('POSTHOG_PERSONAL_API_KEY', '');
    vi.stubEnv('POSTHOG_PROJECT_ID', '');
    expect(await requestAnalyticsDeletion(USER)).toBe('skipped');
  });

  it('a refusal or a network failure is reported with the UUID only, never thrown', async () => {
    const refused = vi.fn(async () => new Response('{}', { status: 400 }));
    expect(await requestAnalyticsDeletion(USER, config, refused)).toBe('failed');
    const down = vi.fn(async () => Promise.reject(new TypeError('fetch failed')));
    expect(await requestAnalyticsDeletion(USER, config, down)).toBe('failed');
    expect(vi.mocked(Sentry.captureMessage).mock.calls).toEqual([
      [
        'posthog deletion failed',
        {
          level: 'warning',
          tags: { posthog_deletion: 'failed', reason: 'status 400' },
          extra: { user_id: USER },
        },
      ],
      [
        'posthog deletion failed',
        {
          level: 'warning',
          tags: { posthog_deletion: 'failed', reason: 'network' },
          extra: { user_id: USER },
        },
      ],
    ]);
  });
});
