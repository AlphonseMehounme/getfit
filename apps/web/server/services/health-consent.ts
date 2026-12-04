import type { Clock } from '@getfit/domain';
import type { DbClient } from '@/server/db/client';
import {
  findHealthConsent,
  recordHealthConsent,
  withdrawHealthConsent as withdrawRows,
} from '@/server/repositories/profiles';
import { getCurrentUser } from './auth';

// D105: weight and the weekly check-in are health data (GDPR art. 9), stored only with explicit consent. The check
// runs on the server for every write that stores one; clearing one never needs consent. D107: withdrawing erases them.

/**
 * May this write store health data? A request that carries the consent (the unticked checkbox, ticked) records it
 * first, keeping its first date. Then: yes when the write stores none, or when consent is on record.
 */
export async function allowsHealthData(
  client: DbClient,
  userId: string,
  write: { storesHealthData: boolean; healthConsent?: true | undefined },
  now: Date,
): Promise<boolean> {
  if (write.healthConsent) {
    await recordHealthConsent(client, userId, now);
    return true;
  }
  if (!write.storesHealthData) return true;
  return (await findHealthConsent(client, userId)) !== null;
}

export type WithdrawResult = { ok: true } | { ok: false; error: 'not_signed_in' };

/** D107: withdraws the signed-in user's consent and erases their health entries. */
export async function withdrawHealthConsent(
  client: DbClient,
  clock: Clock,
): Promise<WithdrawResult> {
  const user = await getCurrentUser(client);
  if (!user) return { ok: false, error: 'not_signed_in' };
  await withdrawRows(client, clock.now());
  return { ok: true };
}
