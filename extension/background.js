/* global chrome */
// Track in PriceTracker service worker.
// Handles toolbar/context-menu fallback to /track, scoped token storage,
// cached lookups, one-tap tracking, attaching a link to an existing product,
// the short search of the user's products, and revocation for the shop panel.
const SITE = 'https://pricetracker-au.vercel.app';
const MENU_ID = 'track-in-pricetracker';
const CACHE_TTL_MS = 5 * 60 * 1000;
const TOKEN_KEY = 'pt_token';
const USERNAME_KEY = 'pt_username';
const HIDDEN_SHOPS_KEY = 'pt_hidden_shops';
const SESSION_CACHE_PREFIX = 'pt_lookup:';

const TRACKING_KEYS = new Set([
  'gclid',
  'gclsrc',
  'dclid',
  'fbclid',
  'msclkid',
  'srsltid',
  'mc_cid',
  'mc_eid',
  '_ga',
  'yclid',
  'twclid'
]);

const memoryCache = new Map();

function siteOrigin() {
  try {
    return new URL(SITE).origin;
  } catch {
    return SITE;
  }
}

function isSiteSender(sender) {
  const url = sender && typeof sender.url === 'string' ? sender.url : '';
  if (!url) return false;
  try {
    return new URL(url).origin === siteOrigin();
  } catch {
    return false;
  }
}

