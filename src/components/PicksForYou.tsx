'use client';

import dynamic from 'next/dynamic';

import type { CategoryView, ProductView } from '@/lib/types';

const PicksForYouClient = dynamic(() => import('@/components/PicksForYouClient'), {
  ssr: false,
  loading: () => null
});

export default function PicksForYou(props: {
  readOnly?: boolean;
  categories?: CategoryView[];
  products?: ProductView[];
}) {
  return <PicksForYouClient {...props} />;
}
