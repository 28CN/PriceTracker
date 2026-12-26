import { NextResponse } from 'next/server';

import { getApiAuth } from '@/lib/auth';
import { toNumber } from '@/lib/format';
import { exportFilename, exportListCsv, type ExportLinkStats } from '@/lib/listCsv';
import { fetchProducts } from '@/lib/queries';

export const dynamic = 'force-dynamic';

const GENERIC_ERROR = 'Something went wrong. Try again.';

type RawLinkStat = {
  link_id: string;
  all_time_low: number | string | null;
  avg_90d: number | string | null;
};

export async function GET() {
  const auth = await getApiAuth();
  if (!auth) {
    return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
  }

  try {
    const products = await fetchProducts(auth.supabase, auth.userId, { includeCheckStates: false });
    const linkIds = products.flatMap((product) => product.links.map((link) => link.id));
    const statsByLink = new Map<string, ExportLinkStats>();

    if (linkIds.length > 0) {
      const { data, error } = await auth.supabase
        .from('price_link_stats')
        .select('link_id, all_time_low, avg_90d')
        .in('link_id', linkIds);

      if (!error && Array.isArray(data)) {
        for (const row of data as RawLinkStat[]) {
          if (typeof row.link_id !== 'string') continue;
          statsByLink.set(row.link_id, {
            usualPrice: toNumber(row.avg_90d),
            lowestEver: toNumber(row.all_time_low)
          });
        }
      }
    }

    const csv = exportListCsv(products, statsByLink);
    const filename = exportFilename();

    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'private, no-store'
      }
    });
  } catch (err) {
    console.error('[list/export] GET failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 });
  }
}