function cleanLookupUrl(raw) {
  try {
    const parsed = new URL(String(raw || '').trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    parsed.hash = '';
    parsed.hostname = parsed.hostname.toLowerCase();
    for (const key of [...parsed.searchParams.keys()]) {
      const lower = key.toLowerCase();
      if (TRACKING_KEYS.has(lower) || lower.startsWith('utm_')) {
        parsed.searchParams.delete(key);
      }
    }
    if (parsed.pathname.length > 1 && parsed.pathname.endsWith('/')) {
      parsed.pathname = parsed.pathname.slice(0, -1);
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

async function readCachedLookup(key) {
  const now = Date.now();
  const inMem = memoryCache.get(key);
  if (inMem) {
    if (now - inMem.at < CACHE_TTL_MS) return inMem.data;
    memoryCache.delete(key);
  }
  try {
    if (chrome.storage && chrome.storage.session) {
      const storageKey = `${SESSION_CACHE_PREFIX}${key}`;
      const stored = await chrome.storage.session.get(storageKey);
      const entry = stored && stored[storageKey];
      if (entry && typeof entry.at === 'number' && now - entry.at < CACHE_TTL_MS) {
        memoryCache.set(key, entry);
        return entry.data;
      }
    }
  } catch {
    /* session storage unavailable */
  }
  return null;
}

async function writeCachedLookup(key, data) {
  const entry = { at: Date.now(), data };
  memoryCache.set(key, entry);
  if (memoryCache.size > 120) {
    const oldest = memoryCache.keys().next().value;
    if (oldest) memoryCache.delete(oldest);
  }
  try {
    if (chrome.storage && chrome.storage.session) {
      await chrome.storage.session.set({ [`${SESSION_CACHE_PREFIX}${key}`]: entry });
    }
  } catch {
    /* ignore quota errors */
  }
}

async function clearLookupCache() {
  memoryCache.clear();
  try {
    if (chrome.storage && chrome.storage.session) {
      const all = await chrome.storage.session.get(null);
      const keys = Object.keys(all || {}).filter((k) => k.startsWith(SESSION_CACHE_PREFIX));
      if (keys.length > 0) await chrome.storage.session.remove(keys);
    }
  } catch {
    /* ignore */
  }
}

async function getStoredAuth() {
  const stored = await chrome.storage.local.get([TOKEN_KEY, USERNAME_KEY]);
  const token = typeof stored[TOKEN_KEY] === 'string' ? stored[TOKEN_KEY] : null;
  const username = typeof stored[USERNAME_KEY] === 'string' ? stored[USERNAME_KEY] : null;
  return { token, username };
}

async function clearStoredAuth() {
  await chrome.storage.local.remove([TOKEN_KEY, USERNAME_KEY]);
  await clearLookupCache();
}

function pageDetails() {
  // Runs inside the shop page. Returns a picture and a price when the page names them.
  const meta = (selector) => document.querySelector(selector)?.getAttribute('content') || '';
  let image = meta('meta[property="og:image:secure_url"]') || meta('meta[property="og:image"]');
  let price = meta('meta[property="product:price:amount"]') || meta('meta[property="og:price:amount"]');
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(walk);
    const type = [].concat(node['@type'] || []).join(' ');
    if (/Product/i.test(type)) {
      if (!image) image = [].concat(node.image || [])[0]?.url || [].concat(node.image || [])[0] || '';
      const offers = [].concat(node.offers || []);
      for (const offer of offers) {
        const value = offer && (offer.price ?? offer.lowPrice);
        if (!price && value != null) price = String(value);
      }
    }
    Object.values(node).forEach((child) => {
      if (child && typeof child === 'object') walk(child);
    });
  };
  document.querySelectorAll('script[type="application/ld+json"]').forEach((script) => {
    try {
      walk(JSON.parse(script.textContent || ''));
    } catch {
      /* not JSON, ignore */
    }
  });
  if (typeof image !== 'string') image = '';
  return { image: image.slice(0, 1500), price: price.replace(/[^0-9.]/g, '').slice(0, 12) };
}

async function readPage(tabId) {
  try {
    const [result] = await chrome.scripting.executeScript({ target: { tabId }, func: pageDetails });
    return result?.result || {};
  } catch {
    return {};
  }
}

function trackPath({ url, title, image, price }, popup) {
  const params = new URLSearchParams();
  params.set('url', String(url || '').slice(0, 2000));
  if (title) params.set('title', String(title).slice(0, 300));
  if (image && /^https:\/\//i.test(image)) params.set('image', image);
  if (price) params.set('price', price);
  if (popup) params.set('from', 'ext');
  return `/track?${params.toString()}`;
}

function trackUrl(details) {
  return `${SITE}${trackPath(details, true)}`;
}

// Panel "Sign in": the connect page sends the person on to this product's /track
// picker once they are signed in and the extension is connected (the site only
// follows same-site paths). Without a shop link it is the plain connect page.
function connectUrl(details) {
  if (!details || !/^https?:\/\//i.test(details.url || '')) return `${SITE}/extension/connect`;
  return `${SITE}/extension/connect?next=${encodeURIComponent(trackPath(details, false))}`;
}

async function openPicker(details) {
  if (!/^https?:\/\//i.test(details.url || '')) return;
  await chrome.windows.create({
    url: trackUrl(details),
    type: 'popup',
    width: 420,
    height: 640,
    focused: true
  });
}

async function handleLookup(msg) {
  const cleaned = cleanLookupUrl(msg.url);
  if (!cleaned) return { ok: false, error: 'Invalid shop URL.' };

  const { token, username } = await getStoredAuth();
  if (!token) {
    return { ok: true, signedIn: false, tracked: null, categories: [], shopPaused: false };
  }

  if (!msg.force) {
    const cached = await readCachedLookup(cleaned);
    if (cached) return { ...cached, username };
  }

  const res = await fetch(`${SITE}/api/extension/lookup?url=${encodeURIComponent(cleaned)}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` }
  });

  if (res.status === 401) {
    await clearStoredAuth();
    return { ok: true, signedIn: false, expired: true, tracked: null, categories: [], shopPaused: false };
  }

  const data = await res.json().catch(() => null);
  if (!res.ok || !data) {
    return { ok: false, signedIn: true, error: (data && data.error) || 'Could not check this product.' };
  }

  await writeCachedLookup(cleaned, data);
  return { ...data, username };
}

async function handleTrack(msg) {
  const cleaned = cleanLookupUrl(msg.url);
  if (!cleaned) return { ok: false, error: 'Invalid shop URL.' };

  const { token, username } = await getStoredAuth();
  if (!token) {
    return { ok: false, signedIn: false, error: 'Sign in required.' };
  }

  const payload = {
    url: cleaned,
    title: typeof msg.title === 'string' ? msg.title : undefined,
    image: typeof msg.image === 'string' ? msg.image : undefined,
    price: typeof msg.price === 'string' || typeof msg.price === 'number' ? msg.price : undefined,
    targetPrice: msg.targetPrice === '' || msg.targetPrice == null ? null : Number(msg.targetPrice),
    categoryId: typeof msg.categoryId === 'string' && msg.categoryId ? msg.categoryId : null,
    newCategoryName: typeof msg.newCategoryName === 'string' ? msg.newCategoryName : undefined
  };

  const res = await fetch(`${SITE}/api/extension/track`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });

  if (res.status === 401) {
    await clearStoredAuth();
    return { ok: false, signedIn: false, expired: true, error: 'Session expired. Sign in again.' };
  }

  const data = await res.json().catch(() => null);
  if (!res.ok || !data) {
    return { ok: false, signedIn: true, error: (data && data.error) || 'Could not add product.' };
  }

  const cachedShape = {
    ok: true,
    signedIn: true,
    readOnly: false,
    categories: [],
    tracked: data.tracked || null,
    shopPaused: Boolean(data.shopPaused)
  };
  await writeCachedLookup(cleaned, cachedShape);
  return { ...cachedShape, username };
}

async function handleAttach(msg) {
  const cleaned = cleanLookupUrl(msg.url);
  if (!cleaned) return { ok: false, error: 'Invalid shop URL.' };
  if (typeof msg.productId !== 'string' || !msg.productId) {
    return { ok: false, error: 'Pick a product first.' };
  }

  const { token, username } = await getStoredAuth();
  if (!token) return { ok: false, signedIn: false, error: 'Sign in required.' };

  const res = await fetch(`${SITE}/api/extension/attach`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ productId: msg.productId, url: cleaned })
  });

  if (res.status === 401) {
    await clearStoredAuth();
    return { ok: false, signedIn: false, expired: true, error: 'Session expired. Sign in again.' };
  }

  const data = await res.json().catch(() => null);
  if (!res.ok || !data) {
    return { ok: false, signedIn: true, error: (data && data.error) || 'Could not add this link.' };
  }

  const cachedShape = {
    ok: true,
    signedIn: true,
    readOnly: false,
    categories: [],
    tracked: data.tracked || null,
    shopPaused: Boolean(data.shopPaused)
  };
  await writeCachedLookup(cleaned, cachedShape);
  return { ...cachedShape, username };
}

