import { NextRequest, NextResponse } from 'next/server';
import sharp from 'sharp';

import { SafeFetchError, assertSafeUrl, safeFetch } from '@/lib/net/safeFetch';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getCachedThumb, setCachedThumb } from '@/lib/thumbCache';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MAX_BYTES = 8 * 1024 * 1024;
const UUID = /^[0-9a-f-]{36}$/i;

// The `v` query param changes whenever the stored URL does, so long caching is safe.
const CACHE_HEADER = 'private, max-age=604800, stale-while-revalidate=86400';

// These CDNs refuse datacentre IPs. Sending the browser straight there avoids
// a multi-second server timeout on every uncached request.
const BROWSER_ONLY_HOSTS = [/(^|\.)bigw\.com\.au$/, /(^|\.)woolworths\.media$/, /(^|\.)woolworths\.com\.au$/];

function isHttps(raw: string): boolean {
  try {
    return new URL(raw).protocol === 'https:';
  } catch {
    return false;
  }
}

function redirectToSource(url: string): NextResponse {
  const response = NextResponse.redirect(url, 302);
  response.headers.set('Cache-Control', CACHE_HEADER);
  return response;
}

async function storedImageUrl(request: NextRequest): Promise<string | null | 'bad'> {
  const productId = request.nextUrl.searchParams.get('product') || '';
  const linkId = request.nextUrl.searchParams.get('link') || '';
  const supabase = await createServerSupabaseClient();

  if (productId) {
    if (!UUID.test(productId)) return 'bad';
    const { data, error } = await supabase
      .from('products')
      .select('image_url')
      .eq('id', productId)
      .maybeSingle();
    return error ? null : (data?.image_url as string | null) ?? null;
  }

  if (!UUID.test(linkId)) return 'bad';
  const { data, error } = await supabase
    .from('tracked_links')
    .select('image_url')
    .eq('id', linkId)
    .maybeSingle();
  return error ? null : (data?.image_url as string | null) ?? null;
}

export async function GET(request: NextRequest) {
  const imageUrl = await storedImageUrl(request);
  if (imageUrl === 'bad') {
    return new NextResponse('Bad request', { status: 400 });
  }
  if (!imageUrl || !isHttps(imageUrl)) {
    return new NextResponse('Not found', { status: 404 });
  }

  // Reject internal/reserved targets outright (never bounce the browser there either).
  try {
    await assertSafeUrl(imageUrl);
  } catch (err) {
    if (err instanceof SafeFetchError && (err.code === 'BLOCKED_ADDRESS' || err.code === 'BAD_URL' || err.code === 'BAD_PROTOCOL')) {
      return new NextResponse('Not found', { status: 404 });
    }
    return redirectToSource(imageUrl);
  }

  const host = new URL(imageUrl).hostname.toLowerCase();
  // A redirect sends the browser to a host that answers with an error page.
  // That shows up as a failed image. The card uses a placeholder instead.
  if (BROWSER_ONLY_HOSTS.some((pattern) => pattern.test(host))) {
    return new NextResponse('Not found', { status: 404 });
  }

  // Same picture, already resized by this instance: skip the download and sharp.
  const cached = getCachedThumb(imageUrl);
  if (cached) {
    return pngResponse(cached);
  }

  let input: Buffer;
  try {
    const result = await safeFetch(imageUrl, {
      maxBytes: MAX_BYTES,
      maxRedirects: 3,
      timeoutMs: 8_000,
      headers: {
        Accept: 'image/png,image/webp,image/jpeg,image/*;q=0.8',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
        'Accept-Language': 'en-AU,en;q=0.9'
      }
    });
    input = result.body;
  } catch (err) {
    if (err instanceof SafeFetchError && err.code === 'BLOCKED_ADDRESS') {
      // A redirect hop pointed somewhere internal: refuse rather than bounce.
      return new NextResponse('Not found', { status: 404 });
    }
    return redirectToSource(imageUrl);
  }
  if (input.length === 0) {
    return redirectToSource(imageUrl);
  }

  let output: Buffer;
  try {
    output = await sharp(input, { animated: false })
      .rotate()
      .ensureAlpha()
      .trim({ threshold: 18 })
      .resize(320, 320, { fit: 'inside', withoutEnlargement: true })
      .png()
      .toBuffer();
  } catch {
    try {
      output = await sharp(input, { animated: false })
        .rotate()
        .resize(320, 320, { fit: 'inside', withoutEnlargement: true })
        .png()
        .toBuffer();
    } catch {
      return redirectToSource(imageUrl);
    }
  }

  setCachedThumb(imageUrl, output);
  return pngResponse(output);
}

function pngResponse(output: Buffer): NextResponse {
  return new NextResponse(new Uint8Array(output), {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': CACHE_HEADER
    }
  });
}
