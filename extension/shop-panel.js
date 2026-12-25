/* global chrome */
// Chrome extension content script on supported Australian shop pages.
// Connects the shared Shadow DOM panel UI to the background service worker.
(() => {
  const SITE = 'https://pricetracker-au.vercel.app';
  const panel = globalThis.__PT_PANEL__;
  if (!panel || typeof panel.mount !== 'function') return;

  function send(message) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(message, (response) => {
          if (chrome.runtime.lastError) {
            resolve({ ok: false, error: 'Extension reloaded. Refresh this page.' });
            return;
          }
          resolve(response || { ok: false, error: 'No response.' });
        });
      } catch {
        resolve({ ok: false, error: 'Extension unavailable.' });
      }
    });
  }

  panel.mount({
    siteUrl: SITE,
    isConnected: async () => {
      const res = await send({ type: 'status' });
      return Boolean(res && res.ok && res.connected);
    },
    lookup: (url) => send({ type: 'lookup', url }),
    track: (payload) => send({ type: 'track', ...payload }),
    revoke: () => send({ type: 'revoke' }),
    attach: (payload) => send({ type: 'attach', ...payload }),
    searchProducts: (payload) => send({ type: 'products', ...payload }),
    openConnect: (details) => send({ type: 'open-connect', ...details }),
    openTrack: (details) => send({ type: 'open-track', ...details }),
    isShopHidden: async (host) => {
      const res = await send({ type: 'get-hidden-shops' });
      return Boolean(res && Array.isArray(res.hosts) && res.hosts.includes(host));
    },
    hideShop: (host) => send({ type: 'hide-shop', host })
  });
})();
