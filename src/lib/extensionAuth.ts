import type { SupabaseClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';

import {
  hashExtensionToken,
  isExtensionTokenActive,
  parseBearerToken,
  shouldTouchLastUsed
} from '@/lib/extensionToken';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

export const EXTENSION_NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store' } as const;

export type ExtensionAuthContext = {
  admin: SupabaseClient;
  userId: string;
  tokenId: string;
  label: string;
  username: string | null;
  isDemo: boolean;
};

type TokenRow = {
  id: string;
  owner_id: string;
  label: string;
  last_used_at: string | null;
  expires_at: string;
  revoked_at: string | null;
};

/**
 * Authenticate a `Bearer ptx_...` extension token via the service-role client.
 * Every downstream query MUST explicitly filter by `auth.userId`.
 * Never logs raw tokens.
 */
export async function authenticateExtensionRequest(
  request: NextRequest
): Promise<
  | { ok: true; auth: ExtensionAuthContext }
  | { ok: false; response: NextResponse }
> {
  const token = parseBearerToken(request.headers.get('authorization'));
  if (!token) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Sign in required.' },
        { status: 401, headers: EXTENSION_NO_STORE_HEADERS }
      )
    };
  }

  const tokenHash = hashExtensionToken(token);
  const admin = createAdminSupabaseClient();
  const { data: row, error } = await admin
    .from('extension_tokens')
    .select('id, owner_id, label, last_used_at, expires_at, revoked_at')
    .eq('token_hash', tokenHash)
    .maybeSingle();

  if (error) {
    console.error('[extension/auth] token lookup failed:', error.message);
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Something went wrong. Try again.' },
        { status: 500, headers: EXTENSION_NO_STORE_HEADERS }
      )
    };
  }

  const tokenRow = row as TokenRow | null;
  if (!tokenRow || !isExtensionTokenActive(tokenRow)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Extension token expired or revoked.' },
        { status: 401, headers: EXTENSION_NO_STORE_HEADERS }
      )
    };
  }

  const { data: profile } = await admin
    .from('profiles')
    .select('username, is_demo')
    .eq('id', tokenRow.owner_id)
    .maybeSingle();

  if (shouldTouchLastUsed(tokenRow.last_used_at)) {
    // Cheap throttled touch (at most once per hour); never fail the request on update error.
    void admin
      .from('extension_tokens')
      .update({ last_used_at: new Date().toISOString() })
      .eq('id', tokenRow.id)
      .then(() => undefined, () => undefined);
  }

  return {
    ok: true,
    auth: {
      admin,
      userId: tokenRow.owner_id,
      tokenId: tokenRow.id,
      label: tokenRow.label,
      username: typeof profile?.username === 'string' ? profile.username : null,
      isDemo: profile?.is_demo === true
    }
  };
}
