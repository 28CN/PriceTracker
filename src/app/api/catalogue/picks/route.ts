import { NextResponse, type NextRequest } from 'next/server';

import { aiRerank, filterAiPicks, type AiPickCandidate } from '@/lib/aiPicks';
import { filterOutArchived, loadArchivedProductIds } from '@/lib/archivedProducts';
import { consumeAuthRateLimit, getApiAuth } from '@/lib/auth';
import { getCatalogue, type CatalogueItem, type CatalogueLink } from '@/lib/catalogue';
import { isLinkPaused } from '@/lib/pausedShops';
import { loadDismissedPickIds } from '@/lib/pickDismissals';
import { rulePicks, type RulePick } from '@/lib/picks';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

const CANDIDATE_LIMIT = 32;
const RETURN_LIMIT = 32;
const AI_CANDIDATE_LIMIT = 20;
const AI_RETURN_LIMIT = 12;
const AI_RATE_LIMIT = 10;
const AI_RATE_WINDOW_SECONDS = 3600;

type RawProduct = {
  id: string;
  name: string;
  category_id?: string | null;
};

type RawCategory = {
  id: string;
  name: string;
};

type RawLink = {
  product_id: string;
  url: string | null;
  retailer?: string | null;
};

function activeLinksFor(item: CatalogueItem): CatalogueLink[] {
  return item.links.filter((link) => !isLinkPaused(link));
}

function uniqueShops(links: readonly CatalogueLink[]): string[] {
  const seen = new Set<string>();
  const shops: string[] = [];
  for (const link of links) {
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

    const [
      { data: rawProducts, error: productsError },
      { data: rawCategories, error: categoriesError },
      dismissedItemIds,
      archivedIds
    ] = await Promise.all([
      supabase
        .from('products')
        .select('id, name, category_id')
        .eq('owner_id', userId)
        .order('name', { ascending: true }),
      supabase.from('categories').select('id, name').eq('owner_id', userId),
      loadDismissedPickIds(supabase, userId),
      loadArchivedProductIds(supabase, userId)
    ]);

    if (productsError) {
      return NextResponse.json({ error: 'Could not load your list.' }, { status: 500 });
    }

    const categoryNameById = new Map<string, string>();
    if (!categoriesError && Array.isArray(rawCategories)) {
      for (const row of rawCategories as RawCategory[]) {
        if (row.id && row.name) categoryNameById.set(row.id, row.name);
      }
    }

    const productRows = filterOutArchived((rawProducts ?? []) as RawProduct[], archivedIds);
    const urlsByProduct = new Map<string, string[]>();
    const retailersByProduct = new Map<string, string[]>();

    if (productRows.length > 0) {
      const { data: rawLinks, error: linksError } = await supabase
        .from('tracked_links')
        .select('product_id, url, retailer, removed_at')
        .in(
          'product_id',
          productRows.map((product) => product.id)
        );

      if (linksError) {
        return NextResponse.json({ error: 'Could not load your list.' }, { status: 500 });
      }

      for (const link of (rawLinks ?? []) as Array<RawLink & { removed_at?: string | null }>) {
        if (link.removed_at) continue;
        if (link.url) {
          const bucket = urlsByProduct.get(link.product_id);
          if (bucket) bucket.push(link.url);
          else urlsByProduct.set(link.product_id, [link.url]);
        }
        if (link.retailer) {
          const rBucket = retailersByProduct.get(link.product_id);
          if (rBucket) rBucket.push(link.retailer);
          else retailersByProduct.set(link.product_id, [link.retailer]);
        }
      }
    }

    const products = productRows.map((product) => ({
      id: product.id,
      name: product.name,
      categoryName: product.category_id ? (categoryNameById.get(product.category_id) ?? null) : null,
      urls: urlsByProduct.get(product.id) ?? [],
      retailers: retailersByProduct.get(product.id) ?? []
    }));

    const catalogue = getCatalogue();
    const itemById = new Map(catalogue.items.map((item) => [item.id, item]));
    const packById = new Map(catalogue.packs.map((pack) => [pack.id, pack]));

    const ruleCandidates = rulePicks({
      products,
      items: catalogue.items,
      packs: catalogue.packs,
      limit: CANDIDATE_LIMIT,
      dismissedItemIds
    });

    const ruleById = new Map(ruleCandidates.map((pick) => [pick.itemId, pick]));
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
        const aiPool = ruleCandidates.slice(0, AI_CANDIDATE_LIMIT);
        const aiCandidates: AiPickCandidate[] = aiPool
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
            limit: AI_RETURN_LIMIT
          });
          const valid = reranked ? filterAiPicks(reranked, aiCandidates, AI_RETURN_LIMIT) : null;
          if (valid && valid.length > 0) {
            const seen = new Set(valid.map((p) => p.itemId));
            const enrichedAi: RulePick[] = valid.map((p) => {
              const base = ruleById.get(p.itemId);
              return {
                itemId: p.itemId,
                reason: p.reason,
                ...(base?.relatedProductId
                  ? {
                      relatedProductId: base.relatedProductId,
                      relatedProductName: base.relatedProductName
                    }
                  : {})
              };
            });
            const tail = ruleCandidates.filter((p) => !seen.has(p.itemId));
            chosen = [...enrichedAi, ...tail].slice(0, RETURN_LIMIT);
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
        const activeLinks = activeLinksFor(item);
        if (activeLinks.length === 0) return null;
        return {
          itemId: item.id,
          name: item.name,
          image: item.image,
          shops: uniqueShops(activeLinks),
          links: activeLinks.map((link) => ({
            retailer: link.retailer,
            url: link.url,
            price: link.price
          })),
          reason: pick.reason,
          ...(pick.relatedProductId
            ? {
                relatedProductId: pick.relatedProductId,
                relatedProductName: pick.relatedProductName ?? null
              }
            : {})
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
      .slice(0, RETURN_LIMIT);

    return NextResponse.json(
      { picks, source },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch {
    return NextResponse.json({ error: 'Could not load picks.' }, { status: 500 });
  }
}
