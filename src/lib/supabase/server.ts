/**
 * - supabaseServer(): Supabase client bound to the request cookies, used for admin authentication only.
 *   Setting cookies fails when called from a Server Component; that is ignored because the proxy refreshes the session cookies.
 */
import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { env } from '@/lib/env';

export async function supabaseServer() {
  const cookieStore = await cookies();
  return createServerClient(env().NEXT_PUBLIC_SUPABASE_URL, env().NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) cookieStore.set(name, value, options);
        } catch {}
      },
    },
  });
}
