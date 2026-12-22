import type { CnPriceRef } from './diecastBoard';

/**
 * Excludes non-single-carded listings common on Chinese diecast marketplaces:
 * deposits, loose cars, protectors, whole cases, multi-car bundles, auctions, custom repaints.
 */
export const CN_NOISE_RE =
  /定金|订金|预订|预定|补款|尾款|散车|散包|拆卡|无卡|无原包装|裸车|非原版轮|保护壳|亚克力|展示盒|整箱|打包|一批|一套|全套|求购|高价收|回收|仅展示|贴纸|轮毂|改件|图纸|空卡|卡纸|超宝卡|定制卡|自制|手改|改色|自改|模型盒|防尘盒|拍卖|起拍|一车一价|自选|多款|合集|拼单|车库拆车|仅拆|(?<!未)拆封|空盒|残次|战损|煤炉代购|日本代购|日拍代购|海淘代购|万代|高达|普宝同款|超宝同款|单出|拆卖/;

export type CnPriceListing = {
  title: string;
  priceCny: number;
  wantCount?: number;
  isAuction?: boolean;
  url?: string;
};

export type CnPriceRule = {
  id: string;
  query: string;
  requiredPatterns: string[];
  forbiddenPatterns?: string[];
  minPriceCny: number;
  maxPriceCny: number;
};

export function buildXianyuSearchUrl(query: string): string {
  return `https://www.goofish.com/search?q=${encodeURIComponent(query.trim())}`;
}

export function buildFallbackCnQuery(brand: string, castingName: string): string {
  const cnBrand =
    brand === 'Matchbox' ? '火柴盒' : brand === 'Tomica' ? '多美卡' : '风火轮';
  return `${cnBrand} ${castingName}`.trim();
}

export function formatCnPrice(priceCny: number): string {
  return `¥${Math.round(priceCny).toLocaleString('en-AU')}`;
}

function percentile(sorted: readonly number[], p: number): number {
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

/**
 * Pure price estimator: filters noisy listings, deduplicates spam, trims extreme 10%
 * tails on samples >= 6, and returns null instead of inventing low-reliability estimates.
 */
export function estimateCnPrice(
  listings: readonly CnPriceListing[],
  rule: CnPriceRule,
  checkedAt: string
): {
  ref: CnPriceRef | null;
  valid: CnPriceListing[];
  rejected: Record<string, number>;
} {
  const required = rule.requiredPatterns.map((p) => new RegExp(p, 'i'));
  const forbidden = (rule.forbiddenPatterns ?? []).map((p) => new RegExp(p, 'i'));
  const seen = new Set<string>();
  const valid: CnPriceListing[] = [];
  const rejected: Record<string, number> = {
    invalidPrice: 0,
    auction: 0,
    noise: 0,
    missingPattern: 0,
    forbiddenPattern: 0,
    outOfRange: 0,
    duplicate: 0
  };

  for (const row of listings) {
    const title = String(row.title ?? '').trim();
    const price = Number(row.priceCny);
    if (!Number.isFinite(price) || price <= 0) {
      rejected.invalidPrice += 1;
      continue;
    }
    if (row.isAuction) {
      rejected.auction += 1;
      continue;
    }
    if (CN_NOISE_RE.test(title)) {
      rejected.noise += 1;
      continue;
    }
    if (!required.every((re) => re.test(title))) {
      rejected.missingPattern += 1;
      continue;
    }
    if (forbidden.some((re) => re.test(title))) {
      rejected.forbiddenPattern += 1;
      continue;
    }
    if (price < rule.minPriceCny || price > rule.maxPriceCny) {
      rejected.outOfRange += 1;
      continue;
    }
    const key = `${title.replace(/\s+/g, '').slice(0, 32)}::${Math.round(price)}`;
    if (seen.has(key)) {
      rejected.duplicate += 1;
      continue;
    }
    seen.add(key);
    valid.push({ ...row, title, priceCny: price });
  }

  valid.sort((a, b) => a.priceCny - b.priceCny);
  if (valid.length < 2) {
    return { ref: null, valid, rejected };
  }

  const allPrices = valid.map((v) => v.priceCny);
  // Trim 10% extreme tails on larger samples so single weird listings don't skew estimates.
  let core = allPrices;
  if (allPrices.length >= 6) {
    const trim = Math.max(1, Math.floor(allPrices.length * 0.1));
    if (allPrices.length - trim * 2 >= 3) {
      core = allPrices.slice(trim, allPrices.length - trim);
    }
  }

  const median = Math.round(percentile(core, 0.5));
  const lowCny = Math.round(percentile(core, 0.25));
  const highCny = Math.round(percentile(core, 0.75));

  let confidence: 'high' | 'medium' | 'low';
  if (valid.length >= 5 && highCny <= Math.max(lowCny * 2.2, lowCny + 40)) {
    confidence = 'high';
  } else if (valid.length >= 3) {
    confidence = 'medium';
  } else if (allPrices[1] <= allPrices[0] * 1.3) {
    confidence = 'low';
  } else {
    return { ref: null, valid, rejected };
  }

  return {
    ref: {
      platform: 'xianyu',
      priceCny: median,
      lowCny,
      highCny,
      sampleCount: valid.length,
      carded: true,
      confidence,
      checkedAt,
      query: rule.query,
      sourceUrl: buildXianyuSearchUrl(rule.query)
    },
    valid,
    rejected
  };
}
