import { NextRequest, NextResponse } from 'next/server';

import { consumeAuthRateLimit } from '@/lib/auth';
import { getWritableApiAuth } from '@/lib/demoGuard';
import { EXTENSION_NO_STORE_HEADERS } from '@/lib/extensionAuth';
import {
  hashExtensionToken,
  MAX_ACTIVE_EXTENSION_TOKENS,
  newExtensionToken,
  sanitizeTokenLabel,
  tokenIdsToEvict
} from '@/lib/extensionToken';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

const GENERIC_ERROR = 'Something went wrong. Try again.';

export async function POST(request: NextRequest) {
  const guard = await getWritableApiAuth();
  if (!guard.ok) return guard.response;
  const auth = guard.auth;

  const allowed = await consumeAuthRateLimit(
    request,
    'write',
    `${auth.userId}:ext-connect`,
    20,
    3600,
    true
  );
  if (!allowed) {
    return NextResponse.json(
      { error: 'Too many connection attempts. Try again later.' },
      { status: 429, headers: EXTENSION_NO_STORE_HEADERS }
    );
  }

  try {
    const body = (await request.json().catch(() => ({}))) as { label?: unknown };
    const label = sanitizeTokenLabel(body?.label);
    const renew =
      request.nextUrl.searchParams.has('renew') &&
      request.nextUrl.searchParams.get('renew') !== '0' &&
      request.nextUrl.searchParams.get('renew') !== 'false';

    const admin = createAdminSupabaseClient();
    const nowIso = new Date().toISOString();

    const { data: activeRows, error: listError } = await admin
      .from('extension_tokens')
      .select('id, label, created_at')
      .eq('owner_id', auth.userId)
      .is('revoked_at', null)
      .gt('expires_at', nowIso)
      .order('created_at', { ascending: true });

    if (listError) {
      console.error('[extension/connect] list failed:', listError.message);
      return NextResponse.json(
        { error: GENERIC_ERROR },
        { status: 500, headers: EXTENSION_NO_STORE_HEADERS }
      );
    }

    const active = (activeRows ?? []) as Array<{ id: string; label: string; created_at: string }>;
    const toRevoke = new Set<string>();

    if (renew) {
      for (const row of active) {
        if (row.label === label) toRevoke.add(row.id);
      }
    }

    const remaining = active.filter((row) => !toRevoke.has(row.id));
    for (const id of tokenIdsToEvict(remaining, MAX_ACTIVE_EXTENSION_TOKENS)) {
      toRevoke.add(id);
    }

    if (toRevoke.size > 0) {
      const { error: revokeError } = await admin
        .from('extension_tokens')
        .update({ revoked_at: nowIso })
        .eq('owner_id', auth.userId)
        .in('id', [...toRevoke]);

      if (revokeError) {
        console.error('[extension/connect] evict failed:', revokeError.message);
        return NextResponse.json(
          { error: GENERIC_ERROR },
          { status: 500, headers: EXTENSION_NO_STORE_HEADERS }
        );
      }
    }

    const token = newExtensionToken();
    const tokenHash = hashExtensionToken(token);

    const { error: insertError } = await admin.from('extension_tokens').insert({
      owner_id: auth.userId,
      token_hash: tokenHash,
      label
    });

    if (insertError) {
      console.error('[extension/connect] insert failed:', insertError.message);
      return NextResponse.json(
        { error: GENERIC_ERROR },
        { status: 500, headers: EXTENSION_NO_STORE_HEADERS }
      );
    }

    const { data: profile } = await admin
      .from('profiles')
      .select('username')
      .eq('id', auth.userId)
      .maybeSingle();

    return NextResponse.json(
      {
        ok: true,
        token,
        username: typeof profile?.username === 'string' ? profile.username : null,
        label
      },
      { headers: EXTENSION_NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error('[extension/connect] POST failed:', err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: GENERIC_ERROR },
      { status: 500, headers: EXTENSION_NO_STORE_HEADERS }
    );
  }
}
