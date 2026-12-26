import { NextResponse } from 'next/server';

import { consumeAuthRateLimit, getApiAuth } from '@/lib/auth';
import { brandKey } from '@/lib/dealMatch';
import { getWritableApiAuth } from '@/lib/demoGuard';
import { loadFollows } from '@/lib/followsData';

export const dynamic = 'force-dynamic';

type PrefRow = {
  brand_key: string;
  label: string;
  auto_add?: boolean | null;
};

/** Signed-in user's followed series and recent matching shop finds (last 60 days, max 60). */
export async function GET() {
  try {
    const auth = await getApiAuth();
    if (!auth) {
      return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
    }
    const { supabase, userId } = auth;

    const result = await loadFollows(supabase, userId);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 500 });
    }

    return NextResponse.json(result.data);
  } catch (error) {
    console.error('[follows] GET failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Could not load followed series.' }, { status: 500 });
  }
}

/** Follow a series or keyword: { label }. Reuses deal_brand_prefs with state='follow'. */
export async function POST(request: Request) {
  try {
    const guard = await getWritableApiAuth();
    if (!guard.ok) return guard.response;
    const allowed = await consumeAuthRateLimit(
      request as Parameters<typeof consumeAuthRateLimit>[0],
      'write',
      `${guard.auth.userId}:follows`,
      30,
      3600,
      true
    );
    if (!allowed) {
      return NextResponse.json({ error: 'Too many changes. Try again later.' }, { status: 429 });
    }
    const { supabase, userId } = guard.auth;

    const body = (await request.json().catch(() => null)) as { label?: unknown } | null;
    const label = typeof body?.label === 'string' ? body.label.trim().slice(0, 40) : '';
    const key = label ? brandKey(label) : null;
    if (!key) {
      return NextResponse.json({ error: 'Enter a series or brand name.' }, { status: 400 });
    }

    const { data, error } = await supabase
      .from('deal_brand_prefs')
      .upsert({
        user_id: userId,
        brand_key: key,
        label,
        state: 'follow',
        updated_at: new Date().toISOString()
      })
      .select('brand_key, label, auto_add')
      .single();

    if (error) {
      const limit = /brand limit/.test(error.message);
      return NextResponse.json(
        { error: limit ? 'Too many followed series.' : 'Could not save.' },
        { status: limit ? 409 : 500 }
      );
    }

    const saved = data as PrefRow | null;
    return NextResponse.json({
      ok: true,
      follow: {
        key: saved?.brand_key ?? key,
        label: saved?.label ?? label,
        autoAdd: saved?.auto_add === true
      }
    });
  } catch (error) {
    console.error('[follows] POST failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Could not save.' }, { status: 500 });
  }
}

/** Toggle auto-add for a followed series: { key, autoAdd: boolean }. */
export async function PATCH(request: Request) {
  try {
    const guard = await getWritableApiAuth();
    if (!guard.ok) return guard.response;
    const { supabase, userId } = guard.auth;

    const body = (await request.json().catch(() => null)) as {
      key?: unknown;
      autoAdd?: unknown;
    } | null;
    const rawKey = typeof body?.key === 'string' ? body.key.trim() : '';
    const key = rawKey ? brandKey(rawKey) : null;
    if (!key || typeof body?.autoAdd !== 'boolean') {
      return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
    }

    const { data, error } = await supabase
      .from('deal_brand_prefs')
      .update({ auto_add: body.autoAdd, updated_at: new Date().toISOString() })
      .eq('user_id', userId)
      .eq('brand_key', key)
      .eq('state', 'follow')
      .select('brand_key, label, auto_add')
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: 'Could not update auto-add.' }, { status: 500 });
    }
    if (!data) {
      return NextResponse.json({ error: 'Series not followed.' }, { status: 404 });
    }

    const saved = data as PrefRow;
    return NextResponse.json({
      ok: true,
      follow: {
        key: saved.brand_key,
        label: saved.label,
        autoAdd: saved.auto_add === true
      }
    });
  } catch (error) {
    console.error('[follows] PATCH failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Could not update auto-add.' }, { status: 500 });
  }
}

/** Unfollow a series: DELETE /api/follows?key=... (shared finds remain). */
export async function DELETE(request: Request) {
  try {
    const guard = await getWritableApiAuth();
    if (!guard.ok) return guard.response;
    const { supabase, userId } = guard.auth;

    const rawKey = new URL(request.url).searchParams.get('key') || '';
    const key = rawKey ? brandKey(rawKey) : null;
    if (!key) {
      return NextResponse.json({ error: 'Invalid series key.' }, { status: 400 });
    }

    const { error } = await supabase
      .from('deal_brand_prefs')
      .delete()
      .eq('user_id', userId)
      .eq('brand_key', key)
      .eq('state', 'follow');

    if (error) {
      return NextResponse.json({ error: 'Could not remove follow.' }, { status: 500 });
    }

    return NextResponse.json({ ok: true, key });
  } catch (error) {
    console.error('[follows] DELETE failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Could not remove follow.' }, { status: 500 });
  }
}
