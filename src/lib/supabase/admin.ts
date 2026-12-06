import { createClient } from '@supabase/supabase-js';

import { getSupabaseSecretKey, getSupabaseUrl } from './config';
import { resilientFetch } from './fetch';

export function createAdminSupabaseClient() {
  return createClient(getSupabaseUrl(), getSupabaseSecretKey(), {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false
    },
    global: {
      fetch: resilientFetch
    }
  });
}
