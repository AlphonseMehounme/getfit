import { createClient } from '@supabase/supabase-js';
import type { DbClient } from './client';

// D93 / AGENTS §5.5: the Supabase service-role ("secret") key, used by the account-deletion job only, on the server
// only. It bypasses RLS, so nothing else may import this file: server/db/admin-guard.test.ts checks that only
// server/services/account.ts does. Never in client code, never in a user's request path other than that deletion.

export function createAdminClient(): DbClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey) throw new Error('SUPABASE_SECRET_KEY must be set (see .env.example).');
  return createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