async function handleProducts(msg) {
  const { token } = await getStoredAuth();
  if (!token) return { ok: false, signedIn: false, error: 'Sign in required.' };

  const params = new URLSearchParams();
  const cleaned = cleanLookupUrl(msg.url);
  if (cleaned) params.set('url', cleaned);
  if (typeof msg.title === 'string' && msg.title) params.set('title', msg.title.slice(0, 300));
  if (typeof msg.query === 'string' && msg.query.trim()) params.set('q', msg.query.trim().slice(0, 80));

  const res = await fetch(`${SITE}/api/extension/products?${params.toString()}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` }
  });

  if (res.status === 401) {
    await clearStoredAuth();
    return { ok: false, signedIn: false, expired: true, error: 'Session expired. Sign in again.' };
  }

  const data = await res.json().catch(() => null);
  if (!res.ok || !data) {
    return { ok: false, signedIn: true, error: (data && data.error) || 'Could not search your products.' };
  }
  return { ok: true, signedIn: true, products: Array.isArray(data.products) ? data.products : [] };
}

async function handleRevoke() {
  const { token } = await getStoredAuth();
  if (token) {
    try {
      await fetch(`${SITE}/api/extension/revoke`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
    } catch {
      /* still clear locally */
    }
  }
  await clearStoredAuth();
  return { ok: true };
}

async function handleHiddenShops(action, host) {
  const stored = await chrome.storage.local.get(HIDDEN_SHOPS_KEY);
  const current = Array.isArray(stored[HIDDEN_SHOPS_KEY]) ? stored[HIDDEN_SHOPS_KEY] : [];
  const norm = String(host || '').toLowerCase().replace(/^www\./, '');
  if (action === 'get') return { ok: true, hosts: current };
  if (!norm) return { ok: false };
  const next =
    action === 'hide'
      ? [...new Set([...current, norm])]
      : current.filter((item) => item !== norm);
  await chrome.storage.local.set({ [HIDDEN_SHOPS_KEY]: next });
  return { ok: true, hosts: next };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg.type !== 'string') return false;

  (async () => {
    try {
      switch (msg.type) {
        case 'status': {
          const { token, username } = await getStoredAuth();
          return { ok: true, connected: Boolean(token), username };
        }
        case 'connect-token': {
          if (!isSiteSender(sender)) {
            return { ok: false, error: 'Forbidden origin.' };
          }
          if (typeof msg.token !== 'string' || !msg.token.startsWith('ptx_')) {
            return { ok: false, error: 'Invalid token.' };
          }
          await chrome.storage.local.set({
            [TOKEN_KEY]: msg.token,
            [USERNAME_KEY]: typeof msg.username === 'string' ? msg.username : ''
          });
          await clearLookupCache();
          return { ok: true };
        }
        case 'open-connect': {
          await chrome.tabs.create({
            url: connectUrl({ url: msg.url, title: msg.title, image: msg.image, price: msg.price })
          });
          return { ok: true };
        }
        case 'open-track': {
          await openPicker({
            url: msg.url,
            title: msg.title,
            image: msg.image,
            price: msg.price
          });
          return { ok: true };
        }
        case 'lookup':
          return await handleLookup(msg);
        case 'track':
          return await handleTrack(msg);
        case 'attach':
          return await handleAttach(msg);
        case 'products':
          return await handleProducts(msg);
        case 'revoke':
          return await handleRevoke();
        case 'get-hidden-shops':
          return await handleHiddenShops('get');
        case 'hide-shop':
          return await handleHiddenShops('hide', msg.host);
        case 'unhide-shop':
          return await handleHiddenShops('unhide', msg.host);
        default:
          return { ok: false, error: 'Unknown message.' };
      }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Request failed.' };
    }
  })().then(sendResponse);

  return true;
});

chrome.action.onClicked.addListener(async (tab) => {
  if (!tab || !tab.url) return;
  const page = tab.id != null ? await readPage(tab.id) : {};
  await openPicker({ url: tab.url, title: tab.title, ...page });
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: 'Track in PriceTracker',
      contexts: ['page', 'link']
    });
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_ID) return;
  if (info.linkUrl) {
    // A link: the picker only knows the link text we were given, if any.
    await openPicker({ url: info.linkUrl, title: info.selectionText || '' });
    return;
  }
  const page = tab && tab.id != null ? await readPage(tab.id) : {};
  await openPicker({ url: info.pageUrl || (tab && tab.url), title: tab && tab.title, ...page });
});
