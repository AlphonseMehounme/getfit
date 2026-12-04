import { cookies } from 'next/headers';
import { isSecureCookieEnv } from '@/lib/supabase/cookie-options';
import { LOCALE_COOKIE, type Locale } from './config';

/** ADR 0003: the request cookie follows the account's language, so the next render uses it. One year. */
export async function setLocaleCookie(locale: Locale) {
  (await cookies()).set(LOCALE_COOKIE, locale, {
    path: '/',
    maxAge: 365 * 24 * 60 * 60,
    sameSite: 'lax',
    // P4-14 · D99: read on the server only, so never by scripts; HTTPS only in production.
    httpOnly: true,
    secure: isSecureCookieEnv(),
  });
}
