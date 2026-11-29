export type CrossSiteWriteHeaders = {
  origin: string | null | undefined;
  host: string | null | undefined;
  secFetchSite: string | null | undefined;
};

/** True when browser headers show a cross-site (or unverified) write request. */
export function isCrossSiteWrite({ origin, host, secFetchSite }: CrossSiteWriteHeaders): boolean {
  if (origin) {
    let originHost: string;
    try {
      originHost = new URL(origin).host.toLowerCase();
    } catch {
      return true;
    }
    const expectedHost = (host || '').split(',')[0].trim().toLowerCase();
    if (!expectedHost) return true;
    return originHost !== expectedHost;
  }
  const fetchSite = secFetchSite?.toLowerCase();
  return fetchSite === 'cross-site' || fetchSite === 'same-site';
}
