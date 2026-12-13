import { NextRequest, NextResponse } from 'next/server';

import {
  authenticateExtensionRequest,
  EXTENSION_NO_STORE_HEADERS
} from '@/lib/extensionAuth';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const result = await authenticateExtensionRequest(request);
  if (!result.ok) return result.response;

  const { admin, tokenId, userId } = result.auth;
  const { error } = await admin
    .from('extension_tokens')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', tokenId)
    .eq('owner_id', userId)
    .is('revoked_at', null);

  if (error) {
    console.error('[extension/revoke] failed:', error.message);
    return NextResponse.json(
      { error: 'Something went wrong. Try again.' },
      { status: 500, headers: EXTENSION_NO_STORE_HEADERS }
    );
  }

  return NextResponse.json({ ok: true }, { headers: EXTENSION_NO_STORE_HEADERS });
}
