import { describe, expect, it } from 'vitest';
import { isSecureCookieEnv, sessionCookieOptions } from './cookie-options';

describe('session cookie options (P4-14, D99)', () => {
  it('scripts can never read them; HTTPS only in production', () => {
    expect(sessionCookieOptions({ NODE_ENV: 'production' })).toEqual({
      httpOnly: true,
      sameSite: 'lax',
      secure: true,
      path: '/',
    });
    expect(sessionCookieOptions({ NODE_ENV: 'test' })).toMatchObject({
      httpOnly: true,
      secure: false,
    });
    expect(isSecureCookieEnv({})).toBe(false);
  });
});
