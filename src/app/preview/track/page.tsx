import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import TrackPicker from '@/components/TrackPicker';
import TrackPopupStyle, { TRACK_POPUP_CLASS } from '@/components/TrackPopupStyle';
import { parseTrackFrom, type TrackCandidate, type TrackParams } from '@/lib/trackLink';
import type { CategoryView } from '@/lib/types';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Track picker preview',
  robots: { index: false, follow: false }
};

const sampleCategories: CategoryView[] = [
  { id: 'cat-toys', name: 'Toys', isPublic: true },
  { id: 'cat-pantry', name: 'Pantry', isPublic: true },
  { id: 'cat-house', name: 'Household', isPublic: true }
];

const sampleCandidates: TrackCandidate[] = [
  {
    id: 'pv-bluey-plush',
    name: 'Bluey Heeler Family Plush Toy',
    imageUrl: null,
    createdAt: '2026-12-08T02:00:00.000Z',
    links: [
      {
        id: 'lnk-bluey-target',
        url: 'https://www.target.com.au/p/bluey-heeler-plush/68123456',
        retailer: 'Target'
      },
      {
        id: 'lnk-bluey-bigw',
        url: 'https://www.bigw.com.au/product/bluey-heeler-plush/p/12345',
        retailer: 'Big W'
      }
    ]
  },
  {
    id: 'pv-hw-5pack',
    name: 'Hot Wheels 5-Pack Cars',
    imageUrl: null,
    createdAt: '2026-12-10T02:00:00.000Z',
    links: [
      {
        id: 'lnk-hw-kmart',
        url: 'https://www.kmart.com.au/product/hot-wheels-5-pack-43000111',
        retailer: 'Kmart'
      },
      {
        id: 'lnk-hw-target',
        url: 'https://www.target.com.au/p/hot-wheels-5-pack/68000111',
        retailer: 'Target'
      }
    ]
  },
  {
    id: 'pv-coffee',
    name: 'Moccona Classic Medium Roast Coffee 400g',
    imageUrl: null,
    createdAt: '2026-12-09T02:00:00.000Z',
    links: [
      {
        id: 'lnk-coffee-coles',
        url: 'https://www.coles.com.au/product/moccona-classic-400g-123',
        retailer: 'Coles'
      }
    ]
  }
];

export default async function TrackPreviewPage({
  searchParams
}: {
  searchParams: Promise<Pick<TrackParams, 'from'>>;
}) {
  // Sample data for reviewing the layout locally and on preview deployments only.
  if (process.env.VERCEL_ENV === 'production') notFound();

  const params = await searchParams;
  const popupMode = parseTrackFrom(params.from) === 'ext';

  return (
    <main className={popupMode ? TRACK_POPUP_CLASS : undefined}>
      {popupMode ? <TrackPopupStyle /> : null}
      <TrackPicker
        url="https://www.kmart.com.au/product/bluey-heeler-plush-toy-43000001"
        initialName="Bluey Heeler Plush Toy"
        imageUrl={null}
        price={19}
        candidates={sampleCandidates}
        categories={sampleCategories}
        readOnly
        popupMode={popupMode}
      />
    </main>
  );
}
