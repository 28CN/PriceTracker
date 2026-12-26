import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

import { requestCache } from '@/lib/reactCache';

import { getSupabasePublishableKey, getSupabaseUrl } from './config';
import { resilientFetch } from './fetch';

// Deduplicated strictly per request via React.cache() so concurrent requests
// never share a client bound to another request's cookieStore.
export const createServerSupabaseClient = requestCache(async () => {
  const cookieStore = await cookies();
  return createServerClient(getSupabaseUrl(), getSupabasePublishableKey(), {
    global: {
      fetch: resilientFetch
    },
    cookieOptions: {
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/'
    },
    cookies: {
      encode: 'tokens-only',
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Server Components cannot write cookies. Middleware refreshes them.
        }
      }
    }
  });
});
