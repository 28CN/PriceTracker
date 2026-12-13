import { NextRequest, NextResponse } from 'next/server';

import {
  authenticateExtensionRequest,
  EXTENSION_NO_STORE_HEADERS
} from '@/lib/extensionAuth';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const result = await authenticateExtensionRequest(request);
  if (!result.ok) return result.response;

  return NextResponse.json(
    {
      ok: true,
      username: result.auth.username,
      readOnly: result.auth.isDemo
    },
    { headers: EXTENSION_NO_STORE_HEADERS }
  );
}
