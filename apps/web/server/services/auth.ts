import { reportAlert } from '@/lib/observability/alerts';
import { type Track, track } from '@/lib/observability/analytics';
import type { DbClient } from '@/server/db/client';
import {
  loginSchema,
  resetPasswordSchema,
  signUpSchema,
  updatePasswordSchema,
} from '@/lib/validation/auth';
import { checkRateLimit, RATE_LIMITS } from '@/server/rate-limit';
import { type AuthErrorKey, toAuthErrorKey } from './auth-errors';

export type AuthResult = { ok: true } | { ok: false; error: AuthErrorKey };

const OK: AuthResult = { ok: true };
const RATE_LIMITED: AuthResult = { ok: false, error: 'rateLimited' };

/** D86: 10 attempts per 10 minutes, counted per IP and per email; both must pass. */
const withinAuthLimit = (client: DbClient, ip: string, email: string) =>
  checkRateLimit(
    client,
    [
      { scope: 'auth-ip', subject: ip },
      { scope: 'auth-email', subject: email },
    ],
    RATE_LIMITS.auth,
  );

type AuthOperation =
  | 'sign-up'
  | 'sign-in'
  | 'sign-out'
  | 'sign-out-others'
  | 'reset-request'
  | 'update-password'
  | 'verify-email'
  | 'verify-recovery';

/**
 * Logs and reports the error code only: never the email address or any other personal field (AGENTS §12). Only an
 * unexpected error is an alert (D97); a wrong password, an unconfirmed email or a rate limit is the user's answer.
 */
function fail(operation: AuthOperation, error: { code?: string; status?: number }): AuthResult {
  const key = toAuthErrorKey(error);
  if (key === 'unexpected') {
    console.error(`[auth] ${operation} failed`, error.code ?? error.status);
    reportAlert('auth_error', { operation, ...(error.code ? { code: error.code } : {}) });
  }
  return { ok: false, error: key };
}

/**
 * Creates an account and sends the confirmation email (PRD §6.1).
 * The result is the same whether or not the email is already registered, so it can't be used to probe accounts.
 */
export async function signUp(
  client: DbClient,
  input: unknown,
  emailRedirectTo: string,
  ip: string,
  trackEvent: Track = track,
): Promise<AuthResult> {
  const parsed = signUpSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalidInput' };
  const { email, password, locale, timezone } = parsed.data;
  if (!(await withinAuthLimit(client, ip, email))) return RATE_LIMITED;

  const { data, error } = await client.auth.signUp({
    email,
    password,
    options: { emailRedirectTo, data: { locale, timezone } },
  });
  if (error && error.code !== 'user_already_exists') return fail('sign-up', error);

  // PRD §12: count real new accounts only. For an address that is already registered, Supabase returns a user
  // with no identities (enumeration protection), which must not be counted.
  const user = data.user;
  if (!error && user && (user.identities?.length ?? 0) > 0) {
    await trackEvent({ name: 'account_created', properties: {} }, user.id);
  }
  return OK;
}

export async function signIn(client: DbClient, input: unknown, ip: string): Promise<AuthResult> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalidInput' };
  if (!(await withinAuthLimit(client, ip, parsed.data.email))) return RATE_LIMITED;

  const { error } = await client.auth.signInWithPassword(parsed.data);
  return error ? fail('sign-in', error) : OK;
}

/** Signs out this device only; other devices keep their sessions. */
export async function signOut(client: DbClient): Promise<AuthResult> {
  const { error } = await client.auth.signOut({ scope: 'local' });
  return error ? fail('sign-out', error) : OK;
}

/** The two kinds of email link (supabase/templates/*.html). */
export type EmailLinkType = 'email' | 'recovery';

export function isEmailLinkType(value: unknown): value is EmailLinkType {
  return value === 'email' || value === 'recovery';
}

/**
 * Verifies a link from a confirmation or password-reset email, which signs the user in on this device.
 * A token hash works on any device or browser, unlike a PKCE code.
 */
export async function verifyEmailLink(
  client: DbClient,
  type: EmailLinkType,
  tokenHash: unknown,
): Promise<AuthResult> {
  if (typeof tokenHash !== 'string' || tokenHash.length === 0 || tokenHash.length > 512) {
    return { ok: false, error: 'invalidLink' };
  }
  const { error } = await client.auth.verifyOtp({ type, token_hash: tokenHash });
  return error ? fail(`verify-${type}`, error) : OK;
}

/**
 * Sends a password-reset link. The answer is the same whether or not an account uses this email,
 * so it can't be used to probe accounts (PRD §6.1, AGENTS §12).
 */
export async function requestPasswordReset(
  client: DbClient,
  input: unknown,
  redirectTo: string,
  ip: string,
): Promise<AuthResult> {
  const parsed = resetPasswordSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalidInput' };
  if (!(await withinAuthLimit(client, ip, parsed.data.email))) return RATE_LIMITED;

  const { error } = await client.auth.resetPasswordForEmail(parsed.data.email, { redirectTo });
  return error ? fail('reset-request', error) : OK;
}

/**
 * Sets a new password for the signed-in user (after a recovery link), then signs out every other
 * device, so anyone who knew the old password loses access.
 */
export async function updatePassword(client: DbClient, input: unknown): Promise<AuthResult> {
  const parsed = updatePasswordSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalidInput' };
  if (!(await getCurrentUser(client))) return { ok: false, error: 'invalidLink' };

  const { error } = await client.auth.updateUser({ password: parsed.data.password });
  if (error) return fail('update-password', error);

  const others = await client.auth.signOut({ scope: 'others' });
  return others.error ? fail('sign-out-others', others.error) : OK;
}

export interface CurrentUser {
  id: string;
  email: string | null;
}

/** The signed-in user, verified with Supabase Auth (not just read from the cookie). */
export async function getCurrentUser(client: DbClient): Promise<CurrentUser | null> {
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) return null;
  return { id: data.user.id, email: data.user.email ?? null };
}
