import { ScanBarcode } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import ScanLookup from '@/components/ScanLookup';
import styles from '@/components/ScanLookup.module.css';
import { assembleBarcodeLookup, createBarcodeResolution } from '@/lib/barcodeLookup';
import { getCatalogue } from '@/lib/catalogue';
import type { ShopHit } from '@/lib/productSearch';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Scan & compare preview',
  robots: { index: false, follow: false }
};

type PreviewScenario = 'barcode-match' | 'photo-fallback' | 'disabled';

function parseScenario(raw?: string | string[]): PreviewScenario {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === 'photo-fallback' || value === 'disabled') return value;
  return 'barcode-match';
}

export default async function ScanPreviewPage({
  searchParams
}: {
  searchParams: Promise<{ scenario?: string | string[] }>;
}) {
  // Non-production preview for desktop and 390px visual checks only.
  if (process.env.VERCEL_ENV === 'production') notFound();

  const params = await searchParams;
  const scenario = parseScenario(params.scenario);

  if (scenario === 'disabled') {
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

  if (scenario === 'photo-fallback') {
    return (
      <main>
        <ScanLookup
          previewInitial={{
            inputValue: '',
            photoStatus: 'No barcode found in this photo',
            photoHint:
              'Read the label and type the product name or barcode digits below. Photos stay on your device.'
          }}
        />
      </main>
    );
  }

  const catalogueItems = getCatalogue().items;
  const sampleKmartHits: ShopHit[] = [
    {
      id: 'kmart:43210001',
      name: 'Coca-Cola Classic Soft Drink 1.25L',
      price: 2.5,
      imageUrl: null,
      shop: 'Kmart',
      token: null,
      supported: true,
      url: 'https://www.kmart.com.au/product/coca-cola-classic-125l-43210001/'
    }
  ];

  const previewResult = assembleBarcodeLookup({
    query: 'Coca-Cola Classic 1.25L',
    barcode: createBarcodeResolution('9300675024235', {
      productName: 'Coca-Cola Classic 1.25L',
      brand: 'Coca-Cola',
      quantity: '1.25L',
      source: 'open_food_facts'
    }),
    ownProducts: [
      {
        id: 'sample-coke',
        name: 'Coca-Cola Classic 1.25L',
        links: [
          {
            retailer: 'Coles',
            url: 'https://www.coles.com.au/product/coca-cola-classic-1.25l-12345',
            price: 2.4
          }
        ]
      }
    ],
    catalogueItems,
    kmartHits: sampleKmartHits
  });

  return (
    <main>
      <ScanLookup
        previewInitial={{
          inputValue: '9300675024235',
          photoStatus: 'Barcode read: 9300675024235',
          photoHint: 'Checked locally on your device.',
          result: previewResult
        }}
      />
    </main>
  );
}
