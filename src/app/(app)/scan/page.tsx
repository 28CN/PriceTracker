import { ScanBarcode } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';

import ScanLookup from '@/components/ScanLookup';
import styles from '@/components/ScanLookup.module.css';
import { requireViewer } from '@/lib/auth';
import { fetchLayoutPreferences } from '@/lib/layoutPreferences';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export const metadata: Metadata = {
  title: 'Scan & compare · PriceTracker',
  robots: { index: false, follow: false }
};

export default async function ScanPage() {
  const viewer = await requireViewer('/scan');
  const prefs = await fetchLayoutPreferences(viewer.id);

  if (!prefs.experimental.scanLookup) {
    return (
      <main className={styles.page}>
        <header className={styles.head}>
          <div className={styles.titleRow}>
            <span className={styles.titleIcon} aria-hidden="true">
              <ScanBarcode size={20} strokeWidth={1.9} />
            </span>
            <h1 className={styles.title}>Scan &amp; compare</h1>
          </div>
          <span className={styles.badge}>Experimental · Off</span>
        </header>
        <section className={styles.gateCard}>
          <p className={styles.gateText}>
            Scan &amp; compare is an optional experimental tool and starts turned off. Turn it on
            in Account settings to scan barcodes or compare a product across shops.
          </p>
          <Link href="/account#experimental-features" className="button">
            Open Experimental settings
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main>
      <ScanLookup />
    </main>
  );
}
