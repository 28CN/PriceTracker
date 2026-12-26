'use client';

import {
  Camera,
  ExternalLink,
  LoaderCircle,
  Plus,
  ScanBarcode,
  Search,
  Video,
  X
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';

import DisplayMoney from '@/components/DisplayMoney';
import InfoTip from '@/components/InfoTip';
import RetailerLogo from '@/components/RetailerLogo';
import { decodeBarcodeFromRgba, normaliseBarcode } from '@/lib/barcode';
import type { BarcodeLookupResponse, BarcodeSource } from '@/lib/barcodeLookup';

import styles from './ScanLookup.module.css';

type BrowserBarcodeDetector = {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
};

type BrowserBarcodeDetectorCtor = new (options?: {
  formats?: string[];
}) => BrowserBarcodeDetector;

const BARCODE_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'];

function getBarcodeDetectorCtor(): BrowserBarcodeDetectorCtor | null {
  if (typeof window === 'undefined') return null;
  const ctor = (window as unknown as { BarcodeDetector?: BrowserBarcodeDetectorCtor })
    .BarcodeDetector;
  return typeof ctor === 'function' ? ctor : null;
}

function sourceLabel(source: BarcodeSource): string {
  switch (source) {
    case 'catalogue':
      return 'In our catalogue';
    case 'own_list':
      return 'In your list';
    case 'cache':
      return 'Shared cache';
    case 'open_food_facts':
      return 'Open Food Facts';
    case 'kmart':
      return 'Kmart match';
    default:
      return 'Code only';
  }
}

async function decodeImageFileLocally(file: File): Promise<string | null> {
  const bitmap = await createImageBitmap(file);
  try {
    // 1. Prefer native browser BarcodeDetector where available.
    const Detector = getBarcodeDetectorCtor();
    if (Detector) {
      try {
        const detector = new Detector({ formats: BARCODE_FORMATS });
        const found = await detector.detect(bitmap);
        for (const item of found) {
          const code = normaliseBarcode(item.rawValue);
          if (code) return code;
        }
      } catch {
        // Fall through to pure-TS 1D scanline decoder.
      }
    }

    // 2. Zero-dependency, free in-browser EAN-13 / UPC-A / EAN-8 scanline fallback.
    const maxDim = 1200;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, width, height);
    const imageData = ctx.getImageData(0, 0, width, height);
    return decodeBarcodeFromRgba(imageData.data, width, height);
  } finally {
    bitmap.close();
  }
}

export type ScanLookupProps = {
  /** Preview-only initial state for local layout checks; never used in production. */
  previewInitial?: {
    inputValue?: string;
    photoStatus?: string;
    photoHint?: string;
    result?: BarcodeLookupResponse | null;
  };
};

