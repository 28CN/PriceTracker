import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { resilientFetch } from './supabase/fetch';

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

const clientOptions = {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: resilientFetch }
} as const;

// Read-only client for server rendering.  Uses the service-role key so that
// RLS does not silently hide rows.  This file is never bundled for the browser
// (it is only imported by server components and route handlers).
export function getReadClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL || requireEnv('NEXT_PUBLIC_SUPABASE_URL');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || requireEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY');
  return createClient(url, key, clientOptions);
}
