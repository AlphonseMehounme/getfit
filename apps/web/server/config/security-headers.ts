// P4-14 · D99 / PRD §12: the security headers on every response. Next.js computes them when the app is built, so they
// come from the build's environment:
// - Sentry's ingest host is the only other origin the browser talks to (PostHog runs on the server, D17 / ADR 0006;
//   the browser never calls Supabase directly).
// - Scripts allow 'unsafe-inline': Next.js inlines its bootstrap scripts in every page, and a nonce would make every
//   page render on request and clash with the pages the service worker keeps offline (D95). Everything else is strict.
// - `next dev` needs eval and its live-reload socket; a build never gets them.
// - HSTS and upgrade-insecure-requests only on Vercel (always HTTPS); the end-to-end server runs on http://localhost.
// - Vercel injects its Toolbar into preview deployments only, so its origins are allowed there and nowhere else.

export interface HeaderEnv {
  NODE_ENV?: string;
  VERCEL_ENV?: string;
  NEXT_PUBLIC_SENTRY_DSN?: string;
  [name: string]: string | undefined;
}

/** The DSN's origin, e.g. https://o1.ingest.de.sentry.io; none without a valid DSN. */
function sentryOrigin(dsn: string | undefined): string | null {
  if (!dsn) return null;
  try {
    return new URL(dsn).origin;
  } catch {
    return null;
  }
}

/** The Vercel Toolbar's sources, as Vercel documents them, by directive. */
const VERCEL_TOOLBAR = {
  'script-src': ['https://vercel.live'],
  'style-src': ['https://vercel.live'],
  'img-src': ['https://vercel.live', 'https://vercel.com'],
  'font-src': ['https://vercel.live', 'https://assets.vercel.com'],
  'connect-src': ['https://vercel.live', 'wss://ws-us3.pusher.com'],
  'frame-src': ['https://vercel.live'],
} satisfies Record<string, string[]>;

export function contentSecurityPolicy(env: HeaderEnv = process.env): string {
  const dev = env.NODE_ENV === 'development';
  const sentry = sentryOrigin(env.NEXT_PUBLIC_SENTRY_DSN);
  const toolbar = (directive: keyof typeof VERCEL_TOOLBAR) =>
    env.VERCEL_ENV === 'preview' ? VERCEL_TOOLBAR[directive] : [];
  const directives: [string, ...string[]][] = [
    ['default-src', "'self'"],
    [
      'script-src',
      "'self'",
      "'unsafe-inline'",
      ...(dev ? ["'unsafe-eval'"] : []),
      ...toolbar('script-src'),
    ],
    ['style-src', "'self'", "'unsafe-inline'", ...toolbar('style-src')],
    ['img-src', "'self'", 'data:', 'blob:', ...toolbar('img-src')],
    ['font-src', "'self'", ...toolbar('font-src')],
    [
      'connect-src',
      "'self'",
      ...(sentry ? [sentry] : []),
      ...(dev ? ['ws:'] : []),
      ...toolbar('connect-src'),
    ],
    ...(env.VERCEL_ENV === 'preview'
      ? ([['frame-src', ...toolbar('frame-src')]] as [string, ...string[]][])
      : []),
    ['worker-src', "'self'"],
    ['manifest-src', "'self'"],
    ['frame-ancestors', "'none'"],
    ['base-uri', "'self'"],
    ['form-action', "'self'"],
    ['object-src', "'none'"],
  ];
  if (env.VERCEL_ENV) directives.push(['upgrade-insecure-requests']);
  return directives.map((d) => d.join(' ')).join('; ');
}

export function securityHeaders(env: HeaderEnv = process.env): { key: string; value: string }[] {
  return [
    { key: 'Content-Security-Policy', value: contentSecurityPolicy(env) },
    ...(env.VERCEL_ENV
      ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }]
      : []),
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    {
      key: 'Permissions-Policy',
      // D39: the workout screen keeps the screen awake; nothing else is used.
      value:
        'camera=(), microphone=(), geolocation=(), payment=(), usb=(), screen-wake-lock=(self)',
    },
    { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
    { key: 'X-Frame-Options', value: 'DENY' },
  ];
}
