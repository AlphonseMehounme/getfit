import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import type { Database } from '@/server/db/types';
import { sessionCookieOptions } from './cookie-options';
import { supabaseEnv } from './env';

/** A Supabase client acting as the signed-in user, so RLS applies to every query (AGENTS §5.5). */
export async function createSupabaseServerClient() {
  const cookieStore = await cookies();
  const { url, publishableKey } = supabaseEnv();

  return createServerClient<Database>(url, publishableKey, {
    // P4-14 · D99: httpOnly and, in production, secure.
    cookieOptions: sessionCookieOptions(),
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet) => {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components can't set cookies; proxy.ts refreshes the session on every request.
        }
      },
    },
  });
}
