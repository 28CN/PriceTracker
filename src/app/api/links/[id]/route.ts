import { NextResponse } from 'next/server';

import { getWritableApiAuth } from '@/lib/demoGuard';
import { detectRetailer, isValidHttpUrl } from '@/lib/retailer';
import { isMissingRemovedAt } from '@/lib/removedLinks';
import { clampText, isUuid } from '@/lib/validate';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    const guard = await getWritableApiAuth();
    if (!guard.ok) return guard.response;
    const auth = guard.auth;
    if (!isUuid(id)) {
      return NextResponse.json({ error: 'Not found.' }, { status: 404 });
    }
    const body = (await request.json().catch(() => ({}))) as {
      isActive?: boolean;
      url?: string;
      retailer?: string;
    };

    const patch: Record<string, unknown> = {};

    if (typeof body.isActive === 'boolean') {
      patch.is_active = body.isActive;
    }

    if (body.url !== undefined) {
      const url = String(body.url).trim();
      if (url.length > 2048) {
        return NextResponse.json({ error: 'Link URL must be 2048 characters or less.' }, { status: 400 });
      }
      if (!isValidHttpUrl(url)) {
        return NextResponse.json({ error: `Not a valid link: ${url}` }, { status: 400 });
      }
      patch.url = url;
      if (body.retailer === undefined) {
        patch.retailer = detectRetailer(url) || 'Unknown shop';
      }
    }

    if (body.retailer !== undefined) {
      const retailer = String(body.retailer).trim();
      if (retailer && !clampText(retailer, 80)) {
        return NextResponse.json({ error: 'Retailer name must be 80 characters or less.' }, { status: 400 });
      }
      patch.retailer = retailer || 'Unknown shop';
    }

    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ error: 'Nothing to update.' }, { status: 400 });
    }

    const { supabase } = auth;
    const { data: before } = await supabase
      .from('tracked_links')
      .select('url, is_active')
      .eq('id', id)
      .maybeSingle();

    const { error } = await supabase.from('tracked_links').update(patch).eq('id', id);

    if (error) {
      console.error('[links/[id]]', error.message);
      return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
    }

    // A replaced or disabled link makes its old problem notices moot.
    const urlChanged = typeof patch.url === 'string' && before && patch.url !== before.url;
    const disabled = patch.is_active === false && before?.is_active !== false;
    if (urlChanged || disabled) {
      const { error: noticeError } = await supabase
        .from('crawl_events')
        .update({ is_read: true })
        .eq('link_id', id)
        .eq('is_read', false);
      if (noticeError) {
        console.error('[links] could not clear notices:', noticeError.message);
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('[links/[id]]', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    const guard = await getWritableApiAuth();
    if (!guard.ok) return guard.response;
    const auth = guard.auth;
    if (!isUuid(id)) {
      return NextResponse.json({ error: 'Not found.' }, { status: 404 });
    }
    // Soft delete: keep the row and its price_history; hide it via removed_at.
    const { error } = await auth.supabase
      .from('tracked_links')
      .update({ removed_at: new Date().toISOString() })
      .eq('id', id);

    if (error && isMissingRemovedAt(error)) {
      // Migration not applied yet: refuse rather than hard-delete (which would cascade into price_history).
      return NextResponse.json({ error: 'Removing shop links is not available yet. Try again shortly.' }, { status: 503 });
    }

    if (error) {
      console.error('[links/[id]]', error.message);
      return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('[links/[id]]', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
  }
}
