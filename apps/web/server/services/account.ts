import { deleteAccountSchema, matchesDeletePhrase } from '@/lib/account/delete-phrase';
import type { Locale } from '@/lib/i18n/config';
import { createAdminClient } from '@/server/db/admin';
import type { DbClient } from '@/server/db/client';
import { findProfileSettings } from '@/server/repositories/profiles';
import { getCurrentUser } from './auth';
import { type PosthogDeletion, requestAnalyticsDeletion } from './posthog-deletion';

export interface Account {
  /** The device's offline store is per user (D89). */
  id: string;
  email: string | null;
  locale: 'fr' | 'en';
  timezone: string;
}

/** What the Profile page shows about the account. Null when nobody is signed in. */
export async function getAccount(client: DbClient): Promise<Account | null> {
  const user = await getCurrentUser(client);
  if (!user) return null;
  const profile = await findProfileSettings(client, user.id);
  if (!profile) throw new Error('profile missing for signed-in user');
  return { id: user.id, email: user.email, locale: profile.locale, timezone: profile.timezone };
}

export type DeleteAccountResult =
  { ok: true } | { ok: false; error: 'not_signed_in' | 'invalid_phrase' | 'failed' };

export interface DeleteAccountDeps {
  /** The service-role client (D93); tests inject the local one. */
  admin?: () => DbClient;
  analytics?: (userId: string) => Promise<PosthogDeletion>;
}

/**
 * D93 / PRD §6.1: deletes the signed-in user's account for good, once they typed the phrase (D88). PostHog is asked to
 * delete their events first; a failure there is reported and the deletion goes on. Deleting the auth user cascades to
 * every user row (PRD §11); the app stores no files (no Supabase Storage), so there are none to remove; a feature that
 * adds files adds their deletion here. No analytics event: one sent now would create data again.
 */
export async function deleteAccount(
  client: DbClient,
  input: unknown,
  /** D88: the UI language, whose phrase is shown above the field. */
  locale: Locale,
  { admin = createAdminClient, analytics = requestAnalyticsDeletion }: DeleteAccountDeps = {},
): Promise<DeleteAccountResult> {
  const user = await getCurrentUser(client);
  if (!user) return { ok: false, error: 'not_signed_in' };
  const parsed = deleteAccountSchema.safeParse(input);
  if (!parsed.success || !matchesDeletePhrase(parsed.data.phrase, locale)) {
    return { ok: false, error: 'invalid_phrase' };
  }

  await analytics(user.id);
  const { error } = await admin().auth.admin.deleteUser(user.id);
  if (error) {
    // The account is intact; the user can try again. The code only, never who (AGENTS §12).
    console.error('[account] deletion failed', error.code ?? error.status);
    return { ok: false, error: 'failed' };
  }
  // The user is gone: only this browser's session cookies are left to clear; an error here changes nothing.
  await client.auth.signOut({ scope: 'local' }).catch(() => undefined);
  return { ok: true };
}
