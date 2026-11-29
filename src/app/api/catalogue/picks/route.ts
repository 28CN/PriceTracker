import { NextResponse, type NextRequest } from 'next/server';

import { aiRerank, filterAiPicks, type AiPickCandidate } from '@/lib/aiPicks';
import { consumeAuthRateLimit, getApiAuth } from '@/lib/auth';
import { getCatalogue, type CatalogueItem } from '@/lib/catalogue';
import { rulePicks, type RulePick } from '@/lib/picks';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

const CANDIDATE_LIMIT = 20;
const RETURN_LIMIT = 8;
const AI_RATE_LIMIT = 10;
const AI_RATE_WINDOW_SECONDS = 3600;

type RawProduct = {
  id: string;
  name: string;
};

type RawLink = {
  product_id: string;
  url: string | null;
};

function uniqueShops(item: CatalogueItem): string[] {
  const seen = new Set<string>();
  const shops: string[] = [];
  for (const link of item.links) {
    if (link.retailer && !seen.has(link.retailer)) {
      seen.add(link.retailer);
      shops.push(link.retailer);
    }
  }
  return shops;
}

export async function GET(request: NextRequest) {
  try {
    const auth = await getApiAuth();
    if (!auth) {
      return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
    }

    const { supabase, userId } = auth;

    const { data: rawProducts, error: productsError } = await supabase
      .from('products')
      .select('id, name')
      .eq('owner_id', userId)
      .order('name', { ascending: true });

    if (productsError) {
      return NextResponse.json({ error: 'Could not load your list.' }, { status: 500 });
    }

    const productRows = (rawProducts ?? []) as RawProduct[];
    const urlsByProduct = new Map<string, string[]>();

    if (productRows.length > 0) {
      const { data: rawLinks, error: linksError } = await supabase
        .from('tracked_links')
        .select('product_id, url')
        .in(
          'product_id',
          productRows.map((product) => product.id)
        );

      if (linksError) {
        return NextResponse.json({ error: 'Could not load your list.' }, { status: 500 });
      }

      for (const link of (rawLinks ?? []) as RawLink[]) {
        if (!link.url) continue;
        const bucket = urlsByProduct.get(link.product_id);
        if (bucket) bucket.push(link.url);
        else urlsByProduct.set(link.product_id, [link.url]);
      }
    }

    const products = productRows.map((product) => ({
      name: product.name,
      urls: urlsByProduct.get(product.id) ?? []
    }));

    const catalogue = getCatalogue();
    const itemById = new Map(catalogue.items.map((item) => [item.id, item]));
    const packById = new Map(catalogue.packs.map((pack) => [pack.id, pack]));

    const ruleCandidates = rulePicks({
      products,
      items: catalogue.items,
      packs: catalogue.packs,
      limit: CANDIDATE_LIMIT
    });

    let chosen: RulePick[] = ruleCandidates.slice(0, RETURN_LIMIT);
    let source: 'ai' | 'rules' = 'rules';

    if (process.env.AI_PICKS_ENABLED === '1' && ruleCandidates.length > 0) {
      const allowed = await consumeAuthRateLimit(
        request,
        'write',
        `${userId}:picks`,
        AI_RATE_LIMIT,
        AI_RATE_WINDOW_SECONDS,
        false
      );

      if (allowed) {
        const aiCandidates: AiPickCandidate[] = ruleCandidates
          .map((pick) => {
            const item = itemById.get(pick.itemId);
            if (!item) return null;
            const packName = packById.get(item.packIds[0] ?? '')?.name ?? '';
            return { itemId: item.id, name: item.name, pack: packName };
          })
          .filter((entry): entry is AiPickCandidate => entry !== null);

        try {
          const reranked = await aiRerank({
            productNames: products.map((product) => product.name),
            candidates: aiCandidates,
            limit: RETURN_LIMIT
          });
          const valid = reranked ? filterAiPicks(reranked, aiCandidates, RETURN_LIMIT) : null;
          if (valid && valid.length > 0) {
            chosen = valid;
            source = 'ai';
          }
        } catch {
          // Fall back silently to rule picks.
        }
      }
    }

    const picks = chosen
      .map((pick) => {
        const item = itemById.get(pick.itemId);
        if (!item) return null;
        return {
          itemId: item.id,
          name: item.name,
          image: item.image,
          shops: uniqueShops(item),
          reason: pick.reason
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
      .slice(0, RETURN_LIMIT);

    return NextResponse.json(
      { picks, source },
      { headers: { 'Cache-Control': 'private, max-age=300' } }
    );
  } catch {
    return NextResponse.json({ error: 'Could not load picks.' }, { status: 500 });
  }
}
