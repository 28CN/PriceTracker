'use client';

import dynamic from 'next/dynamic';

const PicksForYouClient = dynamic(() => import('@/components/PicksForYouClient'), {
  ssr: false,
  loading: () => null
});

export default function PicksForYou(props: { readOnly?: boolean }) {
  return <PicksForYouClient {...props} />;
}
