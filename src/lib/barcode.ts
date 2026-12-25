/**
 * Pure barcode validation and zero-dependency 1D scanline fallback decoder
 * (EAN-13 / UPC-A / EAN-8) for browsers without native `BarcodeDetector`.
 */

export type BarcodeFormat = 'EAN-8' | 'UPC-A' | 'EAN-13' | 'GTIN-14' | 'Barcode';

const DIGIT_ONLY_RE = /^\d{8,14}$/;
const VALID_GTIN_LENGTHS = new Set([8, 12, 13, 14]);

/** Strip whitespace/hyphens and validate an 8–14 digit barcode string. */
export function normaliseBarcode(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/[\s-]+/g, '').trim();
  if (!DIGIT_ONLY_RE.test(cleaned)) return null;
  return cleaned;
}

/** Standard GS1 modulo-10 check digit validation for EAN-8, UPC-A, EAN-13, GTIN-14. */
export function hasValidGtinCheckDigit(code: string): boolean {
  if (!VALID_GTIN_LENGTHS.has(code.length) || !/^\d+$/.test(code)) {
    return false;
  }
  let sum = 0;
  const payloadLen = code.length - 1;
  for (let i = 0; i < payloadLen; i += 1) {
    const digit = code.charCodeAt(payloadLen - 1 - i) - 48;
    sum += i % 2 === 0 ? digit * 3 : digit;
  }
  const expected = (10 - (sum % 10)) % 10;
  const actual = code.charCodeAt(payloadLen) - 48;
  return expected === actual;
}

export function barcodeFormatLabel(code: string): BarcodeFormat {
  switch (code.length) {
    case 8:
      return 'EAN-8';
    case 12:
      return 'UPC-A';
    case 13:
      return 'EAN-13';
    case 14:
      return 'GTIN-14';
    default:
      return 'Barcode';
  }
}

// ---------------------------------------------------------------------------
// Pure 1D EAN-13 / UPC-A / EAN-8 scanline decoder (no external dependencies)
// ---------------------------------------------------------------------------

// Module widths for L-codes (odd parity, light-dark-light-dark) and R-codes (dark-light-dark-light).
const L_PATTERNS: readonly (readonly [number, number, number, number])[] = [
  [3, 2, 1, 1], // 0
  [2, 2, 2, 1], // 1
  [2, 1, 2, 2], // 2
  [1, 4, 1, 1], // 3
  [1, 1, 3, 2], // 4
  [1, 2, 3, 1], // 5
  [1, 1, 1, 4], // 6
  [1, 3, 1, 2], // 7
  [1, 2, 1, 3], // 8
  [3, 1, 1, 2]  // 9
];

// G-codes are the reverse of L-codes (even parity).
const G_PATTERNS: readonly (readonly [number, number, number, number])[] = L_PATTERNS.map(
  ([a, b, c, d]) => [d, c, b, a] as const
);

// First digit of EAN-13 encoded by the L/G parity pattern of the 6 left digits.
const FIRST_DIGIT_BY_PARITY: Readonly<Record<string, string>> = {
  LLLLLL: '0',
  LLGLGG: '1',
  LLGGLG: '2',
  LLGGGL: '3',
  LGLLGG: '4',
  LGGLLG: '5',
  LGGGLL: '6',
  LGLGLG: '7',
  LGLGGL: '8',
  LGGLGL: '9'
};

type Run = { dark: boolean; length: number };

function matchDigitPattern(
  runs: readonly Run[],
  offset: number,
  patterns: readonly (readonly [number, number, number, number])[]
): { digit: number; error: number } | null {
  const r0 = runs[offset].length;
  const r1 = runs[offset + 1].length;
  const r2 = runs[offset + 2].length;
  const r3 = runs[offset + 3].length;
  const total = r0 + r1 + r2 + r3;
  if (total <= 0) return null;

  const unit = total / 7;
  let bestDigit = -1;
  let bestError = Number.POSITIVE_INFINITY;

  for (let d = 0; d < patterns.length; d += 1) {
    const p = patterns[d];
    const err =
      Math.abs(r0 / unit - p[0]) +
      Math.abs(r1 / unit - p[1]) +
      Math.abs(r2 / unit - p[2]) +
      Math.abs(r3 / unit - p[3]);
    if (err < bestError) {
      bestError = err;
      bestDigit = d;
    }
  }

  // Require tight module match to avoid noise false positives.
  if (bestDigit < 0 || bestError > 1.35) return null;
  return { digit: bestDigit, error: bestError };
}

