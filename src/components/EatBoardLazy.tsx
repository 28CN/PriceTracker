'use client';

import dynamic from 'next/dynamic';
import type { ComponentProps } from 'react';

import type EatBoardType from '@/components/EatBoard';

const EatBoardDynamic = dynamic(() => import('@/components/EatBoard'), {
  loading: () => (
    <div className="deals-note" role="status" aria-busy="true">
      Loading Eat deals…
    </div>
  )
});

export default function EatBoardLazy(props: ComponentProps<typeof EatBoardType>) {
  return <EatBoardDynamic {...props} />;
}
