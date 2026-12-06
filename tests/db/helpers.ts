import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import pg from 'pg';
import { inject } from 'vitest';
import type { Database } from '../../apps/web/server/db/types';

export type Db = SupabaseClient<Database>;

const noSession = { auth: { persistSession: false, autoRefreshToken: false } } as const;

/** A client with no session: the `anon` role. */
export function anonClient(): Db {
  const { apiUrl, publishableKey } = inject('supabase');
  return createClient<Database>(apiUrl, publishableKey, noSession);
}

/** Admin client for fixtures only (D29). Bypasses RLS, so never use it to assert access rules. */
function adminClient(): Db {
  const { apiUrl, secretKey } = inject('supabase');
  return createClient<Database>(apiUrl, secretKey, noSession);
}

export interface TestUser {
  id: string;
  /** Signed in as this user: the `authenticated` role, with RLS applied. */
  client: Db;
  remove: () => Promise<void>;
}

/** Creates a confirmed user with a random address and signs them in. */
export async function createTestUser(
  options: { metadata?: Record<string, unknown> } = {},
): Promise<TestUser> {
  const admin = adminClient();
  const email = `db-test-${randomUUID()}@example.test`;
  // Generated per run for a throwaway local user; never a fixed credential.
  const credential = randomUUID();

  const created = await admin.auth.admin.createUser({
    email,
    password: credential,
    email_confirm: true,
    ...(options.metadata ? { user_metadata: options.metadata } : {}),
  });
  if (created.error || !created.data.user) throw created.error ?? new Error('createUser failed');
  const id = created.data.user.id;

  const client = anonClient();
  const signedIn = await client.auth.signInWithPassword({ email, password: credential });
  if (signedIn.error) throw signedIn.error;

  return {
    id,
    client,
    remove: async () => {
      await client.auth.signOut();
      const deleted = await admin.auth.admin.deleteUser(id);
      if (deleted.error) throw deleted.error;
    },
  };
}

/** Direct Postgres connection as the database owner, for constraint tests and fixtures. */
export async function connectDb(): Promise<pg.Client> {
  const client = new pg.Client({ connectionString: inject('supabase').dbUrl });
  await client.connect();
  return client;
}

/** Runs `fn` inside a transaction that is always rolled back, so constraint tests leave no rows. */
export async function withRollback<T>(fn: (db: pg.Client) => Promise<T>): Promise<T> {
  const db = await connectDb();
  try {
    await db.query('begin');
    return await fn(db);
  } finally {
    await db.query('rollback').catch(() => undefined);
    await db.end();
  }
}

/**
 * D105: records the user's consent to health data, as the checkbox does, for tests of other rules that store a weight
 * or a check-in. tests/db/health-consent.test.ts covers the consent itself.
 */
export async function giveHealthConsent(user: { id: string }) {
  const db = await connectDb();
  try {
    await db.query('update public.profiles set health_data_consent_at = now() where id = $1', [
      user.id,
    ]);
  } finally {
    await db.end();
  }
}

/**
 * D86's rate limits count in fixed windows of the database's real clock (whole minutes, 10 minutes, hours), which no
 * test clock moves. A test that sends a burst up to a limit and expects the next request refused fails if the burst
 * crosses into a new window, which starts a new count. Called before such a burst: when fewer than 10 s of the current
 * window are left, it waits for the next one (the database shares this machine's clock; a burst takes a few seconds).
 */
export async function startOfAFreshWindow(windowS: number): Promise<void> {
  const windowMs = windowS * 1000;
  const left = windowMs - (Date.now() % windowMs);
  if (left < 10_000) await new Promise((resolve) => setTimeout(resolve, left + 250));
}
