import { headers } from 'next/headers';
import { NextResponse } from 'next/server';

import { getApiAuth } from './auth';
import { isCrossSiteWrite } from './csrf';
import { demoReadOnlyResponse, isDemoUser, type SupabaseLike } from './demo';

/**
 * Shared guard for every write API route: returns the auth context, or a ready
 * NextResponse (403 on cross-site write, 401 when signed out, 403 for the read-only demo account).
 */
export async function getWritableApiAuth(options?: { checkAdmin?: boolean }): Promise<
  | { ok: true; auth: NonNullable<Awaited<ReturnType<typeof getApiAuth>>> }
  | { ok: false; response: NextResponse }
> {
  const headerStore = await headers();
  if (
    isCrossSiteWrite({
      origin: headerStore.get('origin'),
      host: headerStore.get('x-forwarded-host') || headerStore.get('host'),
      secFetchSite: headerStore.get('sec-fetch-site')
    })
  ) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Cross-site request blocked.' }, { status: 403 })
    };
  }

  const auth = await getApiAuth(options);
  if (!auth) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
    };
  }
  if (await isDemoUser(auth.supabase as unknown as SupabaseLike, auth.userId)) {
    return { ok: false, response: demoReadOnlyResponse() };
  }
  return { ok: true, auth };
}
