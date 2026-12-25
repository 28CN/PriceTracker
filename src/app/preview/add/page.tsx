import { PackagePlus } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import AddProductForm from '@/components/AddProductForm';
import { getCatalogue } from '@/lib/catalogue';
import { findCrossShopSuggestions } from '@/lib/crossShopSuggestions';
import type { CategoryView } from '@/lib/types';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Add product preview',
  robots: { index: false, follow: false }
};

const sampleCategories: CategoryView[] = [
  { id: 'cat-house', name: 'Household', isPublic: true },
  { id: 'cat-pantry', name: 'Pantry', isPublic: true },
  { id: 'cat-toys', name: 'Toys', isPublic: true }
];

type PreviewScenario = 'paste-catalogue' | 'paste-icecream' | 'added-catalogue' | 'no-match';

function parseScenario(raw?: string | string[]): PreviewScenario {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (
    value === 'paste-icecream' ||
    value === 'added-catalogue' ||
    value === 'no-match'
  ) {
    return value;
  }
  return 'paste-catalogue';
}

export default async function AddPreviewPage({
  searchParams
}: {
  searchParams: Promise<{ scenario?: string | string[] }>;
}) {
  // Sample preview for reviewing layout locally and on preview deployments only.
  if (process.env.VERCEL_ENV === 'production') notFound();

  const params = await searchParams;
  const scenario = parseScenario(params.scenario);
  const catalogueItems = getCatalogue().items;

  if (scenario === 'paste-icecream') {
    const url =
      'https://www.coles.com.au/product/bulla-creamy-classics-vanilla-ice-cream-2l-123456';
    const result = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [{ retailer: 'Coles', url }],
      catalogueItems
    });
    return (
      <main>
        <header className="add-page-head">
          <span className="page-head-icon" aria-hidden="true">
            <PackagePlus size={20} strokeWidth={1.9} />
          </span>
          <h1>Add a product</h1>
        </header>
        <AddProductForm
          categories={sampleCategories}
          initialUrl={url}
          readOnly
          savedHref="/"
          previewCrossShop={{
            mode: 'paste',
            suggestions: result.suggestions
          }}
        />
      </main>
    );
  }

  if (scenario === 'added-catalogue') {
    const url = 'https://www.coles.com.au/product/hot-wheels-super-rig-1-each-2229716';
    const result = findCrossShopSuggestions({
      mode: 'added',
      name: 'Hot Wheels Super Rigs / Hauling Rig',
      links: [{ retailer: 'Coles', url }],
      catalogueItems
    });
    return (
      <main>
        <header className="add-page-head">
          <span className="page-head-icon" aria-hidden="true">
            <PackagePlus size={20} strokeWidth={1.9} />
          </span>
          <h1>Add a product</h1>
        </header>
        <AddProductForm
          categories={sampleCategories}
          readOnly
          savedHref="/"
          previewCrossShop={{
            mode: 'added',
            suggestions: result.suggestions,
            saved: true
          }}
        />
      </main>
    );
  }

  if (scenario === 'no-match') {
    const url = 'https://www.coles.com.au/product/zqxjkv-mystery-widget-999999';
    const result = findCrossShopSuggestions({
      mode: 'added',
      name: 'Grandma Handmade Ceramic Vase',
      links: [{ retailer: 'Coles', url }],
      catalogueItems
    });
    return (
      <main>
        <header className="add-page-head">
          <span className="page-head-icon" aria-hidden="true">
            <PackagePlus size={20} strokeWidth={1.9} />
          </span>
          <h1>Add a product</h1>
        </header>
        <AddProductForm
          categories={sampleCategories}
          initialUrl={url}
          initialName="Grandma Handmade Ceramic Vase"
          readOnly
          savedHref="/"
          previewCrossShop={{
            mode: 'paste',
            suggestions: result.suggestions
          }}
        />
      </main>
    );
  }

  // Default: paste-catalogue (Coles Morning Fresh 900mL -> The Reject Shop $5.50 + Kmart search + Woolworths Paused)
  const url =
    'https://www.coles.com.au/product/morning-fresh-summer-berries-dishwashing-liquid-900ml-6318192';
  const result = findCrossShopSuggestions({
    mode: 'paste',
    name: 'Morning Fresh Dishwashing Liquid 900mL',
    links: [{ retailer: 'Coles', url }],
    catalogueItems
  });

  return (
    <main>
      <header className="add-page-head">
        <span className="page-head-icon" aria-hidden="true">
          <PackagePlus size={20} strokeWidth={1.9} />
        </span>
        <h1>Add a product</h1>
      </header>
      <AddProductForm
        categories={sampleCategories}
        initialUrl={url}
        initialName="Morning Fresh Dishwashing Liquid 900mL"
        readOnly
        savedHref="/"
        previewCrossShop={{
          mode: 'paste',
          suggestions: result.suggestions
        }}
      />
    </main>
  );
}
