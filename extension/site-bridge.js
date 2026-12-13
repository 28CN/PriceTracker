/* global chrome */
// Runs on the PriceTracker origin.
// Mints an extension token via a same-origin POST /api/extension/connect (which carries
// the user's site cookies) and hands it to the background service worker.
(() => {
  const SITE = 'https://pricetracker-au.vercel.app';
  let expectedOrigin = SITE;
  try {
    expectedOrigin = new URL(SITE).origin;
  } catch {
    return;
  }
  if (window.location.origin !== expectedOrigin) return;

  let inFlight = false;

  function isConnectPage() {
    return (
      window.location.pathname === '/extension/connect' ||
      Boolean(document.querySelector('[data-pt-extension-connect="ready"]'))
    );
  }

  function sendRuntime(message) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(message, (response) => {
          if (chrome.runtime.lastError) {
            resolve(null);
            return;
          }
          resolve(response || null);
        });
      } catch {
        resolve(null);
      }
    });
  }

  async function attemptConnect(force) {
    if (inFlight) return;
    inFlight = true;
    const onConnectPage = isConnectPage();

    try {
      if (!force) {
        const status = await sendRuntime({ type: 'status' });
        if (status && status.connected) {
          return;
        }
      }

      const response = await fetch('/api/extension/connect', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: 'Chrome extension' })
      });

      if (!response.ok) {
        // Do NOT clear an existing extension token on 401; site sign-out is separate.
        if (onConnectPage) {
          const data = await response.json().catch(() => null);
          window.postMessage(
            {
              type: 'pt-ext-connect-error',
              error: (data && data.error) || 'Could not connect the extension.'
            },
            expectedOrigin
          );
        }
        return;
      }

      const data = await response.json().catch(() => null);
      if (!data || typeof data.token !== 'string') {
        if (onConnectPage) {
          window.postMessage(
            { type: 'pt-ext-connect-error', error: 'Invalid response from PriceTracker.' },
            expectedOrigin
          );
        }
        return;
      }

      const stored = await sendRuntime({
        type: 'connect-token',
        token: data.token,
        username: data.username || ''
      });

      if (onConnectPage) {
        if (stored && stored.ok) {
          window.postMessage(
            { type: 'pt-ext-connected', username: data.username || '' },
            expectedOrigin
          );
        } else {
          window.postMessage(
            { type: 'pt-ext-connect-error', error: 'Could not save the extension token.' },
            expectedOrigin
          );
        }
      }
    } catch {
      if (onConnectPage) {
        window.postMessage(
          { type: 'pt-ext-connect-error', error: 'Network error while connecting.' },
          expectedOrigin
        );
      }
    } finally {
      inFlight = false;
    }
  }

  window.addEventListener('message', (event) => {
    if (event.origin !== expectedOrigin) return;
    if (event.data && event.data.type === 'pt-ext-connect-request') {
      void attemptConnect(true);
    }
  });

  if (isConnectPage()) {
    void attemptConnect(true);
  } else {
    void attemptConnect(false);
  }
})();
