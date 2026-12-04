import { feedbackSchema } from '@/lib/validation/feedback';
import { appVersion } from '@/server/config/app-version';
import type { DbClient } from '@/server/db/client';
import { checkRateLimit, RATE_LIMITS } from '@/server/rate-limit';
import { insertFeedback } from '@/server/repositories/feedback';
import { getCurrentUser } from './auth';

// P4-13 · D82 / D108: beta feedback from Profile. Validated again here, rate-limited per user, and saved with the
// deployment's version. The message never goes to logs, Sentry or analytics (AGENTS §12).

export type SendFeedbackResult =
  { ok: true } | { ok: false; error: 'invalid_input' | 'not_signed_in' | 'rate_limited' };

export async function sendFeedback(
  client: DbClient,
  input: unknown,
  version: string = appVersion(),
): Promise<SendFeedbackResult> {
  const parsed = feedbackSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid_input' };
  const user = await getCurrentUser(client);
  if (!user) return { ok: false, error: 'not_signed_in' };
  const allowed = await checkRateLimit(
    client,
    [{ scope: 'feedback-user', subject: user.id }],
    RATE_LIMITS.feedback,
  );
  if (!allowed) return { ok: false, error: 'rate_limited' };
  await insertFeedback(client, { ...parsed.data, userId: user.id, appVersion: version });
  return { ok: true };
}
