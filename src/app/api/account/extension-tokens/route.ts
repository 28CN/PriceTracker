import { NextRequest, NextResponse } from 'next/server';

import { getApiAuth } from '@/lib/auth';
import { getWritableApiAuth } from '@/lib/demoGuard';
import { EXTENSION_NO_STORE_HEADERS } from '@/lib/extensionAuth';
import { isUuid } from '@/lib/validate';

export const dynamic = 'force-dynamic';

const GENERIC_ERROR = 'Something went wrong. Try again.';

export async function GET() {
  const auth = await getApiAuth();
  if (!auth) {
    return NextResponse.json(
      { error: 'Sign in required.' },
      { status: 401, headers: EXTENSION_NO_STORE_HEADERS }
    );
  }

  try {
    const nowIso = new Date().toISOString();
    const { data, error } = await auth.supabase
      .from('extension_tokens')
      .select('id, label, created_at, last_used_at, expires_at')
      .eq('owner_id', auth.userId)
      .is('revoked_at', null)
      .gt('expires_at', nowIso)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('[account/extension-tokens] GET failed:', error.message);
      return NextResponse.json(
        { error: GENERIC_ERROR },
        { status: 500, headers: EXTENSION_NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        tokens: ((data ?? []) as Array<{
          id: string;
          label: string;
          created_at: string;
          last_used_at: string | null;
          expires_at: string;
        }>).map((row) => ({
          id: row.id,
          label: row.label,
          createdAt: row.created_at,
          lastUsedAt: row.last_used_at,
          expiresAt: row.expires_at
        }))
      },
      { headers: EXTENSION_NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error('[account/extension-tokens] GET failed:', err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: GENERIC_ERROR },
      { status: 500, headers: EXTENSION_NO_STORE_HEADERS }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const guard = await getWritableApiAuth();
  if (!guard.ok) return guard.response;
  const auth = guard.auth;

  const body = (await request.json().catch(() => ({}))) as { id?: unknown };
  const tokenId = typeof body.id === 'string' ? body.id.trim() : '';
  if (!isUuid(tokenId)) {
    return NextResponse.json(
      { error: 'Token not found.' },
      { status: 400, headers: EXTENSION_NO_STORE_HEADERS }
    );
  }

  try {
    const { error } = await auth.supabase
      .from('extension_tokens')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', tokenId)
      .eq('owner_id', auth.userId)
      .is('revoked_at', null);

    if (error) {
      console.error('[account/extension-tokens] DELETE failed:', error.message);
      return NextResponse.json(
        { error: GENERIC_ERROR },
        { status: 500, headers: EXTENSION_NO_STORE_HEADERS }
      );
    }

    return NextResponse.json({ ok: true }, { headers: EXTENSION_NO_STORE_HEADERS });
  } catch (err) {
    console.error('[account/extension-tokens] DELETE failed:', err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: GENERIC_ERROR },
      { status: 500, headers: EXTENSION_NO_STORE_HEADERS }
    );
  }
}