function isStartOrEndGuard(runs: readonly Run[], idx: number): number | null {
  if (idx + 2 >= runs.length) return null;
  if (!runs[idx].dark || runs[idx + 1].dark || !runs[idx + 2].dark) return null;
  const a = runs[idx].length;
  const b = runs[idx + 1].length;
  const c = runs[idx + 2].length;
  const avg = (a + b + c) / 3;
  if (avg < 1) return null;
  if (
    Math.abs(a - avg) > avg * 0.65 ||
    Math.abs(b - avg) > avg * 0.65 ||
    Math.abs(c - avg) > avg * 0.65
  ) {
    return null;
  }
  return avg;
}

function isCentreGuard(runs: readonly Run[], idx: number, moduleWidth: number): boolean {
  if (idx + 4 >= runs.length) return false;
  if (
    runs[idx].dark ||
    !runs[idx + 1].dark ||
    runs[idx + 2].dark ||
    !runs[idx + 3].dark ||
    runs[idx + 4].dark
  ) {
    return false;
  }
  for (let i = 0; i < 5; i += 1) {
    const ratio = runs[idx + i].length / moduleWidth;
    if (ratio < 0.35 || ratio > 2.2) return false;
  }
  return true;
}

function decodeEan13FromRuns(runs: readonly Run[]): string | null {
  // EAN-13 needs 3 (start) + 24 (left) + 5 (centre) + 24 (right) + 3 (end) = 59 runs.
  if (runs.length < 59) return null;

  for (let start = 0; start <= runs.length - 59; start += 1) {
    const startModule = isStartOrEndGuard(runs, start);
    if (startModule === null) continue;

    // Quiet zone check when a preceding light run exists.
    if (start > 0 && !runs[start - 1].dark && runs[start - 1].length < startModule * 3) {
      continue;
    }

    let parity = '';
    const leftDigits: number[] = [];
    let ok = true;

    for (let i = 0; i < 6; i += 1) {
      const offset = start + 3 + i * 4;
      const lMatch = matchDigitPattern(runs, offset, L_PATTERNS);
      const gMatch = matchDigitPattern(runs, offset, G_PATTERNS);
      if (!lMatch && !gMatch) {
        ok = false;
        break;
      }
      if (lMatch && (!gMatch || lMatch.error <= gMatch.error)) {
        parity += 'L';
        leftDigits.push(lMatch.digit);
      } else if (gMatch) {
        parity += 'G';
        leftDigits.push(gMatch.digit);
      }
    }
    if (!ok) continue;

    const firstDigit = FIRST_DIGIT_BY_PARITY[parity];
    if (!firstDigit) continue;

    const centreIdx = start + 27;
    if (!isCentreGuard(runs, centreIdx, startModule)) continue;

    const rightDigits: number[] = [];
    for (let i = 0; i < 6; i += 1) {
      const offset = centreIdx + 5 + i * 4;
      const rMatch = matchDigitPattern(runs, offset, L_PATTERNS);
      if (!rMatch) {
        ok = false;
        break;
      }
      rightDigits.push(rMatch.digit);
    }
    if (!ok) continue;

    const endIdx = centreIdx + 29;
    if (isStartOrEndGuard(runs, endIdx) === null) continue;

    const code = `${firstDigit}${leftDigits.join('')}${rightDigits.join('')}`;
    if (hasValidGtinCheckDigit(code)) {
      return code;
    }
  }
  return null;
}

function decodeEan8FromRuns(runs: readonly Run[]): string | null {
  // EAN-8 needs 3 (start) + 16 (left) + 5 (centre) + 16 (right) + 3 (end) = 43 runs.
  if (runs.length < 43) return null;

  for (let start = 0; start <= runs.length - 43; start += 1) {
    const startModule = isStartOrEndGuard(runs, start);
    if (startModule === null) continue;

    const leftDigits: number[] = [];
    let ok = true;
    for (let i = 0; i < 4; i += 1) {
      const match = matchDigitPattern(runs, start + 3 + i * 4, L_PATTERNS);
      if (!match) {
        ok = false;
        break;
      }
      leftDigits.push(match.digit);
    }
    if (!ok) continue;

    const centreIdx = start + 19;
    if (!isCentreGuard(runs, centreIdx, startModule)) continue;

    const rightDigits: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      const match = matchDigitPattern(runs, centreIdx + 5 + i * 4, L_PATTERNS);
      if (!match) {
        ok = false;
        break;
      }
      rightDigits.push(match.digit);
    }
    if (!ok) continue;

    const endIdx = centreIdx + 21;
    if (isStartOrEndGuard(runs, endIdx) === null) continue;

    const code = `${leftDigits.join('')}${rightDigits.join('')}`;
    if (hasValidGtinCheckDigit(code)) {
      return code;
    }
  }
  return null;
}

