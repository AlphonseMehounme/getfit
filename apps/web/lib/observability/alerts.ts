import * as Sentry from '@sentry/nextjs';
import { z } from 'zod';
import { WRITE_KINDS } from '@/lib/offline/protocol';

// P4-15 · D97 / PRD §12: the alerts AL sets in Sentry (docs/runbooks/alerts.md). Each is reported with a fixed `alert`
// tag and one fingerprint per kind, so it groups into one Sentry issue. Its details are IDs, slugs and fixed codes
// only, checked like the analytics events (AGENTS §12): anything else is dropped, never sent. Works in the browser and
// on the server; the event still passes through the scrubbers (sentry.ts).

const id = z.uuid();
/** A Supabase or Postgres error code: letters, digits and underscores, never a message. */
const code = z.string().regex(/^[A-Za-z0-9_]{1,64}$/);

export const ALERT_SCHEMAS = {
  /** An unexpected error while saving a workout or a run (never an expected refusal). */
  workout_save_failed: z.strictObject({
    operation: z.enum([
      'start',
      'log_set',
      'finish',
      'pause',
      'resume',
      'run_log',
      'run_edit',
      'run_delete',
    ]),
  }),
  /** An unexpected Supabase Auth error (never a wrong password or a rate limit). */
  auth_error: z.strictObject({
    operation: z.enum([
      'sign-up',
      'sign-in',
      'sign-out',
      'sign-out-others',
      'reset-request',
      'update-password',
      'verify-email',
      'verify-recovery',
    ]),
    code: code.optional(),
  }),
  /** The sync endpoint failed, or a device gave up on a write after three attempts (D89). */
  sync_failed: z.strictObject({
    where: z.enum(['server', 'device']),
    write_kind: z.enum(WRITE_KINDS).optional(),
    write_id: id.optional(),
  }),
  /** A synced write the server kept apart: a conflict's loser or a refused write (D91, D103). */
  sync_conflict: z.strictObject({
    outcome: z.enum(['conflict', 'refused']),
    write_kind: z.enum(WRITE_KINDS),
    write_id: id,
  }),
  /** An exercise image that failed to load, or a slug with no manifest entry (PRD §8); never an intended fallback. */
  media_missing: z.strictObject({
    reason: z.enum(['load_failed', 'not_in_manifest']),
    slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  }),
} as const;

export type AlertKind = keyof typeof ALERT_SCHEMAS;
export type AlertDetails<K extends AlertKind> = z.input<(typeof ALERT_SCHEMAS)[K]>;

type Capture = typeof Sentry.captureMessage;

/** Reports one alert. Details that don't match its schema are dropped, and the alert is still sent. */
export function reportAlert<K extends AlertKind>(
  kind: K,
  details: AlertDetails<K>,
  capture: Capture = Sentry.captureMessage,
): void {
  const parsed = ALERT_SCHEMAS[kind].safeParse(details);
  const tags: Record<string, string> = { alert: kind };
  if (parsed.success) {
    for (const [key, value] of Object.entries(parsed.data)) {
      if (value !== undefined) tags[key] = String(value);
    }
  } else {
    tags.details = 'dropped';
  }
  capture(`alert: ${kind}`, { level: 'error', tags, fingerprint: ['alert', kind] });
}

/**
 * Wraps a server action so an unexpected error (a throw, never a returned refusal) is reported with its alert, then
 * rethrown for Next.js to handle as before.
 */
export function withAlert<A extends unknown[], R>(
  report: () => void,
  action: (...args: A) => Promise<R>,
): (...args: A) => Promise<R> {
  return async (...args) => {
    try {
      return await action(...args);
    } catch (error) {
      report();
      throw error;
    }
  };
}
