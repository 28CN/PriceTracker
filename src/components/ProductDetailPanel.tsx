'use client';

import dynamic from 'next/dynamic';

import type { CategoryView, ProductView } from '@/lib/types';

const ProductDetailPanelInner = dynamic(() => import('@/components/ProductDetailPanelInner'), {
  loading: () => (
    <aside className="detail-panel" role="status" aria-busy="true" aria-label="Loading details">
      <div className="detail-panel-body">
        <div className="price-chart is-loading">
          <div className="pc-plot">
            <div className="pc-canvas pc-skel" />
          </div>
        </div>
      </div>
    </aside>
  )
});

export default function ProductDetailPanel(props: {
  product: ProductView;
  categories?: CategoryView[];
  readOnly: boolean;
  onClose: () => void;
}) {
  return <ProductDetailPanelInner {...props} />;
}
