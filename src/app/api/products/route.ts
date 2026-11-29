import { NextRequest, NextResponse } from 'next/server';

import { consumeAuthRateLimit } from '@/lib/auth';
import { getWritableApiAuth } from '@/lib/demoGuard';
import { escapeLike } from '@/lib/escapeLike';
import { cleanHttpUrl } from '@/lib/productUrl';
import { detectRetailer, isValidHttpUrl } from '@/lib/retailer';
import { clampText, isUuid } from '@/lib/validate';

export const dynamic = 'force-dynamic';

type IncomingLink = { url?: string; retailer?: string };

export async function POST(request: NextRequest) {
  try {
    const guard = await getWritableApiAuth();
    if (!guard.ok) return guard.response;
    const auth = guard.auth;
    const allowed = await consumeAuthRateLimit(
      request,
      'write',
      `${auth.userId}:products`,
      60,
      3600,
      true
    );
    if (!allowed) {
      return NextResponse.json({ error: 'Too many changes. Try again later.' }, { status: 429 });
    }
    const body = (await request.json().catch(() => ({}))) as {
      name?: string;
      categoryId?: string | null;
      newCategoryName?: string | null;
      targetPrice?: string | number | null;
      links?: IncomingLink[];
      imageUrl?: string | null;
    };

    const rawName = typeof body.name === 'string' ? body.name.trim() : '';
    if (!rawName) {
      return NextResponse.json({ error: 'Product name is required.' }, { status: 400 });
    }
    const name = clampText(rawName, 200);
    if (!name) {
      return NextResponse.json({ error: 'Product name must be 200 characters or less.' }, { status: 400 });
    }

    const rawLinks = Array.isArray(body.links) ? body.links : [];
    if (rawLinks.length > 20) {
      return NextResponse.json({ error: 'Add at most 20 links at once.' }, { status: 400 });
    }

    const cleanedLinks = rawLinks
      .map((link) => ({
        url: typeof link?.url === 'string' ? link.url.trim() : '',
        retailer: typeof link?.retailer === 'string' ? link.retailer.trim() : ''
      }))
      .filter((link) => link.url.length > 0);

    const tooLongUrl = cleanedLinks.find((link) => link.url.length > 2048);
    if (tooLongUrl) {
      return NextResponse.json({ error: 'Link URL must be 2048 characters or less.' }, { status: 400 });
    }

    const invalid = cleanedLinks.find((link) => !isValidHttpUrl(link.url));
    if (invalid) {
      return NextResponse.json({ error: `Not a valid link: ${invalid.url}` }, { status: 400 });
    }

    const tooLongRetailer = cleanedLinks.find((link) => link.retailer.length > 80);
    if (tooLongRetailer) {
      return NextResponse.json({ error: 'Retailer name must be 80 characters or less.' }, { status: 400 });
    }

    const { supabase, userId } = auth;

    if (cleanedLinks.length > 0) {
      const candidates = cleanedLinks.flatMap((link) => [link.url, cleanHttpUrl(link.url) || link.url]);
      const { data: duplicate } = await supabase
        .from('tracked_links')
        .select('id, products!inner(owner_id)')
        .eq('products.owner_id', userId)
        .in('url', candidates)
        .limit(1);
      if (duplicate && duplicate.length > 0) {
        return NextResponse.json({ error: "You're already tracking this.", code: 'duplicate' }, { status: 409 });
      }
    }

    let categoryId = body.categoryId || null;
    const rawNewCategoryName = typeof body.newCategoryName === 'string' ? body.newCategoryName.trim() : '';
    if (rawNewCategoryName && !clampText(rawNewCategoryName, 60)) {
      return NextResponse.json({ error: 'Category name must be 60 characters or less.' }, { status: 400 });
    }
    const newCategoryName = rawNewCategoryName;

    if (categoryId) {
      if (!isUuid(categoryId)) {
        return NextResponse.json({ error: 'Category not found.' }, { status: 404 });
      }
      const { data: ownedCategory } = await supabase
        .from('categories')
        .select('id')
        .eq('id', categoryId)
        .eq('owner_id', userId)
        .maybeSingle();
      if (!ownedCategory) {
        return NextResponse.json({ error: 'Category not found.' }, { status: 404 });
      }
    }

    if (!categoryId && newCategoryName) {
      const { data: existing } = await supabase
        .from('categories')
        .select('id')
        .eq('owner_id', userId)
        .ilike('name', escapeLike(newCategoryName))
        .maybeSingle();

      if (existing) {
        categoryId = existing.id;
      } else {
        const { data: created, error: categoryError } = await supabase
          .from('categories')
          .insert({ name: newCategoryName, owner_id: userId })
          .select('id')
          .single();

        if (categoryError) {
          console.error('[products]', categoryError.message);
          return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
        }
        categoryId = created.id;
      }
    }

    const targetPriceRaw = body.targetPrice;
    const targetPrice =
      targetPriceRaw === null || targetPriceRaw === undefined || targetPriceRaw === ''
        ? null
        : Number(targetPriceRaw);

    if (targetPrice !== null && !Number.isFinite(targetPrice)) {
      return NextResponse.json({ error: 'Goal price must be a number.' }, { status: 400 });
    }
    if (targetPrice !== null && (targetPrice < 0 || targetPrice > 1_000_000)) {
      return NextResponse.json(
        { error: 'Goal price must be between 0 and 1,000,000.' },
        { status: 400 }
      );
    }

    const rawImage = typeof body.imageUrl === 'string' ? body.imageUrl.trim() : '';
    if (rawImage.length > 2048) {
      return NextResponse.json({ error: 'Image URL must be 2048 characters or less.' }, { status: 400 });
    }
    const imageUrl =
      rawImage.startsWith('https://') && isValidHttpUrl(rawImage) ? rawImage : null;

    const { data: product, error: productError } = await supabase
      .from('products')
      .insert({
        name,
        category_id: categoryId,
        target_price: targetPrice,
        owner_id: userId,
        ...(imageUrl ? { image_url: imageUrl } : {})
      })
      .select('id')
      .single();

    if (productError) {
      console.error('[products]', productError.message);
      return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
    }

    if (cleanedLinks.length > 0) {
      const rows = cleanedLinks.map((link) => ({
        product_id: product.id,
        url: link.url,
        retailer: link.retailer || detectRetailer(link.url) || 'Unknown shop',
        is_active: true
      }));

      const { error: linkError } = await supabase.from('tracked_links').insert(rows);
      if (linkError) {
        console.error('[products]', linkError.message);
        return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
      }
    }

    return NextResponse.json({ ok: true, productId: product.id });
  } catch (error) {
    console.error('[products]', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
  }
}
