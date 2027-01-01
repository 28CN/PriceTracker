import { detectRetailer } from '@/lib/retailerMeta';

function autoShopName(url: string): string {
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) return '';
  try {
    const hostname = new URL(trimmed).hostname;
    if (!hostname.includes('.')) return '';
  } catch {
    return '';
  }
  return detectRetailer(trimmed);
}

export type AddLinkDraft = {
  url: string;
  retailer: string;
  /** True after the user typed a shop name that is not the one guessed from the URL. */
  retailerManual: boolean;
};

export function emptyAddLink(): AddLinkDraft {
  return { url: '', retailer: '', retailerManual: false };
}

export function addLinkFromUrl(url: string, retailer?: string): AddLinkDraft {
  return {
    url,
    retailer: retailer || autoShopName(url),
    retailerManual: false
  };
}

export function patchAddLink(
  link: AddLinkDraft,
  patch: { url?: string; retailer?: string }
): AddLinkDraft {
  if (patch.retailer !== undefined && patch.url === undefined) {
    const retailer = patch.retailer;
    return {
      ...link,
      retailer,
      retailerManual: retailer.trim().length > 0
    };
  }

  if (patch.url !== undefined) {
    const url = patch.url;
    return {
      ...link,
      url,
      retailer: link.retailerManual ? link.retailer : autoShopName(url)
    };
  }

  return link;
}
