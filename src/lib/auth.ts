import { createHash } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { NextRequest } from 'next/server';

import { cookieFingerprint, inflight } from './inflight';
import { validatePassword } from './passwordChange';
import { requestCache } from './reactCache';
import { createAdminSupabaseClient } from './supabase/admin';
import { createServerSupabaseClient } from './supabase/server';
import { normalizeUsername, syntheticAuthEmail, validateUsername } from './username';

export { normalizeUsername, syntheticAuthEmail, validatePassword, validateUsername };

export type Viewer = {
  id: string;
  username: string;
  displayName: string | null;
  avatarPath: string | null;
  publicSlug: string | null;
  watchlistPublic: boolean;
  isAdmin: boolean;
  mustChangePassword: boolean;
  isDemo: boolean;
};

async function verifiedUserId(supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>): Promise<string | null> {
  // Middleware already checked the session and set this. Trusting it avoids a
  // second getClaims()/getUser() on the same request. A missing marker means
  // middleware did not run, so check here.
  try {
    const marker = (await headers()).get('x-pt-auth');
    if (marker === 'anon') return null;
    if (marker) return marker;
  } catch {
    // headers() is only available during a request.
  }
  const { data, error } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  return error || typeof userId !== 'string' ? null : userId;
}

export async function getApiAuth(options?: { checkAdmin?: boolean }) {
  const supabase = await createServerSupabaseClient();
  const userId = await verifiedUserId(supabase);
  if (!userId) return null;

  if (!options?.checkAdmin) {
    return { supabase, userId, isAdmin: false };
  }

  const { data: adminResult } = await supabase.rpc('is_admin');
  return { supabase, userId, isAdmin: adminResult === true };
}

export function assertSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get('origin');
  if (origin) {
    return origin === new URL(request.url).origin;
  }
  const fetchSite = request.headers.get('sec-fetch-site');
  return !fetchSite || fetchSite === 'same-origin' || fetchSite === 'none';
}

export async function consumeAuthRateLimit(
  request: NextRequest,
  action:
    | 'login'
    | 'register'
    | 'recover'
    | 'demo'
    | 'password'
    | 'account-delete'
    | 'verify-email'
    | 'write',
  identifier: string,
  attemptLimit: number,
  windowSeconds = 900,
  failOpen = false
): Promise<boolean> {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const address = forwarded || request.headers.get('x-real-ip') || 'unknown';
  const pepper = process.env.AUTH_RATE_LIMIT_PEPPER || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const keyHash = createHash('sha256')
    .update(`${pepper}:${address}:${identifier}`)
    .digest('hex');

  try {
    const admin = createAdminSupabaseClient();
    const { data, error } = await admin.rpc('consume_auth_rate_limit', {
      candidate_key_hash: keyHash,
      candidate_action: action,
      attempt_limit: attemptLimit,
      window_seconds: windowSeconds
    });

    if (error) {
      console.error('[auth] rate limiter unavailable:', error.message);
      return failOpen;
    }
    return data === true;
  } catch (err) {
    console.error('[auth] rate limiter unavailable:', err instanceof Error ? err.message : err);
    return failOpen;
  }
}

// Shares one read across RootLayout, TopBar and the page within one request via
// React.cache(), with in-flight deduplication as a fallback outside RSC renders.
const viewerPromises = new Map<string, Promise<Viewer | null>>();

const getCachedViewer = requestCache(async (): Promise<Viewer | null> => {
  const supabase = await createServerSupabaseClient();
  const cookieStore = await cookies();
  const key = cookieFingerprint(cookieStore.getAll());
  return inflight(viewerPromises, key, () => loadViewer(supabase));
});

export async function getViewer(): Promise<Viewer | null> {
  return getCachedViewer();
}

async function loadViewer(supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>): Promise<Viewer | null> {
  const userId = await verifiedUserId(supabase);
  if (!userId) return null;

  const [profileResult, rolesResult, securityResult] = await Promise.all([
    supabase
      .from('profiles')
      .select('username, display_name, avatar_path, public_slug, watchlist_visibility, is_demo')
      .eq('id', userId)
      .maybeSingle(),
    supabase.from('user_roles').select('role').eq('user_id', userId),
    supabase
      .from('user_security')
      .select('must_change_password')
      .eq('user_id', userId)
      .maybeSingle()
  ]);
  const profileQuery =
    profileResult.error && /public_slug/.test(profileResult.error.message)
      ? await supabase
          .from('profiles')
          .select('username, display_name, avatar_path, watchlist_visibility')
          .eq('id', userId)
          .maybeSingle()
      : profileResult;

  const roles = rolesResult.data;
  const security = securityResult.data;

  const profile = profileQuery.data as {
    username: string;
    display_name: string | null;
    avatar_path: string | null;
    watchlist_visibility?: string | null;
    public_slug?: string | null;
    is_demo?: boolean | null;
  } | null;
  if (profileQuery.error || !profile) return null;
  return {
    id: userId,
    username: profile.username,
    displayName: profile.display_name,
    avatarPath: profile.avatar_path,
    publicSlug: typeof profile.public_slug === 'string' ? profile.public_slug : null,
    watchlistPublic: profile.watchlist_visibility === 'public',
    isAdmin: (roles || []).some((row: { role: string }) => row.role === 'admin'),
    mustChangePassword: security?.must_change_password === true,
    isDemo: profile.is_demo === true
  };
}

export async function requireViewer(returnTo = '/manage'): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) {
    redirect(`/login?next=${encodeURIComponent(returnTo)}`);
  }
  if (viewer.mustChangePassword && returnTo !== '/account') {
    redirect('/account?security=required');
  }
  return viewer;
}
