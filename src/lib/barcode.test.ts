import { describe, expect, it } from 'vitest';

import {
  barcodeFormatLabel,
  decodeBarcodeFromRgba,
  decodeEanFromScanline,
  hasValidGtinCheckDigit,
  normaliseBarcode
} from './barcode';

const L_BITS = [
  '0001101',
  '0011001',
  '0010011',
  '0111101',
  '0100011',
  '0110001',
  '0101111',
  '0111011',
  '0110111',
  '0001011'
];
const G_BITS = [
  '0100111',
  '0110011',
  '0011011',
  '0100001',
  '0011101',
  '0111001',
  '0000101',
  '0010001',
  '0001001',
  '0010111'
];
const R_BITS = [
  '1110010',
  '1100110',
  '1101100',
  '1000010',
  '1011100',
  '1001110',
  '1010000',
  '1000100',
  '1001000',
  '1110100'
];
const PARITY = [
  'LLLLLL',
  'LLGLGG',
  'LLGGLG',
  'LLGGGL',
  'LGLLGG',
  'LGGLLG',
  'LGGGLL',
  'LGLGLG',
  'LGLGGL',
  'LGGLGL'
];

function renderEan13Bits(code: string): string {
  const first = Number(code[0]);
  const parity = PARITY[first];
  let bits = '0000000000' + '101';
  for (let i = 0; i < 6; i += 1) {
    const d = Number(code[i + 1]);
    bits += parity[i] === 'L' ? L_BITS[d] : G_BITS[d];
  }
  bits += '01010';
  for (let i = 0; i < 6; i += 1) {
    const d = Number(code[i + 7]);
    bits += R_BITS[d];
  }
  bits += '101' + '0000000000';
  return bits;
}

function renderEan8Bits(code: string): string {
  let bits = '00000000' + '101';
  for (let i = 0; i < 4; i += 1) {
    bits += L_BITS[Number(code[i])];
  }
  bits += '01010';
  for (let i = 0; i < 4; i += 1) {
    bits += R_BITS[Number(code[i + 4])];
  }
  bits += '101' + '00000000';
  return bits;
}

function bitsToScanline(bits: string, scale = 3, reverse = false): Uint8Array {
  const ordered = reverse ? bits.split('').reverse().join('') : bits;
  const line = new Uint8Array(ordered.length * scale);
  for (let i = 0; i < ordered.length; i += 1) {
    const lum = ordered[i] === '1' ? 24 : 240;
    for (let s = 0; s < scale; s += 1) {
      line[i * scale + s] = lum;
    }
  }
  return line;
}

describe('barcode helpers', () => {
  it('normalises valid 8–14 digit barcodes and rejects non-barcodes', () => {
    expect(normaliseBarcode('9300675 024235')).toBe('9300675024235');
    expect(normaliseBarcode('9300-675-024-235')).toBe('9300675024235');
    expect(normaliseBarcode('1234567')).toBeNull();
    expect(normaliseBarcode('coca cola')).toBeNull();
    expect(normaliseBarcode('')).toBeNull();
  });

  it('validates GS1 check digits for EAN-13, UPC-A and EAN-8', () => {
    expect(hasValidGtinCheckDigit('9300675024235')).toBe(true); // Coca-Cola AU
    expect(hasValidGtinCheckDigit('9300675024236')).toBe(false);
    expect(hasValidGtinCheckDigit('036000291452')).toBe(true); // UPC-A
    expect(hasValidGtinCheckDigit('96385074')).toBe(true); // EAN-8
    expect(hasValidGtinCheckDigit('96385075')).toBe(false);
  });

  it('labels common barcode formats', () => {
    expect(barcodeFormatLabel('96385074')).toBe('EAN-8');
    expect(barcodeFormatLabel('036000291452')).toBe('UPC-A');
    expect(barcodeFormatLabel('9300675024235')).toBe('EAN-13');
    expect(barcodeFormatLabel('19300675024232')).toBe('GTIN-14');
  });
});

describe('pure 1D scanline fallback decoder', () => {
  it('decodes synthetic EAN-13 scanlines (normal and upside-down)', () => {
    const code = '9300675024235';
    const bits = renderEan13Bits(code);
    expect(decodeEanFromScanline(bitsToScanline(bits, 3, false))).toBe(code);
    expect(decodeEanFromScanline(bitsToScanline(bits, 2, true))).toBe(code);
  });

  it('decodes synthetic EAN-8 scanlines', () => {
    const code = '96385074';
    const bits = renderEan8Bits(code);
    expect(decodeEanFromScanline(bitsToScanline(bits, 3, false))).toBe(code);
  });

  it('returns null on blank or low-contrast scanlines', () => {
    const blank = new Uint8Array(300).fill(210);
    expect(decodeEanFromScanline(blank)).toBeNull();
  });

  it('decodes an EAN-13 barcode from an RGBA image buffer', () => {
    const code = '9310072011691'; // Arnott's Tim Tam AU
    const line = bitsToScanline(renderEan13Bits(code), 2, false);
    const width = line.length;
    const height = 60;
    const rgba = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const lum = y >= 10 && y <= 50 ? line[x] : 245;
        const p = (y * width + x) * 4;
        rgba[p] = lum;
        rgba[p + 1] = lum;
        rgba[p + 2] = lum;
        rgba[p + 3] = 255;
      }
    }
    expect(decodeBarcodeFromRgba(rgba, width, height)).toBe(code);
  });
});
