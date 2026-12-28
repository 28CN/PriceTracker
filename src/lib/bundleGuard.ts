import { readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

export type HeavyImportRule = {
  /** Repository-relative path to a route-critical entry or initial-paint module. */
  file: string;
  /** Module specifiers (exact match or prefix ending with `/`) forbidden as top-level value imports. */
  forbid: readonly string[];
};

export type BundleGuardViolation = {
  file: string;
  line: number;
  specifier: string;
  reason: string;
};

/**
 * Route-critical modules for `/` (signed-in dashboard), `/watch` (Price watch),
 * and the root layout bar. Heavy below-the-fold UI (charts, maps, modals, side
 * panels, 50 KB+ catalogue JSON, server-only SSRF/deal-matching libs) must stay
 * dynamically imported or server-only so phone first-load JS stays small.
 */
export const BUNDLE_GUARD_RULES: readonly HeavyImportRule[] = [
  {
    file: 'src/app/(app)/page.tsx',
    forbid: [
      'maplibre-gl',
      '@/components/EatMap',
      '@/components/PriceChart',
      '@/components/EditProductForm',
      '@/data/catalogue.json',
      '@/lib/catalogue'
    ]
  },
  {
    file: 'src/components/DashboardWorkspace.tsx',
    forbid: [
      'maplibre-gl',
      '@/components/EatMap',
      '@/components/PriceChart',
      '@/components/EditProductForm',
      '@/components/FollowSeries',
      '@/data/catalogue.json',
      '@/lib/catalogue'
    ]
  },
  {
    file: 'src/components/ProductList.tsx',
    forbid: [
      'maplibre-gl',
      '@/components/PriceChart',
      '@/components/EditProductForm',
      '@/components/ProductOfferRows',
      '@/components/BoughtButton',
      '@/components/CollectionControl',
      '@/lib/retailer',
      '@/lib/net/privateHost'
    ]
  },
  {
    file: 'src/components/ProductDetailPanel.tsx',
    forbid: [
      '@/components/PriceChart',
      '@/components/ProductOfferRows',
      '@/components/ProductDetailPanelInner',
      '@/lib/retailer',
      '@/lib/net/privateHost'
    ]
  },
  {
    file: 'src/components/ProductSearch.tsx',
    forbid: [
      'maplibre-gl',
      '@/data/catalogue.json',
      '@/lib/catalogue',
      '@/lib/catalogueSearch',
      '@/lib/catalogueClient',
      '@/components/ProductSearchHits'
    ]
  },
  {
    file: 'src/components/StarterPacks.tsx',
    forbid: [
      '@/data/catalogue.json',
      '@/lib/catalogue',
      '@/components/StarterPacksClient'
    ]
  },
  {
    file: 'src/components/PicksForYou.tsx',
    forbid: [
      '@/data/catalogue.json',
      '@/lib/catalogue',
      '@/components/PicksForYouClient'
    ]
  },
  {
    file: 'src/app/(app)/watch/page.tsx',
    forbid: [
      'maplibre-gl',
      '@/components/EatMap',
      '@/components/PriceChart',
      '@/data/catalogue.json',
      '@/lib/catalogue'
    ]
  },
  {
    file: 'src/components/PriceWatch.tsx',
    forbid: [
      'maplibre-gl',
      '@/components/EatMap',
      '@/components/PriceChart',
      '@/components/BoughtSection',
      '@/components/CatalogueHighlightsSection',
      '@/lib/catalogueHighlights',
      '@/lib/dealMatch',
      '@/lib/dealBrands',
      '@/lib/restock',
      '@/lib/retailer',
      '@/lib/net/privateHost'
    ]
  },
  {
    file: 'src/components/NotificationsBell.tsx',
    forbid: ['@/components/NotificationsPanel', '@/lib/notices']
  },
  {
    file: 'src/components/CurrencyProvider.tsx',
    forbid: ['@/lib/fx']
  },
  {
    file: 'src/components/CurrencyToggle.tsx',
    forbid: ['@/lib/fx']
  },
  {
    file: 'src/components/RetailerLogo.tsx',
    forbid: ['@/lib/retailer', '@/lib/net/privateHost']
  },
  {
    file: 'src/components/AccountSettings.tsx',
    forbid: ['@/lib/supabase/browser', './AdminMfaPanel', '@/components/AdminMfaPanel']
  },
  {
    file: 'src/app/deals/page.tsx',
    forbid: ['maplibre-gl', '@/components/EatMap', '@/components/EatBoard']
  },
  {
    file: 'src/components/DealsBoard.tsx',
    forbid: ['maplibre-gl', '@/components/EatMap', '@/components/EatBoard']
  },
  {
    file: 'src/components/DiecastBoard.tsx',
    forbid: ['./ImageLightbox', '@/components/ImageLightbox']
  }
];

function matchesForbidden(specifier: string, forbidden: readonly string[]): boolean {
  return forbidden.some((rule) =>
    rule.endsWith('/') ? specifier.startsWith(rule) : specifier === rule
  );
}

/**
 * Finds top-level runtime value imports matching any forbidden specifier.
 * `import type` and type-only named specifiers are allowed because TypeScript
 * erases them completely at build time; dynamic `import()` is allowed too.
 */
export function findForbiddenTopLevelImports(
  filePath: string,
  code: string,
  forbidden: readonly string[]
): BundleGuardViolation[] {
  const kind = filePath.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(filePath, code, ts.ScriptTarget.Latest, true, kind);
  const violations: BundleGuardViolation[] = [];

  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    if (!ts.isStringLiteral(statement.moduleSpecifier)) continue;
    const specifier = statement.moduleSpecifier.text;
    if (!matchesForbidden(specifier, forbidden)) continue;

    const clause = statement.importClause;
    if (clause) {
      if (clause.isTypeOnly) continue;
      // Check if every named binding is `type`-only (e.g. `import { type Foo } from '...'`).
      const hasValueDefault = Boolean(clause.name);
      const named = clause.namedBindings;
      const hasValueNamed =
        named && ts.isNamespaceImport(named)
          ? true
          : named && ts.isNamedImports(named)
            ? named.elements.some((el) => !el.isTypeOnly)
            : false;
      if (!hasValueDefault && !hasValueNamed) continue;
    }

    const { line } = sourceFile.getLineAndCharacterOfPosition(statement.getStart(sourceFile));
    violations.push({
      file: filePath,
      line: line + 1,
      specifier,
      reason: `top-level value import of '${specifier}' is forbidden in route-critical module '${filePath}'`
    });
  }

  return violations;
}

export function scanBundleGuardViolations(
  repoRoot: string = process.cwd(),
  rules: readonly HeavyImportRule[] = BUNDLE_GUARD_RULES
): BundleGuardViolation[] {
  const violations: BundleGuardViolation[] = [];
  for (const rule of rules) {
    const absPath = path.resolve(repoRoot, rule.file);
    const code = readFileSync(absPath, 'utf8');
    violations.push(...findForbiddenTopLevelImports(rule.file, code, rule.forbid));
  }
  return violations;
}
