import { describe, expect, it } from 'vitest';

import {
  detectRetailer,
  hasCrawlerSupport,
  isValidHttpUrl,
  retailerKey,
  shopDisplayName,
  SUPPORTED_RETAILERS
} from './retailer';

describe('retailerKey', () => {
  it('resolves known Australian shops from both URLs and names', () => {
    expect(retailerKey('https://www.woolworths.com.au/shop/product/123')).toBe('woolworths');
    expect(retailerKey('Woolworths')).toBe('woolworths');
    expect(retailerKey('https://www.chemistwarehouse.com.au/buy/1')).toBe('chemistwarehouse');
    expect(retailerKey('Chemist Warehouse')).toBe('chemistwarehouse');
    expect(retailerKey('The Reject Shop')).toBe('therejectshop');
    expect(retailerKey('https://rejectshop.com.au/p/1')).toBe('therejectshop');
    expect(retailerKey('Best & Less')).toBe('bestandless');
    expect(retailerKey('Auto Barn')).toBe('autobarn');
    expect(retailerKey('Autobarn')).toBe('autobarn');
  });

  it('returns null for unknown or empty shops so CSS falls back to theme accent', () => {
    expect(retailerKey('Corner Hardware')).toBeNull();
    expect(retailerKey('https://corner-hardware.example/item')).toBeNull();
    expect(retailerKey('')).toBeNull();
    expect(retailerKey(null)).toBeNull();
  });
});

describe('isValidHttpUrl', () => {
  it('accepts public shop URLs and standard http/https ports', () => {
    expect(isValidHttpUrl('https://www.kmart.com.au/product/x')).toBe(true);
    expect(isValidHttpUrl('https://www.bunnings.com.au/y_p123')).toBe(true);
    expect(isValidHttpUrl('http://example.com:80/item')).toBe(true);
    expect(isValidHttpUrl('https://example.com:443/item')).toBe(true);
    expect(isValidHttpUrl('http://example.com:443/item')).toBe(true);
    expect(isValidHttpUrl('https://93.184.216.34/item')).toBe(true);
    expect(isValidHttpUrl('https://[2606:4700:4700::1111]/item')).toBe(true);
  });

  it('rejects non-http(s) schemes and malformed URLs', () => {
    for (const url of ['', 'not-a-url', 'ftp://example.com/x', 'file:///etc/passwd', 'javascript:alert(1)']) {
      expect(isValidHttpUrl(url), url).toBe(false);
    }
  });

  it('rejects URLs with username or password', () => {
    for (const url of [
      'https://user:pass@www.kmart.com.au/product/x',
      'https://user@www.kmart.com.au/product/x',
      'https://:pass@www.kmart.com.au/product/x'
    ]) {
      expect(isValidHttpUrl(url), url).toBe(false);
    }
  });

  it('rejects localhost, local suffixes, and single-label hostnames', () => {
    for (const url of [
      'http://localhost/',
      'http://localhost./',
      'http://app.localhost/',
      'http://printer.local/',
      'http://metadata.google.internal/',
      'http://router.lan/',
      'http://nas.home.arpa/',
      'http://intranet/admin'
    ]) {
      expect(isValidHttpUrl(url), url).toBe(false);
    }
  });

  it('rejects private, loopback, link-local, CGNAT, and reserved IPv4 literals', () => {
    for (const url of [
      'http://0.0.0.0/',
      'http://10.0.0.1/',
      'http://100.64.0.1/',
      'http://127.0.0.1/',
      'http://169.254.169.254/latest/meta-data/',
      'http://172.16.0.1/',
      'http://192.168.1.1/',
      'http://198.18.0.1/',
      'http://224.0.0.1/',
      'http://240.0.0.1/',
      'http://2130706433/', // decimal 127.0.0.1
      'http://0177.0.0.1/', // octal 127.0.0.1
      'http://0x7f000001/' // hex 127.0.0.1
    ]) {
      expect(isValidHttpUrl(url), url).toBe(false);
    }
  });

  it('rejects private, loopback, link-local, IPv4-mapped, and NAT64 IPv6 literals', () => {
    for (const url of [
      'http://[::]/',
      'http://[::1]/',
      'http://[fc00::1]/',
      'http://[fd12:3456::1]/',
      'http://[fe80::1]/',
      'http://[::ffff:127.0.0.1]/',
      'http://[::ffff:10.0.0.1]/',
      'http://[::ffff:169.254.169.254]/',
      'http://[64:ff9b::1]/',
      'http://[64:ff9b::8.8.8.8]/'
    ]) {
      expect(isValidHttpUrl(url), url).toBe(false);
    }
  });

  it('rejects non-standard ports', () => {
    expect(isValidHttpUrl('https://example.com:8443/')).toBe(false);
    expect(isValidHttpUrl('http://example.com:8080/')).toBe(false);
    expect(isValidHttpUrl('https://www.kmart.com.au:3000/product/x')).toBe(false);
  });
});

describe('shop names', () => {
  it('knows JB Hi-Fi, Officeworks and other shops by their own names', () => {
    expect(detectRetailer('https://www.jbhifi.com.au/products/hot-wheels-fast-and-furious-premium')).toBe('JB Hi-Fi');
    expect(detectRetailer('https://www.officeworks.com.au/shop/officeworks/p/x')).toBe('Officeworks');
    expect(detectRetailer('https://www.kmart.com.au/product/x-1/')).toBe('Kmart');
  });

  it('does not claim a price crawler for the newly named shops', () => {
    expect(hasCrawlerSupport('https://www.jbhifi.com.au/products/x')).toBe(false);
    expect(SUPPORTED_RETAILERS.some((shop) => shop.name === 'JB Hi-Fi')).toBe(false);
  });

  it('shows the proper name for links saved with a guessed name', () => {
    const jb = 'https://www.jbhifi.com.au/products/hot-wheels-fast-and-furious-premium';
    expect(shopDisplayName('Jbhifi', jb)).toBe('JB Hi-Fi');
    expect(shopDisplayName('', jb)).toBe('JB Hi-Fi');
    expect(shopDisplayName('JB Hi-Fi', jb)).toBe('JB Hi-Fi');
    expect(shopDisplayName('My local JB', jb)).toBe('My local JB');
    expect(shopDisplayName('Kmart', 'https://www.kmart.com.au/product/x-1/')).toBe('Kmart');
    expect(shopDisplayName('Someshop', 'https://www.someshop.example/p/1')).toBe('Someshop');
  });
});
