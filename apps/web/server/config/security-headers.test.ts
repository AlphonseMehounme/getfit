import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy, securityHeaders } from './security-headers';

const DSN = 'https://abc@o123.ingest.de.sentry.io/456';
const names = (env: Parameters<typeof securityHeaders>[0]) =>
  securityHeaders(env).map((h) => h.key);

describe('security headers (P4-14, D99)', () => {
  it('a production build on Vercel: strict CSP with Sentry, HSTS without preload', () => {
    const env = { NODE_ENV: 'production', VERCEL_ENV: 'production', NEXT_PUBLIC_SENTRY_DSN: DSN };
    expect(contentSecurityPolicy(env)).toBe(
      [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "font-src 'self'",
        "connect-src 'self' https://o123.ingest.de.sentry.io",
        "worker-src 'self'",
        "manifest-src 'self'",
        "frame-ancestors 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "object-src 'none'",
        'upgrade-insecure-requests',
      ].join('; '),
    );
    expect(securityHeaders(env)).toContainEqual({
      key: 'Strict-Transport-Security',
      value: 'max-age=63072000; includeSubDomains',
    });
  });

  it('a local build: no HSTS or upgrade (http://localhost), no eval, no Sentry without a DSN', () => {
    const env = { NODE_ENV: 'production' };
    const csp = contentSecurityPolicy(env);
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).not.toContain('upgrade-insecure-requests');
    expect(csp).toContain("connect-src 'self';");
    expect(names(env)).toEqual([
      'Content-Security-Policy',
      'X-Content-Type-Options',
      'Referrer-Policy',
      'Permissions-Policy',
      'Cross-Origin-Opener-Policy',
      'X-Frame-Options',
    ]);
  });

  it('`next dev` gets eval and its live-reload socket; an invalid DSN adds nothing', () => {
    const csp = contentSecurityPolicy({
      NODE_ENV: 'development',
      NEXT_PUBLIC_SENTRY_DSN: 'not a url',
    });
    expect(csp).toContain("script-src 'self' 'unsafe-inline' 'unsafe-eval'");
    expect(csp).toContain("connect-src 'self' ws:");
  });

  it('previews allow the Vercel Toolbar; production never does', () => {
    const preview = contentSecurityPolicy({ NODE_ENV: 'production', VERCEL_ENV: 'preview' });
    expect(preview).toContain("script-src 'self' 'unsafe-inline' https://vercel.live");
    expect(preview).toContain("connect-src 'self' https://vercel.live wss://ws-us3.pusher.com");
    expect(preview).toContain('frame-src https://vercel.live');
    expect(preview).toContain("font-src 'self' https://vercel.live https://assets.vercel.com");
    expect(preview).not.toContain('unsafe-eval');
    const production = contentSecurityPolicy({ NODE_ENV: 'production', VERCEL_ENV: 'production' });
    expect(production).not.toContain('vercel');
    expect(production).not.toContain('frame-src');
  });

  it('frames, plugins and the wake lock (D39)', () => {
    const byKey = Object.fromEntries(securityHeaders({}).map((h) => [h.key, h.value]));
    expect(byKey['X-Frame-Options']).toBe('DENY');
    expect(byKey['Permissions-Policy']).toContain('screen-wake-lock=(self)');
    expect(byKey['Permissions-Policy']).toContain('camera=()');
  });
});
