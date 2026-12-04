import * as Sentry from '@sentry/nextjs';
import { z } from 'zod';
import { sentryOptions } from '@/lib/observability/sentry';

// P4-14 · D99: Zod compiles fast validators with `new Function` unless told not to, and even its probe for that is
// reported as a CSP violation (scripts may not eval here). In the browser it runs without; the server keeps it.
z.config({ jitless: true });

// Sentry in the browser (PRD §12). Next.js inlines NEXT_PUBLIC_* values at build time.
Sentry.init(
  sentryOptions({
    NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
    VERCEL_ENV: process.env.NEXT_PUBLIC_VERCEL_ENV,
    NODE_ENV: process.env.NODE_ENV,
  }),
);

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
