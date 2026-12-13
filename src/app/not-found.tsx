import type { Metadata } from 'next';
import Link from 'next/link';

import PipArt from '@/components/PipArt';

import styles from './not-found.module.css';

export const metadata: Metadata = {
  title: 'Page not found · PriceTracker'
};

export default function NotFound() {
  return (
    <main className="card empty">
      <PipArt scene="scene-404" height={168} className="pip-art-404" eager />
      <h1 className={styles.title}>Page not found</h1>
      <p className={styles.text}>That address does not lead anywhere.</p>
      <Link className="button primary" href="/">
        Go home
      </Link>
    </main>
  );
}
