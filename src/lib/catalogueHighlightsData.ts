import type { SupabaseClient } from '@supabase/supabase-js';

import { CATALOGUE_SHOP_KEYS } from '@/lib/catalogueHighlights';
import type { BrandPref } from '@/lib/dealMatch';
import type { DealRow } from '@/lib/deals';
import { DEAL_ROW_COLUMNS, loadBrandPrefs } from '@/lib/dealsForYou';

const CATALOGUE_DEALS_LIMIT = 200;

export type CatalogueDealInputs = {
  deals: DealRow[];
  prefs: BrandPref[];
};

/**
 * Read-only loader for Catalogue highlights: fetches live deals for
 * Woolworths, Kmart, Target and Big W plus the user's brand preferences.
 * Works identically for real and demo accounts; never writes to the database.
 */
export async function loadCatalogueDealInputs(
  supabase: SupabaseClient,
  userId: string
): Promise<CatalogueDealInputs> {
  const [dealsResult, prefs] = await Promise.all([
    supabase
      .from('ozb_deals')
      .select(DEAL_ROW_COLUMNS)
      .eq('is_expired', false)
      .in('shop', [...CATALOGUE_SHOP_KEYS])
      .order('posted_at', { ascending: false })
      .limit(CATALOGUE_DEALS_LIMIT),
    loadBrandPrefs(supabase, userId)
  ]);

  if (dealsResult.error) {
    console.error('[catalogue-highlights] deals load failed:', dealsResult.error.message);
    return { deals: [], prefs };
  }

  return {
    deals: (dealsResult.data ?? []) as DealRow[],
    prefs
  };
}
