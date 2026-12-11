import { describe, expect, it } from 'vitest';

import {
  findForbiddenTopLevelImports,
  scanBundleGuardViolations
} from './bundleGuard';

describe('bundleGuard', () => {
  it('flags top-level value imports of forbidden heavy dependencies', () => {
    const code = [
      "import PriceChart from '@/components/PriceChart';",
      "import { getCatalogue } from '@/lib/catalogue';",
      "import 'maplibre-gl';"
    ].join('\n');

    const violations = findForbiddenTopLevelImports('src/components/Example.tsx', code, [
      '@/components/PriceChart',
      '@/lib/catalogue',
      'maplibre-gl'
    ]);

    expect(violations).toHaveLength(3);
    expect(violations.map((v) => v.specifier)).toEqual([
      '@/components/PriceChart',
      '@/lib/catalogue',
      'maplibre-gl'
    ]);
  });

  it('allows type-only imports and dynamic imports', () => {
    const code = [
      "import type { CatalogueItem } from '@/lib/catalogue';",
      "import { type DealRow } from '@/lib/deals';",
      "const PriceChart = () => import('@/components/PriceChart');",
      'export type { CatalogueItem, DealRow };',
      'export { PriceChart };'
    ].join('\n');

    const violations = findForbiddenTopLevelImports('src/components/Example.tsx', code, [
      '@/lib/catalogue',
      '@/lib/deals',
      '@/components/PriceChart'
    ]);

    expect(violations).toEqual([]);
  });

  it('keeps dashboard, Price watch and layout entry modules free of forbidden heavy imports', () => {
    const violations = scanBundleGuardViolations();
    expect(violations).toEqual([]);
  });
});
