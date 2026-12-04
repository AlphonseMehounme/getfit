'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { LOGIN_PATH, PROFILE_PATH } from '@/lib/auth/paths';
import { defaultLocale, isLocale } from '@/lib/i18n/config';
import { setLocaleCookie } from '@/lib/i18n/locale-cookie';
import { isOnboardingStep } from '@/lib/onboarding/steps';
import type { StepActionResult } from '@/lib/onboarding/use-step-submit';
import { isSecureCookieEnv } from '@/lib/supabase/cookie-options';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { THEME_COOKIE, THEME_COOKIE_MAX_AGE_S } from '@/lib/theme';
import { getRequestClock } from '@/server/request-clock';
import { deleteAccount, type DeleteAccountResult } from '@/server/services/account';
import { signOut } from '@/server/services/auth';
import { withdrawHealthConsent, type WithdrawResult } from '@/server/services/health-consent';
import { sendFeedback, type SendFeedbackResult } from '@/server/services/feedback';
import { saveOnboardingStep } from '@/server/services/onboarding';
import { savePreferences } from '@/server/services/settings';

// D35: Profile edits the onboarding answers with the same service as onboarding, then comes back to Profile with a
// "saved" confirmation. Errors stay generic (AGENTS §12); the services validate again.

export async function signOutAction(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await signOut(supabase);
  redirect(LOGIN_PATH);
}

/** D93: the account is deleted on the server; the dialog then cleans the device and leaves for the landing page. */
export async function deleteAccountAction(input: unknown): Promise<DeleteAccountResult> {
  const locale = await getLocale();
  return deleteAccount(
    await createSupabaseServerClient(),
    input,
    isLocale(locale) ? locale : defaultLocale,
  );
}

/** D107: withdraws consent to health data and erases it; the component refreshes the page. */
export async function withdrawHealthConsentAction(): Promise<WithdrawResult> {
  const result = await withdrawHealthConsent(
    await createSupabaseServerClient(),
    await getRequestClock(),
  );
  if (!result.ok) redirect(LOGIN_PATH);
  revalidatePath(PROFILE_PATH);
  return result;
}

/** P4-13 · D82: beta feedback; the service validates and rate-limits. The message is never logged (AGENTS §12). */
export async function sendFeedbackAction(input: unknown): Promise<SendFeedbackResult> {
  const result = await sendFeedback(await createSupabaseServerClient(), input);
  if (!result.ok && result.error === 'not_signed_in') redirect(LOGIN_PATH);
  return result;
}

const savedPath = (section: string) => `${PROFILE_PATH}?saved=${section}`;

export async function saveSettingsStepAction(
  step: string,
  values: unknown,
): Promise<StepActionResult> {
  if (!isOnboardingStep(step)) return { ok: false };
  const result = await saveOnboardingStep(
    await createSupabaseServerClient(),
    step,
    values,
    await getRequestClock(),
  );
  if (!result.ok) {
    if (result.error === 'not_signed_in') redirect(LOGIN_PATH);
    console.error('[settings] saveOnboardingStep failed', step, result.error);
    return { ok: false };
  }
  redirect(savedPath(step));
}

/** Settings has no Skip; this only satisfies the step forms' actions. */
export async function backToProfileAction(): Promise<StepActionResult> {
  redirect(PROFILE_PATH);
}

export async function savePreferencesAction(values: unknown): Promise<StepActionResult> {
  const result = await savePreferences(await createSupabaseServerClient(), values);
  if (!result.ok) {
    if (result.error === 'not_signed_in') redirect(LOGIN_PATH);
    return { ok: false };
  }
  await setLocaleCookie(result.locale);
  // D56: the device keeps the theme; "system" needs no cookie.
  const store = await cookies();
  if (result.theme === 'system') store.delete(THEME_COOKIE);
  else
    store.set(THEME_COOKIE, result.theme, {
      path: '/',
      maxAge: THEME_COOKIE_MAX_AGE_S,
      sameSite: 'lax',
      // P4-14 · D99: read on the server only (the layout renders the theme), so never by scripts; HTTPS only in
      // production.
      httpOnly: true,
      secure: isSecureCookieEnv(),
    });
  redirect(savedPath('preferences'));
}
