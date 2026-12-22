import { describe, expect, it } from 'vitest';

import {
  buildFallbackCnQuery,
  buildXianyuSearchUrl,
  estimateCnPrice,
  formatCnPrice,
  type CnPriceRule
} from './diecastCnPrice';

const F40_RULE: CnPriceRule = {
  id: 'hw-2026-c-sth',
  query: '风火轮 法拉利 F40 超宝',
  requiredPatterns: ['F40', '超宝|STH|超级寻宝'],
  minPriceCny: 80,
  maxPriceCny: 3000
};

describe('diecastCnPrice', () => {
  it('filters out deposits, loose cars, empty cards, auctions, bundles and price outliers', () => {
    const res = estimateCnPrice(
      [
        { title: '风火轮法拉利F40超宝卡 包邮非偏远', priceCny: 24.9 },
        { title: '风火轮 法拉利F40超宝 散车 无卡', priceCny: 420 },
        { title: '【拍卖】风火轮 法拉利 F40 超宝', priceCny: 100, isAuction: true },
        { title: '风火轮 法拉利 F40 超宝 定金', priceCny: 200 },
        { title: '风火轮 法拉利 F40 超宝 自改 铁底胶胎', priceCny: 240 },
        { title: '风火轮 法拉利 F40 超宝 已拆封', priceCny: 600 },
        { title: '风火轮 法拉利 F40 超宝 煤炉代购', priceCny: 1800 },
        { title: '风火轮 法拉利 F40 普卡 全新未拆封', priceCny: 25 },
        { title: 'Hot Wheels 风火轮 法拉利 F40 超宝 美版未拆封', priceCny: 1019 },
        { title: 'Hot Wheels 风火轮 法拉利 F40 超宝 全新未拆封', priceCny: 1010 },
        { title: 'Hot Wheels 风火轮 法拉利 F40 超宝 国行', priceCny: 968 },
        { title: '风火轮 法拉利 F40 STH 珍藏', priceCny: 990 },
        { title: '风火轮 法拉利 F40 超级寻宝 全新未拆', priceCny: 1050 }
      ],
      F40_RULE,
      '2026-12-22'
    );

    expect(res.valid).toHaveLength(5);
    expect(res.ref).toMatchObject({
      platform: 'xianyu',
      priceCny: 1010,
      lowCny: 990,
      highCny: 1019,
      sampleCount: 5,
      carded: true,
      confidence: 'high',
      checkedAt: '2026-12-22'
    });
    expect(res.rejected.noise).toBe(6);
    expect(res.rejected.auction).toBe(1);
    expect(res.rejected.missingPattern).toBe(1);
  });

  it('enforces forbiddenPatterns and deduplicates identical spam listings', () => {
    const ek9Rule: CnPriceRule = {
      id: 'hw-2027-b-civic-ek9',
      query: '风火轮 2027 思域 EK9',
      requiredPatterns: ['思域|EK9|Civic', '2027|27b|27B|27款'],
      forbiddenPatterns: ['汽车文化|车库|超宝|STH'],
      minPriceCny: 15,
      maxPriceCny: 120
    };
    const res = estimateCnPrice(
      [
        { title: '风火轮 汽车文化 本田思域EK9 2027', priceCny: 55 },
        { title: '风火轮 2027 B批 思域 EK9 全新', priceCny: 30 },
        { title: '风火轮 2027 B批 思域 EK9 全新', priceCny: 30 },
        { title: '风火轮 27B 思域 EK9 全新未拆', priceCny: 35 },
        { title: '风火轮 27b 思域 EK9 普卡', priceCny: 28 }
      ],
      ek9Rule,
      '2026-12-22'
    );

    expect(res.valid).toHaveLength(3);
    expect(res.rejected.forbiddenPattern).toBe(1);
    expect(res.rejected.duplicate).toBe(1);
    expect(res.ref?.confidence).toBe('medium');
    expect(res.ref?.priceCny).toBe(30);
  });

  it('returns low confidence only when 2 listings agree within 30%, otherwise null', () => {
    const tight = estimateCnPrice(
      [
        { title: '风火轮 法拉利 F40 超宝 A', priceCny: 950 },
        { title: '风火轮 法拉利 F40 超宝 B', priceCny: 1050 }
      ],
      F40_RULE,
      '2026-12-22'
    );
    expect(tight.ref?.confidence).toBe('low');
    expect(tight.ref?.priceCny).toBe(1000);

    const divergent = estimateCnPrice(
      [
        { title: '风火轮 法拉利 F40 超宝 A', priceCny: 300 },
        { title: '风火轮 法拉利 F40 超宝 B', priceCny: 1200 }
      ],
      F40_RULE,
      '2026-12-22'
    );
    expect(divergent.ref).toBeNull();

    const single = estimateCnPrice(
      [{ title: '风火轮 法拉利 F40 超宝 A', priceCny: 1000 }],
      F40_RULE,
      '2026-12-22'
    );
    expect(single.ref).toBeNull();
  });

  it('formats CNY prices and builds Xianyu search URLs', () => {
    expect(formatCnPrice(1010)).toBe('¥1,010');
    expect(formatCnPrice(35.4)).toBe('¥35');
    expect(buildFallbackCnQuery('Matchbox', 'Porsche 356A')).toBe('火柴盒 Porsche 356A');
    expect(buildXianyuSearchUrl('风火轮 F40 超宝')).toBe(
      'https://www.goofish.com/search?q=%E9%A3%8E%E7%81%AB%E8%BD%AE%20F40%20%E8%B6%85%E5%AE%9D'
    );
  });
});
