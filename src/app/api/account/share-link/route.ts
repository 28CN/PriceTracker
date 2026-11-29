import { NextRequest, NextResponse } from 'next/server';

import { consumeAuthRateLimit, getApiAuth } from '@/lib/auth';
import { getWritableApiAuth } from '@/lib/demoGuard';
import { hashShareToken, newShareToken } from '@/lib/shareLink';
import { absoluteUrl } from '@/lib/siteUrl';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store' };
const GENERIC_ERROR = 'Something went wrong. Try again.';

export async function GET() {
  const auth = await getApiAuth();
  if (!auth) {
    return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
  }

  try {
    const { data, error } = await auth.supabase
      .from('share_links')
      .select('created_at, last_viewed_at')
      .eq('owner_id', auth.userId)
      .is('revoked_at', null)
      .maybeSingle();

    if (error) {
      console.error('[account/share-link] GET failed:', error.message);
      return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 });
    }

    return NextResponse.json(
      {
        active: Boolean(data),
        createdAt: data?.created_at ?? null,
        lastViewedAt: data?.last_viewed_at ?? null
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error('[account/share-link] GET failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const guard = await getWritableApiAuth();
  if (!guard.ok) return guard.response;
  const auth = guard.auth;

  const allowed = await consumeAuthRateLimit(
    request,
    'write',
    `${auth.userId}:share-link`,
    10,
    3600,
    true
  );
  if (!allowed) {
    return NextResponse.json(
      { error: 'Too many link changes. Try again later.' },
      { status: 429 }
    );
  }

  try {
    const admin = createAdminSupabaseClient();
    const { error: revokeError } = await admin
      .from('share_links')
      .update({ revoked_at: new Date().toISOString() })
      .eq('owner_id', auth.userId)
      .is('revoked_at', null);

    if (revokeError) {
      console.error('[account/share-link] revoke failed:', revokeError.message);
      return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 });
    }

    const token = newShareToken();
    const tokenHash = hashShareToken(token);
    const { error: insertError } = await admin.from('share_links').insert({
      owner_id: auth.userId,
      token_hash: tokenHash
    });

    if (insertError) {
      console.error('[account/share-link] insert failed:', insertError.message);
      return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 });
    }

    return NextResponse.json(
      { url: absoluteUrl(`/s/${token}`) },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error('[account/share-link] POST failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 });
  }
}

export async function DELETE() {
  const guard = await getWritableApiAuth();
  if (!guard.ok) return guard.response;
  const auth = guard.auth;

  try {
    const admin = createAdminSupabaseClient();
    const { error } = await admin
      .from('share_links')
      .update({ revoked_at: new Date().toISOString() })
      .eq('owner_id', auth.userId)
      .is('revoked_at', null);

    if (error) {
      console.error('[account/share-link] DELETE failed:', error.message);
      return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 });
    }

    return NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
  } catch (err) {
    console.error('[account/share-link] DELETE failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 });
  }
}