export default function ScanLookup({ previewInitial }: ScanLookupProps) {
  const inputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const requestSeqRef = useRef(0);
  const lastAutoBarcodeRef = useRef<string | null>(null);

  const [inputValue, setInputValue] = useState(previewInitial?.inputValue ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BarcodeLookupResponse | null>(
    previewInitial?.result ?? null
  );
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoStatus, setPhotoStatus] = useState<string | null>(
    previewInitial?.photoStatus ?? null
  );
  const [photoHint, setPhotoHint] = useState<string | null>(previewInitial?.photoHint ?? null);
  const [liveActive, setLiveActive] = useState(false);
  const [canUseLiveCamera, setCanUseLiveCamera] = useState(false);

  useEffect(() => {
    const supported =
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      Boolean(getBarcodeDetectorCtor());
    setCanUseLiveCamera(supported);
  }, []);

  useEffect(() => {
    return () => {
      if (photoUrl) URL.revokeObjectURL(photoUrl);
      if (scanTimerRef.current !== null) window.clearInterval(scanTimerRef.current);
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) track.stop();
      }
    };
  }, [photoUrl]);

  function stopLiveCamera() {
    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
    setLiveActive(false);
  }

  function clearAutoFilledInput() {
    const autoCode = lastAutoBarcodeRef.current;
    if (!autoCode) return;
    setInputValue((current) => (current === autoCode ? '' : current));
    lastAutoBarcodeRef.current = null;
  }

  async function runLookup(payload: { barcode?: string; query?: string }, existingSeq?: number) {
    const seq = existingSeq ?? ++requestSeqRef.current;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/search/barcode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = (await res.json().catch(() => null)) as
        | (BarcodeLookupResponse & { error?: string })
        | null;
      if (seq !== requestSeqRef.current) return;
      if (!res.ok || !data) {
        setError(data?.error || 'Could not look up that product right now.');
        return;
      }
      setResult(data);
    } catch {
      if (seq !== requestSeqRef.current) return;
      setError('Could not reach PriceTracker right now.');
    } finally {
      if (seq === requestSeqRef.current) {
        setBusy(false);
      }
    }
  }

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const seq = ++requestSeqRef.current;
    stopLiveCamera();
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    const nextUrl = URL.createObjectURL(file);
    setPhotoUrl(nextUrl);
    setBusy(false);
    setError(null);
    setResult(null);
    setPhotoStatus('Checking photo on your device…');
    setPhotoHint('Photos stay on your device and are not sent to any paid vision service.');

    try {
      const code = await decodeImageFileLocally(file);
      if (seq !== requestSeqRef.current) return;
      if (code) {
        lastAutoBarcodeRef.current = code;
        setInputValue(code);
        setPhotoStatus(`Barcode read: ${code}`);
        setPhotoHint('Checked locally on your device.');
        await runLookup({ barcode: code }, seq);
      } else {
        clearAutoFilledInput();
        setPhotoStatus('No barcode found in this photo');
        setPhotoHint('Read the label and type the product name or barcode digits below.');
      }
    } catch {
      if (seq !== requestSeqRef.current) return;
      clearAutoFilledInput();
      setPhotoStatus('Could not read that photo');
      setPhotoHint('Type the product name or the digits under the barcode below.');
    }
  }

  async function startLiveCamera() {
    const Detector = getBarcodeDetectorCtor();
    if (!Detector || !navigator.mediaDevices?.getUserMedia) return;
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false
      });
      streamRef.current = stream;
      setLiveActive(true);
      const detector = new Detector({ formats: BARCODE_FORMATS });

      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      });

      scanTimerRef.current = window.setInterval(async () => {
        const video = videoRef.current;
        if (!video || video.readyState < 2) return;
        try {
          const found = await detector.detect(video);
          for (const item of found) {
            const code = normaliseBarcode(item.rawValue);
            if (code) {
              stopLiveCamera();
              lastAutoBarcodeRef.current = code;
              setInputValue(code);
              setPhotoStatus(`Barcode scanned: ${code}`);
              setPhotoHint('Read live on your device.');
              void runLookup({ barcode: code });
              return;
            }
          }
        } catch {
          // Ignore transient frame decode errors.
        }
      }, 350);
    } catch {
      setError('Camera permission was blocked. Use Take or choose photo, or type the barcode.');
      stopLiveCamera();
    }
  }

  function clearPhoto() {
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    setPhotoUrl(null);
    setPhotoStatus(null);
    setPhotoHint(null);
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = inputValue.trim();
    if (!trimmed) return;
    if (trimmed !== lastAutoBarcodeRef.current) {
      clearPhoto();
    }
    const maybeCode = normaliseBarcode(trimmed);
    if (maybeCode) {
      void runLookup({ barcode: maybeCode });
    } else {
      void runLookup({ query: trimmed });
    }
  }

  const allMatches = result
    ? [...result.catalogueMatches, ...result.shopMatches]
    : [];

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <div className={styles.titleRow}>
          <span className={styles.titleIcon} aria-hidden="true">
            <ScanBarcode size={20} strokeWidth={1.9} />
          </span>
          <h1 className={styles.title}>
            Scan &amp; compare
            <InfoTip label="About Scan and compare">
              Scan a barcode on your device or type a product name to see matches in your list,
              our catalogue, Kmart, and quick search links across supermarkets and stores. Photos
              stay on your device and never call a paid AI service.
            </InfoTip>
          </h1>
        </div>
        <span className={styles.badge}>Experimental · Free lookup</span>
      </header>

      <section className={styles.card} aria-label="Barcode and product lookup">
        <div className={styles.captureRow}>
          <button
            type="button"
            className={styles.captureBtn}
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
          >
            <Camera size={17} aria-hidden="true" />
            Take or choose photo
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className={styles.hiddenInput}
            aria-label="Take or choose a product barcode photo"
            onChange={(event) => void handleFileChange(event)}
          />
          {canUseLiveCamera ? (
            <button
              type="button"
              className={styles.secondaryBtn}
              disabled={busy}
              onClick={liveActive ? stopLiveCamera : () => void startLiveCamera()}
            >
              <Video size={17} aria-hidden="true" />
              {liveActive ? 'Stop camera' : 'Live scanner'}
            </button>
          ) : null}
        </div>

        {liveActive ? (
          <div className={styles.videoWrap}>
            <video ref={videoRef} className={styles.video} playsInline muted />
            <div className={styles.videoBar}>
              <span>Point at the barcode to read it automatically.</span>
              <button type="button" className={styles.clearBtn} onClick={stopLiveCamera} aria-label="Stop camera">
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}

        {photoStatus ? (
          <div className={styles.photoStrip} role="status">
            {photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- local ObjectURL preview
              <img src={photoUrl} alt="Selected product photo" className={styles.photoThumb} />
            ) : null}
            <div className={styles.photoInfo}>
              <p className={styles.photoStatus}>{photoStatus}</p>
              {photoHint ? <p className={styles.photoHint}>{photoHint}</p> : null}
            </div>
            <button
              type="button"
              className={styles.clearBtn}
              onClick={clearPhoto}
              aria-label="Clear photo note"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        ) : null}

        <form className={styles.form} onSubmit={handleSubmit}>
          <div className={styles.field}>
            <label htmlFor={inputId} className={styles.label}>
              Barcode digits or product name
            </label>
            <div className={styles.inputRow}>
              <input
                id={inputId}
                type="search"
                className={styles.searchInput}
                placeholder="e.g. 9300675001014 or Coca-Cola 1.25L"
                value={inputValue}
                onChange={(event) => {
                  const next = event.target.value;
                  setInputValue(next);
                  if (lastAutoBarcodeRef.current && next !== lastAutoBarcodeRef.current) {
                    lastAutoBarcodeRef.current = null;
                  }
                }}
                autoComplete="off"
              />
              <button
                type="submit"
                className={styles.submitBtn}
                disabled={busy || inputValue.trim().length < 2}
              >
                {busy ? (
                  <LoaderCircle className="spin" size={16} aria-hidden="true" />
                ) : (
                  <Search size={16} aria-hidden="true" />
                )}
                {busy ? 'Checking…' : 'Look up'}
              </button>
            </div>
          </div>
        </form>

        {error ? (
          <p className={styles.statusError} role="alert">
            {error}
          </p>
        ) : null}
      </section>

      {result ? (
        <section className={styles.card} aria-label="Lookup results">
          {result.barcode ? (
            <div className={styles.barcodeBanner}>
              <div className={styles.barcodeMain}>
                <p className={styles.barcodeName}>
                  {result.barcode.productName || `Barcode ${result.barcode.code}`}
                </p>
                <p className={styles.barcodeMeta}>
                  {result.barcode.format} · {result.barcode.code}
                  {!result.barcode.validCheckDigit ? ' · check digit unverified' : ''}
                </p>
              </div>
              <span
                className={`${styles.sourcePill}${
                  result.barcode.source === 'none' ? ` ${styles.sourcePillMuted}` : ''
                }`}
              >
                {sourceLabel(result.barcode.source)}
              </span>
            </div>
          ) : null}

          {result.barcode?.source === 'none' ? (
            <p className={styles.barcodeNote}>
              We could not find a product name for this barcode. The shop links below search for
              the digits. Type the product name above to compare by name.
            </p>
          ) : null}

          {result.ownMatches.length > 0 ? (
            <div className={styles.section}>
              <h2 className={styles.sectionTitle}>In your list</h2>
              <ul className={styles.matchList}>
                {result.ownMatches.map((item) => (
                  <li key={item.id} className={styles.matchRow}>
                    <div className={styles.matchLeft}>
                      <RetailerLogo retailer={item.shop} url={item.url} />
                      <div className={styles.matchText}>
                        <p className={styles.matchName}>{item.name}</p>
                        <p className={styles.matchMeta}>
                          <span>{item.shop}</span>
                          <span>· Tracked</span>
                        </p>
                      </div>
                    </div>
                    <div className={styles.matchRight}>
                      {item.price !== null ? (
                        <span className={styles.price}>
                          <DisplayMoney value={item.price} />
                        </span>
                      ) : null}
                      {item.existingProductId ? (
                        <Link
                          href={`/#p-${item.existingProductId}`}
                          className={styles.actionLink}
                        >
                          View in list
                        </Link>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {allMatches.length > 0 ? (
            <div className={styles.section}>
              <h2 className={styles.sectionTitle}>Matching products</h2>
              <ul className={styles.matchList}>
                {allMatches.map((item) => (
                  <li key={item.id} className={styles.matchRow}>
                    <div className={styles.matchLeft}>
                      <RetailerLogo retailer={item.shop} url={item.url} />
                      <div className={styles.matchText}>
                        <p className={styles.matchName}>{item.name}</p>
                        <p className={styles.matchMeta}>
                          <span>{item.shop}</span>
                          <span>
                            ·{' '}
                            {item.source === 'catalogue'
                              ? 'Catalogue'
                              : item.source === 'kmart'
                                ? 'Live Kmart'
                                : item.stale
                                  ? 'Earlier search'
                                  : 'Shared cache'}
                          </span>
                        </p>
                      </div>
                    </div>
                    <div className={styles.matchRight}>
                      {item.price !== null ? (
                        <span className={styles.price}>
                          <DisplayMoney value={item.price} />
                        </span>
                      ) : null}
                      {item.url ? (
                        <>
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noreferrer"
                            className={styles.actionLink}
                          >
                            Open
                            <ExternalLink size={13} aria-hidden="true" />
                          </a>
                          <Link
                            href={`/track?url=${encodeURIComponent(item.url)}&title=${encodeURIComponent(item.name)}`}
                            className={`${styles.actionLink} ${styles.actionTrack}`}
                          >
                            <Plus size={13} aria-hidden="true" />
                            Track
                          </Link>
                        </>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {result.jumpLinks.length > 0 ? (
            <div className={styles.section}>
              <h2 className={styles.sectionTitle}>Compare at shops</h2>
              <ul className={styles.jumpGrid}>
                {result.jumpLinks.map((link) => (
                  <li key={link.key}>
                    <a
                      href={link.href}
                      target="_blank"
                      rel="noreferrer"
                      className={styles.jumpChip}
                    >
                      <RetailerLogo retailer={link.shop} url={link.href} />
                      <span>{link.shop}</span>
                      <ExternalLink size={12} aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {result.pausedJumpLinks.length > 0 ? (
            <div className={styles.section}>
              <h2 className={styles.sectionTitle}>
                Paused shops (search only)
                <InfoTip label="About paused shop links">
                  Automated price checks for Woolworths and Big W are currently paused. These
                  links open the shop search directly so you can check prices yourself.
                </InfoTip>
              </h2>
              <ul className={styles.jumpGrid}>
                {result.pausedJumpLinks.map((link) => (
                  <li key={link.key}>
                    <a
                      href={link.href}
                      target="_blank"
                      rel="noreferrer"
                      className={`${styles.jumpChip} ${styles.jumpChipPaused}`}
                      title={link.pauseNote ?? `${link.shop} is paused`}
                    >
                      <RetailerLogo retailer={link.shop} url={link.href} />
                      <span>{link.shop}</span>
                      <span className={styles.pausedTag}>Paused</span>
                      <ExternalLink size={12} aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