function buildRuns(luminance: Uint8Array, threshold: number): Run[] {
  const runs: Run[] = [];
  if (luminance.length === 0) return runs;
  let dark = luminance[0] < threshold;
  let length = 1;
  for (let i = 1; i < luminance.length; i += 1) {
    const nextDark = luminance[i] < threshold;
    if (nextDark === dark) {
      length += 1;
    } else {
      runs.push({ dark, length });
      dark = nextDark;
      length = 1;
    }
  }
  runs.push({ dark, length });
  return runs;
}

/**
 * Decode an EAN-13 (including UPC-A as 0-prefixed EAN-13) or EAN-8 barcode from
 * a single grayscale luminance scanline (`0..255`). Tries both forward and reversed
 * directions so upside-down photos still decode.
 */
export function decodeEanFromScanline(luminance: Uint8Array): string | null {
  if (luminance.length < 70) return null;

  let min = 255;
  let max = 0;
  for (let i = 0; i < luminance.length; i += 1) {
    const v = luminance[i];
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (max - min < 32) return null;

  // Try midpoint and slightly darker/lighter thresholds to handle uneven lighting.
  const mid = (min + max) / 2;
  const thresholds = [mid, min + (max - min) * 0.42, min + (max - min) * 0.58];

  for (const threshold of thresholds) {
    const runs = buildRuns(luminance, threshold);
    const ean13 = decodeEan13FromRuns(runs);
    if (ean13) return ean13;
    const ean8 = decodeEan8FromRuns(runs);
    if (ean8) return ean8;

    const reversed = [...runs].reverse();
    const rev13 = decodeEan13FromRuns(reversed);
    if (rev13) return rev13;
    const rev8 = decodeEan8FromRuns(reversed);
    if (rev8) return rev8;
  }

  return null;
}

/**
 * Scan multiple horizontal and vertical slices of an RGBA image buffer for an
 * EAN-13 / UPC-A / EAN-8 barcode. Pure TypeScript, zero paid services.
 */
export function decodeBarcodeFromRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): string | null {
  if (width < 70 || height < 20 || rgba.length < width * height * 4) {
    return null;
  }

  const hits = new Map<string, number>();
  const recordHit = (code: string | null): string | null => {
    if (!code) return null;
    const count = (hits.get(code) ?? 0) + 1;
    hits.set(code, count);
    return count >= 2 ? code : null;
  };

  // Sample 23 horizontal scanlines across the middle 80% of the frame.
  const rowBuf = new Uint8Array(width);
  const rowSteps = 23;
  for (let s = 0; s < rowSteps; s += 1) {
    const y = Math.floor(height * (0.1 + (0.8 * s) / (rowSteps - 1)));
    const rowStart = y * width * 4;
    for (let x = 0; x < width; x += 1) {
      const p = rowStart + x * 4;
      rowBuf[x] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
    }
    const consensus = recordHit(decodeEanFromScanline(rowBuf));
    if (consensus) return consensus;
  }

  // Also sample 11 vertical scanlines in case the photo is rotated 90 degrees.
  if (height >= 70) {
    const colBuf = new Uint8Array(height);
    const colSteps = 11;
    for (let s = 0; s < colSteps; s += 1) {
      const x = Math.floor(width * (0.15 + (0.7 * s) / (colSteps - 1)));
      for (let y = 0; y < height; y += 1) {
        const p = (y * width + x) * 4;
        colBuf[y] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
      }
      const consensus = recordHit(decodeEanFromScanline(colBuf));
      if (consensus) return consensus;
    }
  }

  // If only one scanline matched (e.g. narrow barcode strip), return the highest-count match.
  let best: string | null = null;
  let bestCount = 0;
  for (const [code, count] of hits.entries()) {
    if (count > bestCount) {
      best = code;
      bestCount = count;
    }
  }
  return best;
}
