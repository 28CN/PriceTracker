import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import CollectionView from '@/components/CollectionView';
import type { CollectionMark } from '@/lib/collection';
import type { LinkView, ProductView } from '@/lib/types';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Collection preview',
  robots: { index: false, follow: false }
};

const FRESH_AT = '2026-12-25T04:00:00.000Z';
const PREVIEW_NOW_MS = Date.parse('2026-12-26T07:00:00.000Z');

function makeLink(partial: {
  id: string;
  retailer: string;
  url: string;
  price?: number | null;
  stale?: boolean;
  at?: string | null;
}): LinkView {
  return {
    id: partial.id,
    retailer: partial.retailer,
    url: partial.url,
    isActive: true,
    stockStatus: 'in_stock',
    latestPrice: partial.price ?? null,
    priceStale: partial.stale ?? false,
    latestAt: partial.at ?? FRESH_AT,
    imageUrl: null,
    imageCandidates: [],
    createdAt: '2026-11-01T00:00:00.000Z'
  };
}

const sampleProducts: ProductView[] = [
  {
    id: 'col-hw-a-lincoln',
    name: "Hot Wheels 2026 Case A '64 Lincoln Continental",
    categoryId: 'cat-toys',
    categoryName: 'Toys',
    targetPrice: 3,
    imageUrl: null,
    lowestPrice: 2,
    lowestRetailer: 'Kmart',
    links: [
      makeLink({
        id: 'lnk-col-1',
        retailer: 'Kmart',
        url: 'https://www.kmart.com.au/product/hot-wheels-basic-car',
        price: 2
      })
    ]
  },
  {
    id: 'col-hw-a-porsche',
    name: 'Hot Wheels 2026 Case A Porsche 911 GT3 RS',
    categoryId: 'cat-toys',
    categoryName: 'Toys',
    targetPrice: 2.5,
    imageUrl: null,
    lowestPrice: 2,
    lowestRetailer: 'Kmart',
    links: [
      makeLink({
        id: 'lnk-col-2',
        retailer: 'Kmart',
        url: 'https://www.kmart.com.au/product/hot-wheels-porsche-gt3',
        price: 2
      })
    ]
  },
  {
    id: 'col-hw-a-ferrari',
    name: 'Hot Wheels 2026 Case A Ferrari 308 GTS',
    categoryId: 'cat-toys',
    categoryName: 'Toys',
    targetPrice: 2.5,
    imageUrl: null,
    lowestPrice: 3,
    lowestRetailer: 'Target',
    links: [
      makeLink({
        id: 'lnk-col-3',
        retailer: 'Target',
        url: 'https://www.target.com.au/p/hot-wheels-ferrari-308',
        price: 3
      })
    ]
  },
  {
    id: 'col-hw-b-civic',
    name: "Hot Wheels 2026 Case B '99 Honda Civic Type R",
    categoryId: 'cat-toys',
    categoryName: 'Toys',
    targetPrice: 2.5,
    imageUrl: null,
    lowestPrice: 2.25,
    lowestRetailer: 'Kmart',
    links: [
      makeLink({
        id: 'lnk-col-4',
        retailer: 'Kmart',
        url: 'https://www.kmart.com.au/product/hot-wheels-civic-ek9',
        price: 2.25
      })
    ]
  },
  {
    id: 'col-hw-b-f1',
    name: 'Hot Wheels 2026 Case B Cadillac F1 Team',
    categoryId: 'cat-toys',
    categoryName: 'Toys',
    targetPrice: 2.5,
    imageUrl: null,
    lowestPrice: 3,
    lowestRetailer: 'Target',
    links: [
      makeLink({
        id: 'lnk-col-5',
        retailer: 'Target',
        url: 'https://www.target.com.au/p/hot-wheels-cadillac-f1',
        price: 3
      })
    ]
  },
  {
    id: 'col-hw-j-5pack',
    name: 'Hot Wheels 5-Pack Cars',
    categoryId: 'cat-toys',
    categoryName: 'Toys',
    targetPrice: 10,
    imageUrl: null,
    lowestPrice: 8,
    lowestRetailer: 'Kmart',
    links: [
      makeLink({
        id: 'lnk-col-6',
        retailer: 'Kmart',
        url: 'https://www.kmart.com.au/product/hot-wheels-5-pack',
        price: 8
      })
    ]
  },
  {
    id: 'col-mbx-holden',
    name: 'Matchbox Moving Parts Holden Commodore',
    categoryId: 'cat-toys',
    categoryName: 'Toys',
    targetPrice: 5,
    imageUrl: null,
    lowestPrice: 4.5,
    lowestRetailer: 'Target',
    links: [
      makeLink({
        id: 'lnk-col-7',
        retailer: 'Target',
        url: 'https://www.target.com.au/p/matchbox-moving-parts',
        price: 4.5
      })
    ]
  },
  {
    id: 'col-mbx-skyline',
    name: 'Matchbox Moving Parts Nissan Skyline',
    categoryId: 'cat-toys',
    categoryName: 'Toys',
    targetPrice: 5,
    imageUrl: null,
    lowestPrice: 6,
    lowestRetailer: 'Kmart',
    links: [
      makeLink({
        id: 'lnk-col-8',
        retailer: 'Kmart',
        url: 'https://www.kmart.com.au/product/matchbox-moving-parts-skyline',
        price: 6
      })
    ]
  }
];

const sampleMarks: CollectionMark[] = [
  {
    productId: 'col-hw-a-lincoln',
    status: 'owned',
    quantity: 1,
    note: '2026 Case A',
    updatedAt: '2026-12-24T04:00:00.000Z'
  },
  {
    productId: 'col-hw-a-porsche',
    status: 'owned',
    quantity: 1,
    note: '2026 Case A',
    updatedAt: '2026-12-23T06:00:00.000Z'
  },
  {
    productId: 'col-hw-a-ferrari',
    status: 'wanted',
    quantity: 1,
    note: '2026 Case A',
    updatedAt: '2026-12-18T02:00:00.000Z'
  },
  {
    productId: 'col-hw-b-civic',
    status: 'wanted',
    quantity: 1,
    note: '2026 Case B',
    updatedAt: '2026-12-25T01:00:00.000Z'
  },
  {
    productId: 'col-hw-b-f1',
    status: 'wanted',
    quantity: 1,
    note: '2026 Case B',
    updatedAt: '2026-12-17T02:00:00.000Z'
  },
  {
    productId: 'col-hw-j-5pack',
    status: 'owned',
    quantity: 2,
    note: '2025 Case Q',
    updatedAt: '2026-12-12T02:00:00.000Z'
  },
  {
    productId: 'col-mbx-holden',
    status: 'owned',
    quantity: 1,
    note: null,
    updatedAt: '2026-12-22T03:00:00.000Z'
  },
  {
    productId: 'col-mbx-skyline',
    status: 'wanted',
    quantity: 1,
    note: null,
    updatedAt: '2026-12-15T03:00:00.000Z'
  }
];

export default async function CollectionPreviewPage() {
  // Non-production preview for desktop and 390px visual checks only.
  if (process.env.VERCEL_ENV === 'production') notFound();

  return (
    <CollectionView
      products={sampleProducts}
      marks={sampleMarks}
      nowMs={PREVIEW_NOW_MS}
    />
  );
}
