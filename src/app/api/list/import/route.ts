import { NextRequest, NextResponse } from 'next/server';

import { loadArchivedProductIds } from '@/lib/archivedProducts';
import { consumeAuthRateLimit } from '@/lib/auth';
import { createProductWithLinks, validateProductInput } from '@/lib/createProduct';
import { getWritableApiAuth } from '@/lib/demoGuard';
import { MAX_IMPORT_BYTES, parseListCsv, utf8ByteLength } from '@/lib/listCsv';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store' };
const GENERIC_ERROR = 'Something went wrong. Try again.';

type ImportFailure = { row: number; reason: string };

async function readCsvBody(
  request: NextRequest
): Promise<{ ok: true; csv: string } | { ok: false; status: number; error: string }> {
  const contentType = (request.headers.get('content-type') || '').toLowerCase();
  const rawText = await request.text();

  if (contentType.includes('application/json')) {
    // Bound raw JSON payload before parsing (JSON escaping can expand UTF-8 text slightly).
    if (utf8ByteLength(rawText) > MAX_IMPORT_BYTES * 2) {
      return { ok: false, status: 400, error: 'File is too large (max 200 KB).' };
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return { ok: false, status: 400, error: 'Invalid request body.' };
    }
    const csv =
      parsed && typeof parsed === 'object' && typeof (parsed as { csv?: unknown }).csv === 'string'
        ? (parsed as { csv: string }).csv
        : null;
    if (csv === null) {
      return { ok: false, status: 400, error: 'CSV content is required.' };
    }
    return { ok: true, csv };
  }

  return { ok: true, csv: rawText };
}

export async function POST(request: NextRequest) {
  const guard = await getWritableApiAuth();
  if (!guard.ok) return guard.response;
  const auth = guard.auth;

  const allowed = await consumeAuthRateLimit(
    request,
    'write',
    `${auth.userId}:list-import`,
    10,
    3600,
    true
  );
  if (!allowed) {
    return NextResponse.json(
      { error: 'Too many imports. Try again later.' },
      { status: 429, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const body = await readCsvBody(request);
    if (!body.ok) {
      return NextResponse.json({ error: body.error }, { status: body.status, headers: NO_STORE_HEADERS });
    }

    const parsed = parseListCsv(body.csv);
    if (parsed.error) {
      return NextResponse.json({ error: parsed.error }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const failed: ImportFailure[] = parsed.rows
      .filter((row) => row.error !== null)
      .map((row) => ({ row: row.row, reason: row.error! }));

    if (parsed.groups.length === 0) {
      return NextResponse.json(
        { created: 0, skipped: 0, failed },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    const { supabase, userId } = auth;
    const [existingProductsRes, existingCategoriesRes, archivedIds] = await Promise.all([
      supabase.from('products').select('id, name').eq('owner_id', userId),
      supabase.from('categories').select('id, name').eq('owner_id', userId),
      loadArchivedProductIds(supabase, userId)
    ]);

    if (existingProductsRes.error) {
      console.error('[list/import] could not read products:', existingProductsRes.error.message);
      return NextResponse.json({ error: GENERIC_ERROR }, { status: 500, headers: NO_STORE_HEADERS });
    }
    if (existingCategoriesRes.error) {
      console.error('[list/import] could not read categories:', existingCategoriesRes.error.message);
      return NextResponse.json({ error: GENERIC_ERROR }, { status: 500, headers: NO_STORE_HEADERS });
    }

    const existingNames = new Set(
      ((existingProductsRes.data ?? []) as Array<{ id?: unknown; name?: unknown }>)
        .filter((row) => !(typeof row.id === 'string' && archivedIds.has(row.id)))
        .map((row) => (typeof row.name === 'string' ? row.name.trim() : ''))
        .filter(Boolean)
    );

    const categoryByLower = new Map<string, string>();
    for (const row of (existingCategoriesRes.data ?? []) as Array<{ id?: unknown; name?: unknown }>) {
      if (typeof row.id === 'string' && typeof row.name === 'string') {
        categoryByLower.set(row.name.trim().toLowerCase(), row.id);
      }
    }

    let created = 0;
    let skipped = 0;

    for (const group of parsed.groups) {
      if (existingNames.has(group.name)) {
        skipped += 1;
        continue;
      }

      const matchedCategoryId = group.category
        ? (categoryByLower.get(group.category.toLowerCase()) ?? null)
        : null;

      const validated = validateProductInput({
        name: group.name,
        categoryId: matchedCategoryId,
        targetPrice: group.targetPrice,
        links: group.links.map((link) => ({ url: link.url, retailer: link.retailer }))
      });

      if (!validated.ok) {
        failed.push({ row: group.rows[0], reason: validated.error });
        continue;
      }

      const result = await createProductWithLinks(supabase, userId, validated.data, {
        verifiedCategoryId: true
      });

      if (!result.ok) {
        failed.push({ row: group.rows[0], reason: result.error });
        continue;
      }

      created += 1;
      existingNames.add(group.name);
    }

    failed.sort((a, b) => a.row - b.row);

    return NextResponse.json(
      { created, skipped, failed },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error('[list/import] POST failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: GENERIC_ERROR }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
