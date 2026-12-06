'use client';

import { Check, LoaderCircle, Package, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import InfoTip from '@/components/InfoTip';
import RetailerLogo from '@/components/RetailerLogo';
import { browserCanLoadImage } from '@/lib/productImage';

import styles from './PicksForYou.module.css';

type CataloguePick = {
  itemId: string;
  name: string;
  image: string | null;
  shops: string[];
  reason: string;
};

type PicksResponse = {
  picks?: CataloguePick[];
  source?: 'ai' | 'rules';
};

function canShowThumb(src: string | null | undefined): src is string {
  if (!src) return false;
  if (src.startsWith('/')) return true;
  return browserCanLoadImage(src);
}

function PickThumb({ image, firstShop }: { image: string | null; firstShop?: string }) {
  const [broken, setBroken] = useState(false);

  if (!broken && canShowThumb(image)) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- local or retailer product thumbnail
      <img
        src={image}
        alt=""
        width={44}
        height={44}
        className={styles.thumb}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
      />
    );
  }

  return (
    <span className={styles.thumbFallback} aria-hidden="true">
      {firstShop ? <RetailerLogo retailer={firstShop} /> : <Package size={18} strokeWidth={1.7} />}
    </span>
  );
}

export default function PicksForYou({ readOnly = false }: { readOnly?: boolean }) {
  const router = useRouter();
  const [picks, setPicks] = useState<CataloguePick[]>([]);
  const [addingIds, setAddingIds] = useState<Set<string>>(() => new Set());
  const [addedIds, setAddedIds] = useState<Set<string>>(() => new Set());
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    fetch('/api/catalogue/picks', { signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<PicksResponse>) : null))
      .then((data) => {
        if (!controller.signal.aborted && Array.isArray(data?.picks)) {
          setPicks(data.picks);
        }
      })
      .catch(() => {
        // Hide quietly if picks cannot be loaded.
      });

    return () => controller.abort();
  }, []);

  if (picks.length === 0) {
    return null;
  }

  async function handleTrack(pick: CataloguePick) {
    if (readOnly || addingIds.has(pick.itemId) || addedIds.has(pick.itemId)) return;

    setErrorMessage(null);
    setAddingIds((prev) => {
      const next = new Set(prev);
      next.add(pick.itemId);
      return next;
    });

    try {
      const response = await fetch('/api/catalogue/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itemIds: [pick.itemId],
          category: null
        })
      });
      const data = (await response.json().catch(() => ({}))) as {
        added?: Array<{ itemId: string; productId: string }>;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(data.error || 'Could not add product.');
      }

      setAddedIds((prev) => {
        const next = new Set(prev);
        next.add(pick.itemId);
        return next;
      });

      if ((data.added?.length ?? 0) > 0) {
        router.refresh();
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Could not add product.');
    } finally {
      setAddingIds((prev) => {
        const next = new Set(prev);
        next.delete(pick.itemId);
        return next;
      });
    }
  }

  return (
    <section className={styles.section} aria-label="Picked for you">
      <div className={styles.head}>
        <h2 className={styles.title}>
          Picked for you
          <InfoTip label="About picked for you">
            Ideas based on what you already track.
          </InfoTip>
        </h2>
      </div>

      {errorMessage ? (
        <div className={styles.errorBar} role="alert">
          {errorMessage}
        </div>
      ) : null}

      <div className={styles.grid} role="region" tabIndex={0} aria-label="Picked for you">
        {picks.map((pick) => {
          const isAdding = addingIds.has(pick.itemId);
          const isAdded = addedIds.has(pick.itemId);

          return (
            <article key={pick.itemId} className={styles.card}>
              <div className={styles.cardTop}>
                <PickThumb image={pick.image} firstShop={pick.shops[0]} />
                {isAdded ? (
                  <span className={styles.addedBadge} role="status">
                    <Check size={13} strokeWidth={2.4} aria-hidden="true" />
                    Added
                  </span>
                ) : (
                  <button
                    type="button"
                    className={styles.addButton}
                    aria-label={`Track ${pick.name}`}
                    disabled={readOnly || isAdding}
                    title={readOnly ? 'Saving is off on the sample list' : undefined}
                    onClick={() => handleTrack(pick)}
                  >
                    {isAdding ? (
                      <LoaderCircle className="spin" size={15} aria-hidden="true" />
                    ) : (
                      <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
                    )}
                  </button>
                )}
              </div>

              <h3 className={styles.name}>{pick.name}</h3>
              <p className={styles.reason} title={pick.reason}>
                {pick.reason}
              </p>

              {pick.shops.length > 0 ? (
                <div className={styles.shops} aria-label={`At ${pick.shops.join(', ')}`}>
                  {pick.shops.map((shop) => (
                    <span key={shop} className={styles.shopLogo} title={shop}>
                      <RetailerLogo retailer={shop} />
                    </span>
                  ))}
                </div>
              ) : null}
            </article>
          );
        })}
      </div>
    </section>
  );
}
