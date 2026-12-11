export type DealTab = 'shops' | 'online';

/** Shops with an OzBargain feed. Keys match crawler/deals.py FEEDS. */
export const DEAL_SHOPS: { key: string; name: string; domain: string; tab: DealTab }[] = [
  { key: 'coles', name: 'Coles', domain: 'coles.com.au', tab: 'shops' },
  { key: 'woolworths', name: 'Woolworths', domain: 'woolworths.com.au', tab: 'shops' },
  { key: 'kmart', name: 'Kmart', domain: 'kmart.com.au', tab: 'shops' },
  { key: 'target', name: 'Target', domain: 'target.com.au', tab: 'shops' },
  { key: 'bigw', name: 'Big W', domain: 'bigw.com.au', tab: 'shops' },
  { key: 'toymate', name: 'Toymate', domain: 'toymate.com.au', tab: 'shops' },
  { key: 'bunnings', name: 'Bunnings', domain: 'bunnings.com.au', tab: 'shops' },
  { key: 'chemistwarehouse', name: 'Chemist Warehouse', domain: 'chemistwarehouse.com.au', tab: 'shops' },
  { key: 'jbhifi', name: 'JB Hi-Fi', domain: 'jbhifi.com.au', tab: 'shops' },
  { key: 'amazon', name: 'Amazon AU', domain: 'amazon.com.au', tab: 'online' },
  { key: 'ebay', name: 'eBay', domain: 'ebay.com.au', tab: 'online' },
  { key: 'temu', name: 'Temu', domain: 'temu.com', tab: 'online' },
  { key: 'aliexpress', name: 'AliExpress', domain: 'aliexpress.com', tab: 'online' },
  { key: 'kogan', name: 'Kogan', domain: 'kogan.com', tab: 'online' }
];

export function dealShop(key: string) {
  return DEAL_SHOPS.find((shop) => shop.key === key) ?? null;
}
