import { isBlockedHostname } from './net/privateHost';

export {
  detectRetailer,
  hasCrawlerSupport,
  retailerKey,
  shopDisplayName,
  retailerLogoSource,
  SUPPORTED_RETAILERS,
  type RetailerEntry,
  type RetailerLogoSource
} from './retailerMeta';

export function isValidHttpUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }
  if (parsed.username || parsed.password) {
    return false;
  }
  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    return false;
  }
  if (isBlockedHostname(parsed.hostname)) {
    return false;
  }
  return true;
}
