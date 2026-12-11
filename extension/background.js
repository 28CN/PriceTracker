// Track in PriceTracker. Opens the site's /track page in a small window with the
// shop page's link and title. The site does the rest, using the sign-in you
// already have there. Nothing is read from the page except what the picker shows
// (its picture and price), and only when you click.
const SITE = 'https://pricetracker-au.vercel.app';
const MENU_ID = 'track-in-pricetracker';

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

function trackUrl({ url, title, image, price }) {
  const params = new URLSearchParams();
  params.set('url', String(url || '').slice(0, 2000));
  if (title) params.set('title', String(title).slice(0, 300));
  if (image && /^https:\/\//i.test(image)) params.set('image', image);
  if (price) params.set('price', price);
  params.set('from', 'ext');
  return `${SITE}/track?${params.toString()}`;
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
