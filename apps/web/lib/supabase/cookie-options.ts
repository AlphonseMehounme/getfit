// P4-14 · D99: the session cookies. No code in the browser reads them (every Supabase call goes through the server),
// so scripts can't either (`httpOnly`). `secure` in production only: development and the end-to-end server run on
// http://localhost.

/** Read as an object, not `process.env.X`, so the build can't inline NODE_ENV into a constant. */
export interface CookieEnv {
  NODE_ENV?: string;
  [name: string]: string | undefined;
}

export const isSecureCookieEnv = (env: CookieEnv = process.env) => env.NODE_ENV === 'production';

export function sessionCookieOptions(env: CookieEnv = process.env) {
  return { httpOnly: true, sameSite: 'lax', secure: isSecureCookieEnv(env), path: '/' } as const;
}
