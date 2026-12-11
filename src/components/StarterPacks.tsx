'use client';

import dynamic from 'next/dynamic';

import styles from './StarterPacks.module.css';

const StarterPacksClient = dynamic(() => import('@/components/StarterPacksClient'), {
  loading: () => (
    <section className={styles.sectionCompact} role="status" aria-busy="true" aria-label="Loading starter packs">
      <div className={styles.head}>
        <h2 className={styles.title}>Starter packs</h2>
      </div>
      <div className={styles.grid} aria-hidden="true">
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className={styles.tile} style={{ minHeight: 112 }} />
        ))}
      </div>
    </section>
  )
});

export default function StarterPacks(props: {
  trackedUrls: string[];
  readOnly?: boolean;
  compact?: boolean;
}) {
  return <StarterPacksClient {...props} />;
}
