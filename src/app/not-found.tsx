import type { Metadata } from 'next';
import Link from 'next/link';

import Mascot from '@/components/Mascot';

import styles from './not-found.module.css';

export const metadata: Metadata = {
  title: 'Page not found · PriceTracker'
};

export default function NotFound() {
  return (
    <main className="card empty">
      <Mascot height={132} className="mascot-404" />
      <h1 className={styles.title}>Page not found</h1>
      <p className={styles.text}>That address does not lead anywhere.</p>
      <Link className="button primary" href="/">
        Go home
      </Link>
    </main>
  );
}
