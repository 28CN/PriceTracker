import { lookup as dnsLookup } from 'node:dns/promises';
import { isIP, type LookupFunction } from 'node:net';
import { Agent, fetch as undiciFetch } from 'undici';

import {
  isBlockedAddress,
  isBlockedHostname,
  isBlockedIPv4,
  isBlockedIPv6
} from './privateHost';

export { isBlockedAddress, isBlockedIPv4, isBlockedIPv6 };

/**
 * SSRF-safe fetch for remote images.
 * - only http/https, no credentials in URL
 * - resolves DNS first and rejects private / loopback / link-local / reserved
 *   IPv4 + IPv6 (incl. IPv4-mapped IPv6 and cloud metadata 169.254.169.254)
 * - follows redirects manually, re-validating every hop (capped)
 * - accepts only image/* responses and enforces a byte cap while streaming
 * - hard timeout across the whole request chain
 *
 * - DNS-rebinding safe: the socket connects through an undici Agent whose
 *   connect.lookup resolves, validates every address and hands only the
 *   validated IP to the socket. SNI / Host stay the original hostname, so TLS
 *   certificate validation is unaffected.
 */

export type SafeFetchErrorCode =
  | 'BAD_URL'
  | 'BAD_PROTOCOL'
  | 'BLOCKED_ADDRESS'
  | 'DNS_FAILED'
  | 'TOO_MANY_REDIRECTS'
  | 'BAD_STATUS'
  | 'BAD_CONTENT_TYPE'
  | 'TOO_LARGE'
  | 'TIMEOUT'
  | 'NETWORK';

export class SafeFetchError extends Error {
  readonly code: SafeFetchErrorCode;
  constructor(code: SafeFetchErrorCode, message: string) {
    super(message);
    this.code = code;
    this.name = 'SafeFetchError';
  }
}

export type LookupFn = (hostname: string) => Promise<{ address: string; family: number }[]>;

export interface SafeFetchOptions {
  maxBytes?: number;
  maxRedirects?: number;
  timeoutMs?: number;
  headers?: Record<string, string>;
  /** Content-type prefix to accept. Default 'image/'. */
  acceptContentType?: string;
  /** Injectable for tests. */
  lookup?: LookupFn;
  /** Injectable for tests. Defaults to undici fetch through a pinned-IP Agent. */
  fetchImpl?: typeof fetch;
}

export interface SafeFetchResult {
  body: Buffer;
  contentType: string;
  finalUrl: string;
  status: number;
}

const defaultLookup: LookupFn = (hostname) => dnsLookup(hostname, { all: true, verbatim: true });

/** Validate URL syntax/protocol and that every resolved address is public. */
export async function assertSafeUrl(raw: string, lookup: LookupFn = defaultLookup): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new SafeFetchError('BAD_URL', 'Invalid URL');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new SafeFetchError('BAD_PROTOCOL', `Protocol ${url.protocol} not allowed`);
  }
  if (url.username || url.password) {
    throw new SafeFetchError('BAD_URL', 'Credentials in URL not allowed');
  }
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host) throw new SafeFetchError('BAD_URL', 'Missing host');

  if (isIP(host)) {
    if (isBlockedAddress(host)) throw new SafeFetchError('BLOCKED_ADDRESS', 'Address not allowed');
    return url;
  }
  if (isBlockedHostname(host)) {
    throw new SafeFetchError('BLOCKED_ADDRESS', 'Host not allowed');
  }

  let records: { address: string; family: number }[];
  try {
    records = await lookup(host);
  } catch {
    throw new SafeFetchError('DNS_FAILED', 'DNS lookup failed');
  }
  if (!records.length) throw new SafeFetchError('DNS_FAILED', 'No DNS records');
  if (records.some((r) => isBlockedAddress(r.address))) {
    throw new SafeFetchError('BLOCKED_ADDRESS', 'Resolved address not allowed');
  }
  return url;
}

/**
 * Node-style lookup for net/tls connect: resolves via `lookup`, rejects if ANY
 * address is non-public, and returns only validated addresses.
 */
