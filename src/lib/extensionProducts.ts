import { detectRetailer } from '@/lib/retailer';
import { rankProductsForLink, sameShopLink, type TrackCandidate } from '@/lib/trackLink';

export type ExtensionProductSuggestion = {
  id: string;
  name: string;
  /** Shop names already linked to this product, each once. */
  shops: string[];
  /** The product name looks like the page being viewed. */
  suggested: boolean;
  /** The product already has a link from the same shop as the page. */
  sameShop: boolean;
};

export const EXTENSION_PRODUCT_LIMIT = 6;

function shopNames(product: TrackCandidate): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const link of product.links) {
    const name = (link.retailer || detectRetailer(link.url) || '').trim();
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}

/**
 * The short list of the user's own products shown by "Add to existing" in the
 * shop panel. Same ranking as the /track picker, trimmed to a few rows.
 * An empty query suggests close name matches first, then the newest products.
 */
export function suggestProductsForExtension(
  candidates: readonly TrackCandidate[],
  options: { query?: string; url?: string | null; name?: string | null },
  limit = EXTENSION_PRODUCT_LIMIT
): ExtensionProductSuggestion[] {
  return rankProductsForLink(candidates, options)
    .slice(0, Math.max(1, limit))
    .map(({ product, suggested }) => ({
      id: product.id,
      name: product.name,
      shops: shopNames(product),
      suggested,
      sameShop: Boolean(sameShopLink(product, options.url))
    }));
}
