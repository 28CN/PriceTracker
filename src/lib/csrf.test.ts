import { describe, expect, test } from 'vitest';

import { isCrossSiteWrite } from './csrf';

describe('isCrossSiteWrite', () => {
  test('allows matching origin and host', () => {
    expect(
      isCrossSiteWrite({
        origin: 'https://pt.example',
        host: 'pt.example',
        secFetchSite: 'same-origin'
      })
    ).toBe(false);
    expect(
      isCrossSiteWrite({
        origin: 'http://localhost:3000',
        host: 'localhost:3000',
        secFetchSite: null
      })
    ).toBe(false);
  });

  test('blocks mismatched or malformed origin', () => {
    expect(
      isCrossSiteWrite({
        origin: 'https://evil.example',
        host: 'pt.example',
        secFetchSite: 'cross-site'
      })
    ).toBe(true);
    expect(
      isCrossSiteWrite({
        origin: 'null',
        host: 'pt.example',
        secFetchSite: null
      })
    ).toBe(true);
    expect(
      isCrossSiteWrite({
        origin: 'https://pt.example',
        host: null,
        secFetchSite: null
      })
    ).toBe(true);
  });

  test('handles missing origin using sec-fetch-site', () => {
    expect(
      isCrossSiteWrite({ origin: null, host: 'pt.example', secFetchSite: 'cross-site' })
    ).toBe(true);
    expect(
      isCrossSiteWrite({ origin: null, host: 'pt.example', secFetchSite: 'same-site' })
    ).toBe(true);
    expect(
      isCrossSiteWrite({ origin: null, host: 'pt.example', secFetchSite: 'same-origin' })
    ).toBe(false);
    expect(
      isCrossSiteWrite({ origin: null, host: 'pt.example', secFetchSite: 'none' })
    ).toBe(false);
    expect(
      isCrossSiteWrite({ origin: null, host: 'pt.example', secFetchSite: null })
    ).toBe(false);
  });
});