export function createValidatingLookup(lookup: LookupFn = defaultLookup): LookupFunction {
  return ((hostname: string, options: { all?: boolean }, callback: (...args: unknown[]) => void) => {
    const host = hostname.replace(/^\[|\]$/g, '');
    const done = (records: { address: string; family: number }[]) => {
      if (!records.length) return callback(new SafeFetchError('DNS_FAILED', 'No DNS records'));
      if (records.some((r) => isBlockedAddress(r.address))) {
        return callback(new SafeFetchError('BLOCKED_ADDRESS', 'Resolved address not allowed'));
      }
      if (options?.all) return callback(null, records);
      callback(null, records[0].address, records[0].family);
    };
    const literal = isIP(host);
    if (literal) return done([{ address: host, family: literal }]);
    lookup(host).then(done, () => callback(new SafeFetchError('DNS_FAILED', 'DNS lookup failed')));
  }) as unknown as LookupFunction;
}

function createPinnedFetch(lookup: LookupFn): { fetchImpl: typeof fetch; close: () => Promise<void> } {
  const agent = new Agent({ connect: { lookup: createValidatingLookup(lookup) } });
  const fetchImpl = ((input: string, init: RequestInit = {}) =>
    undiciFetch(input, { ...(init as object), dispatcher: agent } as Parameters<typeof undiciFetch>[1])) as unknown as typeof fetch;
  return { fetchImpl, close: () => agent.close().catch(() => {}) };
}

async function readCapped(res: Response, maxBytes: number): Promise<Buffer> {
  if (!res.body) return Buffer.alloc(0);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new SafeFetchError('TOO_LARGE', 'Response exceeds size limit');
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

export async function safeFetch(rawUrl: string, options: SafeFetchOptions = {}): Promise<SafeFetchResult> {
  const {
    maxBytes = 8 * 1024 * 1024,
    maxRedirects = 3,
    timeoutMs = 8_000,
    headers = {},
    acceptContentType = 'image/',
    lookup = defaultLookup,
    fetchImpl: injectedFetch
  } = options;
  // A fresh Agent per call: every hop's connection re-resolves and re-validates.
  const pinned = injectedFetch ? null : createPinnedFetch(lookup);
  const fetchImpl = injectedFetch ?? pinned!.fetchImpl;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let current = rawUrl;
    for (let hop = 0; ; hop++) {
      const url = await assertSafeUrl(current, lookup);
      let res: Response;
      try {
        res = await fetchImpl(url.toString(), {
          headers,
          redirect: 'manual',
          cache: 'no-store',
          signal: controller.signal
        });
      } catch (err) {
        if (controller.signal.aborted) throw new SafeFetchError('TIMEOUT', 'Request timed out');
        const blocked = findSafeFetchError(err);
        if (blocked) throw blocked;
        throw new SafeFetchError('NETWORK', 'Network error');
      }

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        await res.body?.cancel().catch(() => {});
        if (!location) throw new SafeFetchError('BAD_STATUS', 'Redirect without Location');
        if (hop >= maxRedirects) throw new SafeFetchError('TOO_MANY_REDIRECTS', 'Too many redirects');
        current = new URL(location, url).toString();
        continue;
      }

      if (!res.ok) {
        await res.body?.cancel().catch(() => {});
        throw new SafeFetchError('BAD_STATUS', `Upstream status ${res.status}`);
      }
      const contentType = (res.headers.get('content-type') || '').toLowerCase().trim();
      if (!contentType.startsWith(acceptContentType)) {
        await res.body?.cancel().catch(() => {});
        throw new SafeFetchError('BAD_CONTENT_TYPE', `Content-Type ${contentType || '(none)'} not allowed`);
      }
      const declared = Number(res.headers.get('content-length') || 0);
      if (declared > maxBytes) {
        await res.body?.cancel().catch(() => {});
        throw new SafeFetchError('TOO_LARGE', 'Declared size exceeds limit');
      }
      let body: Buffer;
      try {
        body = await readCapped(res, maxBytes);
      } catch (err) {
        if (err instanceof SafeFetchError) throw err;
        if (controller.signal.aborted) throw new SafeFetchError('TIMEOUT', 'Request timed out');
        throw new SafeFetchError('NETWORK', 'Body read failed');
      }
      return { body, contentType, finalUrl: url.toString(), status: res.status };
    }
  } finally {
    clearTimeout(timer);
    await pinned?.close();
  }
}

function findSafeFetchError(err: unknown): SafeFetchError | null {
  for (let e: unknown = err, i = 0; e && i < 5; i++) {
    if (e instanceof SafeFetchError) return e;
    e = (e as { cause?: unknown }).cause;
  }
  return null;
}
