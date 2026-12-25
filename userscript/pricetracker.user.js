// ==UserScript==
// @name         PriceTracker — Track from shops
// @namespace    https://pricetracker-au.vercel.app
// @version      1.2.0
// @description  One-tap price tracking and history panel on supported Australian shops.
// @license      MIT
// @match        https://pricetracker-au.vercel.app/*
// @match        https://*.kmart.com.au/*
// @match        https://*.target.com.au/*
// @match        https://*.bigw.com.au/*
// @match        https://*.coles.com.au/*
// @match        https://*.woolworths.com.au/*
// @match        https://*.therejectshop.com.au/*
// @match        https://*.amazon.com.au/*
// @match        https://*.ebay.com.au/*
// @match        https://*.myer.com.au/*
// @match        https://*.davidjones.com/*
// @match        https://*.catch.com.au/*
// @match        https://*.toysrus.com.au/*
// @match        https://*.toymate.com.au/*
// @match        https://*.toyworld.com.au/*
// @match        https://*.toyworld.co.nz/*
// @match        https://*.bunnings.com.au/*
// @match        https://*.bestandless.com.au/*
// @match        https://*.chemistwarehouse.com.au/*
// @match        https://*.priceline.com.au/*
// @match        https://*.terrywhitechemmart.com.au/*
// @match        https://*.repco.com.au/*
// @match        https://*.supercheapauto.com.au/*
// @match        https://*.autobarn.com.au/*
// @match        https://*.jbhifi.com.au/*
// @match        https://*.officeworks.com.au/*
// @match        https://*.harveynorman.com.au/*
// @match        https://*.thegoodguys.com.au/*
// @match        https://*.danmurphys.com.au/*
// @match        https://*.petbarn.com.au/*
// @match        https://*.amazon.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_deleteValue
// @connect      pricetracker-au.vercel.app
// @downloadURL  https://pricetracker-au.vercel.app/pricetracker.user.js
// @updateURL    https://pricetracker-au.vercel.app/pricetracker.user.js
// @run-at       document-idle
// ==/UserScript==

/* global GM_xmlhttpRequest, GM_setValue, GM_getValue, GM_deleteValue */
(() => {
  'use strict';

  const SITE = 'https://pricetracker-au.vercel.app';
  const SITE_ORIGIN = new URL(SITE).origin;
  const TOKEN_KEY = 'pt_token';
  const USERNAME_KEY = 'pt_username';
  const HIDDEN_SHOPS_KEY = 'pt_hidden_shops';
  const CACHE_TTL_MS = 5 * 60 * 1000;

  // 1. On the PriceTracker origin: auto-connect or respond to /extension/connect.
  if (window.location.origin === SITE_ORIGIN) {
    let inFlight = false;
    const isConnectPage = () =>
      window.location.pathname === '/extension/connect' ||
      Boolean(document.querySelector('[data-pt-extension-connect="ready"]'));

    async function attemptConnect(force) {
      if (inFlight) return;
      inFlight = true;
      const onConnect = isConnectPage();
      try {
        if (!force && GM_getValue(TOKEN_KEY, '')) return;

        const res = await fetch('/api/extension/connect', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ label: 'Userscript' })
        });

        if (!res.ok) {
          if (onConnect) {
            const err = await res.json().catch(() => null);
            window.postMessage(
              {
                type: 'pt-ext-connect-error',
                error: (err && err.error) || 'Could not connect.'
              },
              SITE_ORIGIN
            );
          }
          return;
        }

        const data = await res.json().catch(() => null);
        if (data && typeof data.token === 'string' && data.token.startsWith('ptx_')) {
          GM_setValue(TOKEN_KEY, data.token);
          GM_setValue(USERNAME_KEY, typeof data.username === 'string' ? data.username : '');
          if (onConnect) {
            window.postMessage(
              { type: 'pt-ext-connected', username: data.username || '' },
              SITE_ORIGIN
            );
          }
        }
      } catch {
        if (onConnect) {
          window.postMessage(
            { type: 'pt-ext-connect-error', error: 'Network error while connecting.' },
            SITE_ORIGIN
          );
        }
      } finally {
        inFlight = false;
      }
    }

    window.addEventListener('message', (event) => {
      if (event.origin !== SITE_ORIGIN) return;
      if (event.data && event.data.type === 'pt-ext-connect-request') {
        void attemptConnect(true);
      }
    });

    void attemptConnect(isConnectPage());
    return;
  }

  // 2. Shared Shadow DOM floating panel UI (synced from extension/panel-ui.js by scripts/build-extension.mjs).
  // === BEGIN SHARED PANEL UI ===
  // Shared floating shop panel UI for the PriceTracker Chrome extension and userscript.
  // Renders inside a Shadow DOM so shop stylesheets cannot affect it.
  (() => {
    const ROOT_ID = 'pt-ext-root';
    const INLINE_ID = 'pt-ext-inline';

    const LISTING_PREFIXES = [
      '/search/',
      '/s/',
      '/category/',
      '/categories/',
      '/collections/',
      '/collection/',
      '/c/',
      '/brands/',
      '/brand/',
      '/catalogue/',
      '/catalog/'
    ];
    const LISTING_SEGMENTS = new Set([
      'search',
      'shop',
      'store',
      'stores',
      'specials',
      'deals',
      'catalogue',
      'catalog'
    ]);
    const LISTING_ANYWHERE = new Set(['search', 'browse', 'specials', 'on-special', 'half-price']);
    const TOYMATE_LISTING_SLUGS = new Set([
      'pre-order-coming-soon',
      'outdoor-games-sports',
      'water-sand-play',
      'order-tracking-form',
      'terms-conditions',
      'privacy-policy',
      'returns-exchange',
      'help-centre',
      'store-finder',
      'gift-cards'
    ]);

    function looksLikeToymateProduct(parts) {
      if (parts.length !== 1) return false;
      const slug = parts[0];
      if (TOYMATE_LISTING_SLUGS.has(slug)) return false;
      const words = slug.split('-').filter(Boolean);
      return words.length >= 4 || (words.length >= 2 && /\d/.test(slug));
    }

    function isObviousListingPath(url) {
      const pathname = url.pathname.toLowerCase();
      if (pathname === '/' || pathname === '') return true;
      if (LISTING_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return true;
      const parts = pathname.split('/').filter(Boolean);
      if (parts.length === 1 && LISTING_SEGMENTS.has(parts[0])) return true;
      if (parts.some((part) => LISTING_ANYWHERE.has(part))) return true;
      return false;
    }

    function hasProductMetadataInDom() {
      const ogType =
        document.querySelector('meta[property="og:type"]')?.getAttribute('content') || '';
      if (/\bproduct\b/i.test(ogType)) return true;

      let found = false;
      const walk = (node) => {
        if (found || !node || typeof node !== 'object') return;
        if (Array.isArray(node)) {
          node.forEach(walk);
          return;
        }
        const type = [].concat(node['@type'] || []).join(' ');
        if (/\bProduct\b/i.test(type)) {
          found = true;
          return;
        }
        Object.values(node).forEach((child) => {
          if (child && typeof child === 'object') walk(child);
        });
      };
      document.querySelectorAll('script[type="application/ld+json"]').forEach((script) => {
        if (found) return;
        try {
          walk(JSON.parse(script.textContent || ''));
        } catch {
          /* ignore invalid JSON-LD */
        }
      });
      return found;
    }

    function looksLikeProductPage(rawUrl) {
      let parsed;
      try {
        parsed = new URL(rawUrl);
      } catch {
        return false;
      }
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
      if (isObviousListingPath(parsed)) return false;

      const pathname = parsed.pathname.toLowerCase();
      const parts = pathname.split('/').filter(Boolean);
      if (/(^|\.)toymate\.com\.au$/.test(parsed.hostname)) {
        return looksLikeToymateProduct(parts) || hasProductMetadataInDom();
      }
      if (/(^|\.)bunnings\.com\.au$/.test(parsed.hostname)) {
        return /_p\d{5,}$/.test(parts[parts.length - 1] || '') || hasProductMetadataInDom();
      }
      if (
        pathname.includes('/product') ||
        pathname.includes('/products/') ||
        pathname.includes('/p/') ||
        pathname.includes('/pd/') ||
        pathname.includes('/buy/')
      ) {
        return true;
      }
      const leaf = parts[parts.length - 1] || '';
      if (parts.length >= 2 && leaf.length >= 6) return true;
      return hasProductMetadataInDom();
    }

    function cleanTitle(raw) {
      return String(raw || '')
        .replace(/\s*[|\-–—]\s*(kmart|target|big\s*w|coles|woolworths|bunnings|chemist\s*warehouse|priceline|repco|supercheap\s*auto|autobarn|the\s*reject\s*shop|toys\s*r\s*us|toymate|toyworld|best\s*&\s*less|terry\s*white.*|australia|online).*$/i, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 180);
    }

    function readShopProductDetails() {
      const meta = (selector) => document.querySelector(selector)?.getAttribute('content') || '';
      let title = meta('meta[property="og:title"]') || '';
      let image = meta('meta[property="og:image:secure_url"]') || meta('meta[property="og:image"]');
      let price =
        meta('meta[property="product:price:amount"]') || meta('meta[property="og:price:amount"]');

      const walk = (node) => {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) {
          node.forEach(walk);
          return;
        }
        const type = [].concat(node['@type'] || []).join(' ');
        if (/\bProduct\b/i.test(type)) {
          if (!title && typeof node.name === 'string') title = node.name;
          if (!image) {
            const img = [].concat(node.image || [])[0];
            image = (img && typeof img === 'object' ? img.url : img) || '';
          }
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
          /* ignore */
        }
      });

      if (!title) {
        const h1 = document.querySelector('h1');
        if (h1 && h1.textContent) title = h1.textContent.trim();
      }
      if (!title) title = document.title || '';
      if (typeof image !== 'string') image = '';

      return {
        url: window.location.href,
        title: cleanTitle(title) || String(document.title || '').trim().slice(0, 180),
        image: /^https:\/\//i.test(image) ? image.slice(0, 1500) : '',
        price: String(price || '')
          .replace(/[^0-9.]/g, '')
          .slice(0, 12)
      };
    }

    // ---- Where to put the Track button: next to the price, else next to the title ----

    const PRICE_TEXT =
      /^(?:(?:now|sale|from|only|price|our price)\s*:?\s*)?\$\s?\d[\d,]*(?:\.\d{1,2})?(?:\s*[-–]\s*\$\s?\d[\d,]*(?:\.\d{1,2})?)?(?:\s*(?:ea\.?|each|\/\s*ea))?$/i;
    const PRICE_CANDIDATES =
      'span, div, p, strong, b, ins, h2, h3, h4, h5, [itemprop="price"], [data-testid*="price" i], [class*="price" i]';
    // Menus, product carousels and our own controls never hold the product's own price.
    const NOT_THE_PRODUCT =
      'a, button, nav, body > header, footer, aside, select, [role="navigation"], [role="banner"], [role="contentinfo"], [aria-hidden="true"], [class*="carousel" i], [class*="slider" i], [class*="related" i], [class*="recommend" i], [class*="similar" i], [class*="upsell" i], [data-testid*="recommend" i]';
    const OLD_PRICE_HINT = /\b(was|old|original|compare|rrp|strike|saving|savings|unit|per)\b/i;

    function isShown(node) {
      if (!node || !node.getClientRects().length) return false;
      const rect = node.getBoundingClientRect();
      if (rect.width < 4 || rect.height < 4) return false;
      const style = window.getComputedStyle(node);
      return style.visibility !== 'hidden' && style.display !== 'none' && Number(style.opacity) !== 0;
    }

    function squash(text) {
      return String(text || '').replace(/\s+/g, ' ').trim();
    }

    function priceValue(text) {
      const match = String(text).match(/\d[\d,]*(?:\.\d{1,2})?/);
      return match ? parseFloat(match[0].replace(/,/g, '')) : NaN;
    }

    function firstShownTitle() {
      for (const h1 of document.querySelectorAll('h1')) {
        if (isShown(h1) && !h1.closest(NOT_THE_PRODUCT) && squash(h1.textContent).length > 2) return h1;
      }
      return null;
    }

    // The element that shows the product's current price: price-looking text, big,
    // high on the page, near the title, not struck through, not in a menu or carousel.
    function findPriceElement(knownPrice) {
      if (!document.body) return null;
      const title = firstShownTitle();
      const titleRect = title ? title.getBoundingClientRect() : null;
      const titleBottom = titleRect ? titleRect.bottom + window.scrollY : null;
      const known = parseFloat(knownPrice);
      const tried = new Set();
      let best = null;
      let bestScore = -Infinity;
      let visited = 0;

      for (const node of document.body.querySelectorAll(PRICE_CANDIDATES)) {
        if (++visited > 4000) break;
        if (node.childElementCount > 5) continue;
        const raw = node.textContent;
        if (!raw || raw.length > 60) continue;
        const text = squash(raw);
        if (!PRICE_TEXT.test(text)) continue;

        // Prefer the outermost element that holds exactly this text ("$", "19", ".00" in spans).
        let target = node;
        for (let i = 0; i < 3; i += 1) {
          const parent = target.parentElement;
          if (!parent || parent === document.body || squash(parent.textContent) !== text) break;
          target = parent;
        }
        if (tried.has(target)) continue;
        tried.add(target);
        if (target.closest(NOT_THE_PRODUCT) || target.closest('#' + ROOT_ID + ', #' + INLINE_ID)) continue;
        if (!isShown(target)) continue;

        const style = window.getComputedStyle(target);
        const size = parseFloat(style.fontSize) || 0;
        if (size < 13) continue;
        const top = target.getBoundingClientRect().top + window.scrollY;
        if (top > 2500) continue;

        let score = size * 2 - top / 120;
        const hint = [
          target.id,
          typeof target.className === 'string' ? target.className : '',
          target.getAttribute('itemprop'),
          target.getAttribute('data-testid')
        ].join(' ');
        if (/price/i.test(hint)) score += 25;
        if (OLD_PRICE_HINT.test(hint)) score -= 80;
        for (let el = target, i = 0; el && i < 3; el = el.parentElement, i += 1) {
          if (String(window.getComputedStyle(el).textDecorationLine).includes('line-through')) {
            score -= 200;
            break;
          }
        }
        if (known > 0 && Math.abs(priceValue(text) - known) < 0.005) score += 40;
        if (titleBottom !== null) {
          const gap = top - titleBottom;
          score -= gap >= 0 ? gap / 12 : 30 + Math.abs(gap) / 12;
        }
        if (score > bestScore) {
          best = target;
          bestScore = score;
        }
      }
      return best;
    }

    // { node, kind } or null. The button goes right after `node`.
    function findInlineAnchor(knownPrice) {
      const price = findPriceElement(knownPrice);
      if (price) return { node: price, kind: 'price' };
      const title = firstShownTitle();
      return title ? { node: title, kind: 'title' } : null;
    }

    function formatAud(value) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
      return `$${value.toFixed(2)}`;
    }

    function el(tag, attrs, text) {
      const node = document.createElement(tag);
      if (attrs) {
        for (const [key, val] of Object.entries(attrs)) {
          if (val === null || val === undefined || val === false) continue;
          if (key === 'className') node.className = val;
          else node.setAttribute(key, String(val));
        }
      }
      if (text !== undefined && text !== null) node.textContent = String(text);
      return node;
    }

    function buildSparkline(history, goal) {
      const svgNs = 'http://www.w3.org/2000/svg';
      const width = 240;
      const height = 64;
      const padX = 6;
      const padY = 8;

      const svg = document.createElementNS(svgNs, 'svg');
      svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
      svg.setAttribute('class', 'pt-spark');
      svg.setAttribute('role', 'img');

      const prices = history.map((h) => h.p);
      if (typeof goal === 'number' && Number.isFinite(goal) && goal > 0) {
        prices.push(goal);
      }
      const min = Math.min(...prices);
      const max = Math.max(...prices);
      const span = max - min || 1;
      const xFor = (i) =>
        history.length === 1
          ? width / 2
          : padX + (i / (history.length - 1)) * (width - padX * 2);
      const yFor = (p) => height - padY - ((p - min) / span) * (height - padY * 2);

      const first = history[0];
      const last = history[history.length - 1];
      svg.setAttribute(
        'aria-label',
        `Price history from ${first.d} to ${last.d}, low ${formatAud(Math.min(...history.map((h) => h.p)))}, latest ${formatAud(last.p)}`
      );

      if (typeof goal === 'number' && Number.isFinite(goal) && goal > 0) {
        const gy = yFor(goal).toFixed(1);
        const goalLine = document.createElementNS(svgNs, 'line');
        goalLine.setAttribute('x1', String(padX));
        goalLine.setAttribute('x2', String(width - padX));
        goalLine.setAttribute('y1', gy);
        goalLine.setAttribute('y2', gy);
        goalLine.setAttribute('class', 'pt-spark-goal');
        svg.appendChild(goalLine);
      }

      if (history.length > 1) {
        const coords = history.map((pt, i) => `${xFor(i).toFixed(1)},${yFor(pt.p).toFixed(1)}`).join(' ');
        const polyline = document.createElementNS(svgNs, 'polyline');
        polyline.setAttribute('points', coords);
        polyline.setAttribute('fill', 'none');
        polyline.setAttribute('class', 'pt-spark-line');
        svg.appendChild(polyline);
      }

      const dot = document.createElementNS(svgNs, 'circle');
      dot.setAttribute('cx', xFor(history.length - 1).toFixed(1));
      dot.setAttribute('cy', yFor(last.p).toFixed(1));
      dot.setAttribute('r', '3.5');
      dot.setAttribute('class', 'pt-spark-dot');
      svg.appendChild(dot);

      return svg;
    }

    function buildTagIcon() {
      const svgNs = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(svgNs, 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('width', '16');
      svg.setAttribute('height', '16');
      svg.setAttribute('fill', 'none');
      svg.setAttribute('stroke', 'currentColor');
      svg.setAttribute('stroke-width', '2');
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('stroke-linejoin', 'round');
      svg.setAttribute('aria-hidden', 'true');
      const path1 = document.createElementNS(svgNs, 'path');
      path1.setAttribute('d', 'M12 2H2v10l9.29 9.29a1 1 0 0 0 1.41 0l6.59-6.59a1 1 0 0 0 0-1.41Z');
      const path2 = document.createElementNS(svgNs, 'path');
      path2.setAttribute('d', 'M7 7h.01');
      svg.appendChild(path1);
      svg.appendChild(path2);
      return svg;
    }

    const PANEL_CSS = `
      :host {
        all: initial;
        --pt-bg: #ffffff;
        --pt-surface: #f3f5f8;
        --pt-text: #1d2433;
        --pt-muted: #5b6476;
        --pt-line: rgba(79, 91, 116, 0.22);
        --pt-brand: #6677a8;
        --pt-brand-ink: #ffffff;
        --pt-good: #1f6b45;
        --pt-good-bg: #e5f5ec;
        --pt-warn: #92600a;
        --pt-warn-bg: #fdf3e2;
        --pt-danger: #b42318;
        --pt-shadow: 0 8px 28px rgba(15, 23, 42, 0.18);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      }
      @media (prefers-color-scheme: dark) {
        :host {
          --pt-bg: #19221d;
          --pt-surface: #202b24;
          --pt-text: #f1f3ec;
          --pt-muted: #a7b0a6;
          --pt-line: rgba(218, 229, 220, 0.18);
          --pt-brand: #e3a45d;
          --pt-brand-ink: #111713;
          --pt-good: #8fcea8;
          --pt-good-bg: #1c3527;
          --pt-warn: #e3bd72;
          --pt-warn-bg: #352d1a;
          --pt-danger: #ef9a8d;
          --pt-shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
        }
      }
      * { box-sizing: border-box; }
      .pt-anchor {
        position: fixed;
        right: 0;
        bottom: 24%;
        z-index: 2147483640;
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 8px;
        font-size: 13px;
        line-height: 1.4;
        color: var(--pt-text);
      }
      .pt-fab {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-height: 40px;
        padding: 8px 12px 8px 10px;
        border: 1px solid var(--pt-line);
        border-right: 0;
        border-radius: 999px 0 0 999px;
        background: var(--pt-bg);
        color: var(--pt-text);
        font: inherit;
        font-weight: 600;
        cursor: pointer;
        opacity: 0.78;
        box-shadow: var(--pt-shadow);
        transition: opacity 140ms ease, transform 140ms ease;
      }
      .pt-fab:hover, .pt-fab:focus-visible, .pt-fab[aria-expanded="true"] {
        opacity: 1;
        transform: translateX(-2px);
      }
      .pt-fab:focus-visible, .pt-btn:focus-visible, .pt-link-btn:focus-visible, .pt-input:focus-visible, .pt-close:focus-visible {
        outline: 2px solid var(--pt-brand);
        outline-offset: 2px;
      }
      .pt-fab svg { color: var(--pt-brand); flex-shrink: 0; }
      .pt-panel {
        width: min(320px, calc(100vw - 24px));
        margin-right: 12px;
        padding: 14px;
        border: 1px solid var(--pt-line);
        border-radius: 14px;
        background: var(--pt-bg);
        color: var(--pt-text);
        box-shadow: var(--pt-shadow);
        animation: pt-pop 140ms ease-out;
      }
      @keyframes pt-pop {
        from { opacity: 0; transform: translateY(6px); }
        to { opacity: 1; transform: translateY(0); }
      }
      @media (prefers-reduced-motion: reduce) {
        .pt-fab, .pt-panel { transition: none; animation: none; }
      }
      .pt-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 10px;
      }
      .pt-brand-row {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-weight: 700;
        font-size: 13px;
      }
      .pt-brand-row svg { color: var(--pt-brand); }
      .pt-close {
        min-width: 30px;
        min-height: 30px;
        border: 0;
        border-radius: 8px;
        background: transparent;
        color: var(--pt-muted);
        font-size: 18px;
        line-height: 1;
        cursor: pointer;
      }
      .pt-close:hover { background: var(--pt-surface); color: var(--pt-text); }
      .pt-badges {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-bottom: 8px;
      }
      .pt-badge-good {
        display: inline-flex;
        align-items: center;
        padding: 2px 8px;
        border-radius: 999px;
        background: var(--pt-good-bg);
        color: var(--pt-good);
        font-size: 12px;
        font-weight: 700;
      }
      .pt-badge-cat {
        display: inline-flex;
        align-items: center;
        padding: 2px 8px;
        border-radius: 999px;
        background: var(--pt-surface);
        color: var(--pt-muted);
        font-size: 12px;
        font-weight: 600;
      }
      .pt-title {
        margin: 0 0 10px;
        font-size: 14px;
        font-weight: 700;
        line-height: 1.3;
        color: var(--pt-text);
      }
      .pt-stats {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
        margin-bottom: 10px;
      }
      .pt-stat {
        padding: 7px 9px;
        border: 1px solid var(--pt-line);
        border-radius: 10px;
        background: var(--pt-surface);
      }
      .pt-stat-label {
        display: block;
        font-size: 11px;
        color: var(--pt-muted);
      }
      .pt-stat-val {
        display: block;
        font-size: 14px;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
      }
      .pt-spark-wrap {
        margin-bottom: 10px;
        padding: 6px 8px;
        border: 1px solid var(--pt-line);
        border-radius: 10px;
        background: var(--pt-surface);
      }
      .pt-spark-note {
        margin: 2px 0 0;
        font-size: 11px;
        color: var(--pt-muted);
      }
      .pt-spark {
        display: block;
        width: 100%;
        height: auto;
        aspect-ratio: 240 / 64;
      }
      .pt-spark-line {
        stroke: var(--pt-brand);
        stroke-width: 2;
        stroke-linejoin: round;
        stroke-linecap: round;
      }
      .pt-spark-dot { fill: var(--pt-brand); }
      .pt-spark-goal {
        stroke: var(--pt-good);
        stroke-width: 1.5;
        stroke-dasharray: 4 3;
      }
      .pt-field {
        display: flex;
        flex-direction: column;
        gap: 4px;
        margin-bottom: 9px;
      }
      .pt-label {
        font-size: 12px;
        font-weight: 600;
        color: var(--pt-muted);
      }
      .pt-input {
        width: 100%;
        min-height: 36px;
        padding: 6px 9px;
        border: 1px solid var(--pt-line);
        border-radius: 8px;
        background: var(--pt-surface);
        color: var(--pt-text);
        font: inherit;
      }
      .pt-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        min-height: 38px;
        padding: 8px 12px;
        border: 1px solid var(--pt-brand);
        border-radius: 9px;
        background: var(--pt-brand);
        color: var(--pt-brand-ink);
        font: inherit;
        font-weight: 700;
        text-decoration: none;
        cursor: pointer;
      }
      .pt-btn:disabled { opacity: 0.65; cursor: not-allowed; }
      .pt-btn-secondary {
        background: var(--pt-surface);
        color: var(--pt-text);
        border-color: var(--pt-line);
        margin-top: 6px;
      }
      .pt-note {
        margin: 0 0 9px;
        padding: 7px 9px;
        border-radius: 8px;
        background: var(--pt-warn-bg);
        color: var(--pt-warn);
        font-size: 12px;
      }
      .pt-error {
        margin: 0 0 9px;
        color: var(--pt-danger);
        font-size: 12px;
        font-weight: 600;
      }
      .pt-status {
        margin: 8px 0;
        color: var(--pt-muted);
        font-size: 13px;
      }
      .pt-footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-top: 10px;
        padding-top: 8px;
        border-top: 1px solid var(--pt-line);
      }
      .pt-link-btn {
        border: 0;
        padding: 2px 4px;
        background: transparent;
        color: var(--pt-muted);
        font: inherit;
        font-size: 12px;
        cursor: pointer;
        text-decoration: underline;
      }
      .pt-link-btn:hover { color: var(--pt-text); }
      .pt-tabs {
        display: flex;
        gap: 4px;
        margin-bottom: 10px;
        padding: 3px;
        border: 1px solid var(--pt-line);
        border-radius: 10px;
        background: var(--pt-surface);
      }
      .pt-tab {
        flex: 1;
        min-height: 32px;
        padding: 4px 8px;
        border: 0;
        border-radius: 8px;
        background: transparent;
        color: var(--pt-muted);
        font: inherit;
        font-weight: 600;
        cursor: pointer;
      }
      .pt-tab[aria-selected="true"] {
        background: var(--pt-bg);
        color: var(--pt-text);
        box-shadow: 0 1px 3px rgba(15, 23, 42, 0.16);
      }
      .pt-results {
        display: flex;
        flex-direction: column;
        gap: 6px;
        max-height: 210px;
        margin: 0 0 9px;
        padding: 0;
        overflow-y: auto;
        list-style: none;
      }
      .pt-result {
        display: flex;
        flex-direction: column;
        gap: 1px;
        width: 100%;
        padding: 7px 9px;
        border: 1px solid var(--pt-line);
        border-radius: 10px;
        background: var(--pt-surface);
        color: var(--pt-text);
        font: inherit;
        text-align: left;
        cursor: pointer;
      }
      .pt-result[aria-pressed="true"] {
        border-color: var(--pt-brand);
        box-shadow: 0 0 0 1px var(--pt-brand) inset;
      }
      .pt-result-name {
        display: -webkit-box;
        overflow: hidden;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        font-size: 13px;
        font-weight: 600;
        line-height: 1.3;
      }
      .pt-result-shops { font-size: 11px; color: var(--pt-muted); }
      .pt-tab:focus-visible, .pt-result:focus-visible {
        outline: 2px solid var(--pt-brand);
        outline-offset: 2px;
      }
      .pt-panel { max-height: calc(100vh - 24px); overflow-y: auto; }
      .pt-anchor.pt-inline-mode { right: 12px; bottom: 12px; align-items: flex-end; }
      .pt-anchor.pt-inline-mode .pt-panel { margin: 0; }
      .pt-anchor.pt-sheet { left: 8px; right: 8px; top: auto; bottom: 8px; align-items: stretch; }
      .pt-anchor.pt-sheet .pt-panel { width: auto; max-height: 82vh; }
    `;

    // The small Track button placed next to the product price. Its own Shadow DOM, so
    // the shop's styles cannot change it. It uses the same accent as the site.
    const INLINE_CSS = `
      :host {
        all: initial;
        --pt-brand: #6677a8;
        --pt-brand-ink: #ffffff;
        --pt-ring: #ffffff;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      }
      @media (prefers-color-scheme: dark) {
        :host { --pt-brand: #e3a45d; --pt-brand-ink: #111713; --pt-ring: #111713; }
      }
      * { box-sizing: border-box; }
      .pt-inline {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-height: 36px;
        padding: 6px 14px 6px 11px;
        border: 1px solid var(--pt-brand);
        border-radius: 999px;
        background: var(--pt-brand);
        color: var(--pt-brand-ink);
        font: 600 14px/1.2 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        cursor: pointer;
        box-shadow: 0 1px 3px rgba(15, 23, 42, 0.22);
        transition: transform 140ms ease, box-shadow 140ms ease;
      }
      .pt-inline:hover { transform: translateY(-1px); box-shadow: 0 3px 8px rgba(15, 23, 42, 0.26); }
      .pt-inline:focus-visible { outline: none; box-shadow: 0 0 0 2px var(--pt-ring), 0 0 0 4px var(--pt-brand); }
      .pt-inline svg { flex-shrink: 0; }
      @media (prefers-reduced-motion: reduce) {
        .pt-inline { transition: none; }
        .pt-inline:hover { transform: none; }
      }
    `;

    function mount(adapter) {
      if (document.getElementById(ROOT_ID)) return;

      const host = window.location.hostname.toLowerCase().replace(/^www\./, '');
      const canAttach =
        typeof adapter.attach === 'function' && typeof adapter.searchProducts === 'function';
      const MAX_INLINE_TRIES = 24;
      let currentHref = window.location.href;
      let isOpen = false;
      let isHidden = false;
      let lookupState = null; // null | { loading: true } | lookupResponse
      let busy = false;
      let errorMsg = '';
      let addMode = 'new'; // 'new' | 'existing'
      let pick = freshPick();
      let inline = null; // { host, button, label } while the button sits next to the price or title
      let inlineTries = 0;
      let lastRecheck = 0;

      function freshPick() {
        return { query: '', loading: false, items: null, selectedId: '', error: '', seq: 0, list: null, confirm: null };
      }

      const container = document.createElement('div');
      container.id = ROOT_ID;
      const shadow = container.attachShadow({ mode: 'open' });
      shadow.appendChild(el('style', null, PANEL_CSS));

      const anchor = el('div', { className: 'pt-anchor' });
      const fab = el('button', {
        type: 'button',
        className: 'pt-fab',
        'aria-label': 'Track in PriceTracker',
        'aria-expanded': 'false'
      });
      const fabLabel = el('span', null, 'Track');
      fab.appendChild(buildTagIcon());
      fab.appendChild(fabLabel);

      const panel = el('div', {
        className: 'pt-panel',
        role: 'dialog',
        'aria-label': 'PriceTracker'
      });
      panel.hidden = true;

      anchor.appendChild(panel);
      anchor.appendChild(fab);
      shadow.appendChild(anchor);

      function inlineOn() {
        return Boolean(inline && inline.host.isConnected);
      }

      function activeControl() {
        return inlineOn() ? inline.button : fab;
      }

      function setExpanded(open) {
        fab.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (inline) inline.button.setAttribute('aria-expanded', open ? 'true' : 'false');
      }

      // One clear control: the button next to the price (or title) when it can be placed,
      // otherwise the tab on the right edge. Never both.
      function ensureInline() {
        if (inlineOn()) return;
        if (inline) {
          inline = null;
        }
        if (inlineTries >= MAX_INLINE_TRIES) return;
        inlineTries += 1;
        const found = findInlineAnchor(readShopProductDetails().price);
        if (!found) return;

        const hostEl = document.createElement('div');
        hostEl.id = INLINE_ID;
        const root = hostEl.attachShadow({ mode: 'open' });
        root.appendChild(el('style', null, INLINE_CSS));
        const button = el('button', {
          type: 'button',
          className: 'pt-inline',
          'aria-label': 'Track in PriceTracker',
          'aria-expanded': isOpen ? 'true' : 'false'
        });
        const label = el('span', null, 'Track');
        button.appendChild(buildTagIcon());
        button.appendChild(label);
        root.appendChild(button);
        for (const [key, value] of [
          ['display', 'inline-block'],
          ['margin', '6px 8px 6px 0'],
          ['vertical-align', 'middle'],
          ['position', 'static'],
          ['float', 'none'],
          ['width', 'auto']
        ]) {
          hostEl.style.setProperty(key, value, 'important');
        }
        button.addEventListener('click', toggle);
        found.node.insertAdjacentElement('afterend', hostEl);
        inline = { host: hostEl, button, label };
        updateFabBadge();
      }

      function removeInline() {
        if (inline) inline.host.remove();
        inline = null;
      }

      function syncVisibility() {
        const product = !isHidden && looksLikeProductPage(window.location.href);
        if (product) ensureInline();
        else removeInline();
        const placed = inlineOn();
        fab.style.display = placed ? 'none' : '';
        anchor.classList.toggle('pt-inline-mode', placed);
        anchor.style.display = product && (!placed || isOpen) ? 'flex' : 'none';
        if (!product && isOpen) {
          isOpen = false;
          panel.hidden = true;
          setExpanded(false);
        }
        positionPanel();
      }

      // With the button next to the price, the panel opens just under it (a sheet at the
      // bottom on a narrow window). With the edge tab it stays where it always was.
      function positionPanel() {
        anchor.classList.remove('pt-sheet');
        for (const side of ['left', 'top', 'right', 'bottom']) anchor.style.removeProperty(side);
        if (!isOpen || !inlineOn()) return;
        const vw = document.documentElement.clientWidth || window.innerWidth;
        const vh = window.innerHeight;
        if (vw <= 520) {
          anchor.classList.add('pt-sheet');
          return;
        }
        const rect = inline.button.getBoundingClientRect();
        if (rect.bottom < 0 || rect.top > vh) return; // button scrolled away: corner of the window
        const width = Math.min(320, vw - 24);
        const left = Math.min(Math.max(rect.left, 12), vw - width - 12);
        let top = rect.bottom + 8;
        const height = panel.offsetHeight;
        if (top + height > vh - 12) top = Math.max(12, rect.top - 8 - height);
        anchor.style.left = `${Math.round(left)}px`;
        anchor.style.top = `${Math.round(top)}px`;
        anchor.style.right = 'auto';
        anchor.style.bottom = 'auto';
      }

      function updateFabBadge() {
        const isTracked = Boolean(lookupState && lookupState.tracked);
        const text = isTracked ? '✓ Tracked' : 'Track';
        const aria = isTracked ? 'Tracked in PriceTracker — open details' : 'Track in PriceTracker';
        fabLabel.textContent = text;
        fab.setAttribute('aria-label', aria);
        if (inline) {
          inline.label.textContent = text;
          inline.button.setAttribute('aria-label', aria);
        }
      }

      function closePanel(restoreFocus) {
        isOpen = false;
        panel.hidden = true;
        setExpanded(false);
        syncVisibility();
        if (restoreFocus) activeControl().focus();
      }

      function resetPick() {
        pick = freshPick();
        addMode = 'new';
      }

      function renderPanel() {
        panel.textContent = '';
        renderPanelBody();
        if (isOpen) positionPanel();
      }

      function renderPanelBody() {
        const head = el('div', { className: 'pt-head' });
        const brand = el('span', { className: 'pt-brand-row' });
        brand.appendChild(buildTagIcon());
        brand.appendChild(el('span', null, 'PriceTracker'));
        const closeBtn = el('button', {
          type: 'button',
          className: 'pt-close',
          'aria-label': 'Close panel'
        }, '×');
        closeBtn.addEventListener('click', () => closePanel(true));
        head.appendChild(brand);
        head.appendChild(closeBtn);
        panel.appendChild(head);

        if (errorMsg) {
          panel.appendChild(el('p', { className: 'pt-error', role: 'alert' }, errorMsg));
        }

        if (!lookupState || lookupState.loading) {
          panel.appendChild(el('p', { className: 'pt-status', role: 'status' }, 'Checking…'));
          return;
        }

        if (lookupState.signedIn === false) {
          panel.appendChild(
            el('p', { className: 'pt-status' }, 'Sign in to check your list and add products in one tap.')
          );
          const signInBtn = el('button', { type: 'button', className: 'pt-btn' }, 'Sign in to PriceTracker');
          signInBtn.addEventListener('click', () => {
            // After signing in the new tab goes on to the picker for this product.
            void adapter.openConnect(readShopProductDetails());
          });
          panel.appendChild(signInBtn);
          panel.appendChild(renderFooter(false));
          return;
        }

        if (lookupState.tracked) {
          const tracked = lookupState.tracked;
          const badges = el('div', { className: 'pt-badges' });
          badges.appendChild(el('span', { className: 'pt-badge-good' }, '✓ Tracked'));
          if (tracked.categoryName) {
            badges.appendChild(el('span', { className: 'pt-badge-cat' }, tracked.categoryName));
          }
          panel.appendChild(badges);
          panel.appendChild(el('h3', { className: 'pt-title' }, tracked.name));

          const stats = el('div', { className: 'pt-stats' });
          const statItems = [
            ['Current', formatAud(tracked.current)],
            ['Lowest', formatAud(tracked.lowest)],
            ['Usual', formatAud(tracked.usual)],
            ['Goal', formatAud(tracked.goal)]
          ];
          for (const [label, value] of statItems) {
            const box = el('div', { className: 'pt-stat' });
            box.appendChild(el('span', { className: 'pt-stat-label' }, label));
            box.appendChild(el('span', { className: 'pt-stat-val' }, value));
            stats.appendChild(box);
          }
          panel.appendChild(stats);

          if (Array.isArray(tracked.history) && tracked.history.length > 0) {
            const sparkWrap = el('div', { className: 'pt-spark-wrap' });
            sparkWrap.appendChild(buildSparkline(tracked.history, tracked.goal));
            if (tracked.history.length === 1) {
              sparkWrap.appendChild(
                el('p', { className: 'pt-spark-note' }, 'Only one price so far.')
              );
            }
            panel.appendChild(sparkWrap);
          }

          if (lookupState.shopPaused) {
            panel.appendChild(
              el('p', { className: 'pt-note' }, 'Price checks are paused for this shop.')
            );
          }

          const openLink = el(
            'a',
            {
              href: tracked.openUrl || adapter.siteUrl,
              target: '_blank',
              rel: 'noopener noreferrer',
              className: 'pt-btn'
            },
            'Open in PriceTracker'
          );
          panel.appendChild(openLink);
          panel.appendChild(renderFooter(true));
          return;
        }

        // Not tracked yet: add as a new product, or attach this shop link to one you already have.
        const details = readShopProductDetails();

        if (lookupState.shopPaused) {
          panel.appendChild(
            el('p', { className: 'pt-note' }, 'Price checks are paused for this shop, but you can still save it.')
          );
        }

        if (canAttach) {
          const tabs = el('div', { className: 'pt-tabs', role: 'tablist', 'aria-label': 'Add this product' });
          for (const [mode, label] of [
            ['new', 'New product'],
            ['existing', 'Add to existing']
          ]) {
            const tab = el(
              'button',
              { type: 'button', className: 'pt-tab', role: 'tab', 'aria-selected': addMode === mode ? 'true' : 'false' },
              label
            );
            tab.addEventListener('click', () => {
              if (addMode === mode) return;
              addMode = mode;
              errorMsg = '';
              renderPanel();
              if (mode === 'existing' && pick.items === null) void loadProducts(details, pick.query);
            });
            tabs.appendChild(tab);
          }
          panel.appendChild(tabs);
        }

        if (canAttach && addMode === 'existing') {
          panel.appendChild(renderExisting(details));
        } else {
          panel.appendChild(renderNewForm(details));
        }

        const moreBtn = el('button', { type: 'button', className: 'pt-btn pt-btn-secondary' }, 'More options');
        moreBtn.addEventListener('click', () => {
          void adapter.openTrack(details);
        });
        panel.appendChild(moreBtn);
        panel.appendChild(renderFooter(true));
      }

      function renderNewForm(details) {
        const form = el('form');

        const nameField = el('div', { className: 'pt-field' });
        const nameId = 'pt-ext-name';
        nameField.appendChild(el('label', { className: 'pt-label', for: nameId }, 'Product'));
        const nameInput = el('input', {
          id: nameId,
          type: 'text',
          className: 'pt-input',
          value: details.title,
          maxlength: '200',
          required: 'required'
        });
        nameField.appendChild(nameInput);
        form.appendChild(nameField);

        const categories = Array.isArray(lookupState.categories) ? lookupState.categories : [];
        const catField = el('div', { className: 'pt-field' });
        const catId = 'pt-ext-cat';
        catField.appendChild(el('label', { className: 'pt-label', for: catId }, 'Category'));
        const catSelect = el('select', { id: catId, className: 'pt-input' });
        catSelect.appendChild(el('option', { value: '' }, 'Uncategorised'));
        for (const cat of categories) {
          catSelect.appendChild(el('option', { value: cat.id }, cat.name));
        }
        catField.appendChild(catSelect);
        form.appendChild(catField);

        const goalField = el('div', { className: 'pt-field' });
        const goalId = 'pt-ext-goal';
        goalField.appendChild(el('label', { className: 'pt-label', for: goalId }, 'Goal ($ AUD, optional)'));
        const goalInput = el('input', {
          id: goalId,
          type: 'number',
          className: 'pt-input',
          step: '0.01',
          min: '0',
          placeholder: details.price ? `e.g. ${details.price}` : 'Optional'
        });
        goalField.appendChild(goalInput);
        form.appendChild(goalField);

        const addBtn = el(
          'button',
          { type: 'submit', className: 'pt-btn', disabled: busy || lookupState.readOnly },
          busy ? 'Adding…' : 'Add to tracking'
        );
        form.appendChild(addBtn);

        form.addEventListener('submit', async (event) => {
          event.preventDefault();
          if (busy) return;
          busy = true;
          errorMsg = '';
          addBtn.disabled = true;
          addBtn.textContent = 'Adding…';

          const result = await adapter.track({
            url: window.location.href,
            title: nameInput.value.trim() || details.title,
            image: details.image,
            price: details.price,
            categoryId: catSelect.value || null,
            targetPrice: goalInput.value.trim() || null
          });

          busy = false;
          finishAdd(result, 'Could not add product.');
        });
        return form;
      }

      // Shared end of "add new" and "attach": show the tracked product, or the error.
      function finishAdd(result, fallbackError) {
        if (!result || !result.ok) {
          errorMsg = (result && result.error) || fallbackError;
          if (result && result.signedIn === false) {
            lookupState = { signedIn: false };
          }
        } else {
          lookupState = result;
          resetPick();
          updateFabBadge();
        }
        renderPanel();
      }

      function renderExisting(details) {
        const wrap = el('div');

        const field = el('div', { className: 'pt-field' });
        const searchId = 'pt-ext-search';
        field.appendChild(el('label', { className: 'pt-label', for: searchId }, 'Search your products'));
        const search = el('input', {
          id: searchId,
          type: 'search',
          className: 'pt-input',
          value: pick.query,
          maxlength: '80',
          autocomplete: 'off'
        });
        field.appendChild(search);
        wrap.appendChild(field);

        const list = el('ul', { className: 'pt-results', 'aria-label': 'Your products' });
        wrap.appendChild(list);
        pick.list = list;

        const confirm = el('button', { type: 'button', className: 'pt-btn' }, busy ? 'Adding…' : 'Add to this product');
        pick.confirm = confirm;
        wrap.appendChild(confirm);

        let timer = null;
        search.addEventListener('input', () => {
          pick.query = search.value;
          if (timer) window.clearTimeout(timer);
          timer = window.setTimeout(() => void loadProducts(details, search.value), 250);
        });
        confirm.addEventListener('click', async () => {
          if (busy || !pick.selectedId) return;
          busy = true;
          errorMsg = '';
          confirm.disabled = true;
          confirm.textContent = 'Adding…';
          const result = await adapter.attach({ productId: pick.selectedId, url: window.location.href });
          busy = false;
          finishAdd(result, 'Could not add this link.');
        });

        renderResults();
        return wrap;
      }

      function renderResults() {
        const list = pick.list;
        if (!list || !list.isConnected) return;
        list.textContent = '';
        const selected = pick.items && pick.items.find((item) => item.id === pick.selectedId);

        if (pick.items === null || (pick.loading && pick.items.length === 0)) {
          list.appendChild(el('li', { className: 'pt-status', role: 'status' }, 'Searching…'));
        } else if (pick.error) {
          list.appendChild(el('li', { className: 'pt-error', role: 'alert' }, pick.error));
        } else if (pick.items.length === 0) {
          list.appendChild(el('li', { className: 'pt-status', role: 'status' }, 'No matching products.'));
        }
        for (const item of pick.items || []) {
          const row = el('li');
          const btn = el('button', {
            type: 'button',
            className: 'pt-result',
            'aria-pressed': item.id === pick.selectedId ? 'true' : 'false'
          });
          btn.appendChild(el('span', { className: 'pt-result-name' }, item.name));
          if (Array.isArray(item.shops) && item.shops.length > 0) {
            btn.appendChild(el('span', { className: 'pt-result-shops' }, item.shops.join(', ')));
          }
          btn.addEventListener('click', () => {
            pick.selectedId = item.id;
            renderResults();
          });
          row.appendChild(btn);
          list.appendChild(row);
        }
        if (selected && selected.sameShop) {
          list.appendChild(
            el('li', { className: 'pt-note' }, 'This product already has a link from this shop.')
          );
        }
        if (pick.confirm) {
          pick.confirm.disabled = busy || !pick.selectedId || Boolean(lookupState && lookupState.readOnly);
        }
        positionPanel();
      }

      async function loadProducts(details, query) {
        const seq = ++pick.seq;
        pick.loading = true;
        pick.error = '';
        renderResults();
        const res = await adapter.searchProducts({
          url: window.location.href,
          title: details.title,
          query: query || ''
        });
        if (seq !== pick.seq) return; // a newer search is on its way
        pick.loading = false;
        if (!res || res.ok === false) {
          if (res && res.signedIn === false) {
            lookupState = { signedIn: false };
            errorMsg = res.error || '';
            renderPanel();
            return;
          }
          pick.error = (res && res.error) || 'Could not search your products.';
          pick.items = [];
        } else {
          pick.items = Array.isArray(res.products) ? res.products : [];
        }
        renderResults();
      }

      function renderFooter(signedIn) {
        const footer = el('div', { className: 'pt-footer' });
        const hideBtn = el('button', { type: 'button', className: 'pt-link-btn' }, 'Hide on this shop');
        hideBtn.addEventListener('click', async () => {
          isHidden = true;
          await adapter.hideShop(host);
          syncVisibility();
        });
        footer.appendChild(hideBtn);

        if (signedIn) {
          const discBtn = el('button', { type: 'button', className: 'pt-link-btn' }, 'Disconnect');
          discBtn.addEventListener('click', async () => {
            await adapter.revoke();
            lookupState = { signedIn: false };
            errorMsg = '';
            resetPick();
            updateFabBadge();
            renderPanel();
          });
          footer.appendChild(discBtn);
        }
        return footer;
      }

      // Asks PriceTracker whether this page is already tracked. `quiet` is the check
      // made before the panel is opened: a failure then stays silent, so the button
      // keeps its plain "Track" label and a click simply tries again.
      async function runLookup(quiet) {
        const href = window.location.href;
        lookupState = { loading: true };
        if (isOpen) renderPanel();
        const res = await adapter.lookup(href);
        if (window.location.href !== href) return; // the page changed; its own check will run
        if (!res || res.ok === false) {
          if (quiet && !isOpen) {
            lookupState = null;
            updateFabBadge();
            return;
          }
          errorMsg = (res && res.error) || 'Could not reach PriceTracker.';
          lookupState = res && res.signedIn === false ? { signedIn: false } : { signedIn: true, tracked: null, categories: [] };
        } else {
          lookupState = res;
        }
        updateFabBadge();
        if (isOpen) renderPanel();
      }

      // Only when the extension already knows the user is connected. Otherwise nothing
      // is asked and the button stays as it is.
      let prefetchHref = '';
      async function prefetchLookup() {
        if (isHidden || lookupState || typeof adapter.isConnected !== 'function') return;
        const href = window.location.href;
        if (prefetchHref === href || !looksLikeProductPage(href)) return;
        prefetchHref = href;
        try {
          const connected = await adapter.isConnected();
          if (!connected || lookupState || window.location.href !== href) return;
          await runLookup(true);
        } catch {
          /* stay quiet; a click will look again */
        } finally {
          if (prefetchHref === href) prefetchHref = '';
        }
      }

      async function openAndLookup() {
        isOpen = true;
        panel.hidden = false;
        setExpanded(true);
        errorMsg = '';
        syncVisibility();

        if (!lookupState || lookupState.signedIn === false) {
          await runLookup(false);
          return;
        }
        renderPanel();
      }

      function toggle() {
        if (isOpen) {
          closePanel(false);
        } else {
          void openAndLookup();
        }
      }

      fab.addEventListener('click', toggle);

      document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && isOpen) {
          closePanel(true);
        }
      });

      // Signing in happens in another tab. When this tab is looked at again, ask again,
      // so the button and panel know about it without a page reload.
      function recheckAfterSignIn() {
        const now = Date.now();
        if (now - lastRecheck < 1500 || isHidden || document.visibilityState === 'hidden') return;
        lastRecheck = now;
        if (!looksLikeProductPage(window.location.href)) return;
        if (lookupState && lookupState.signedIn === false) {
          if (isOpen) {
            errorMsg = '';
            void runLookup(false);
          } else {
            lookupState = null;
            void prefetchLookup();
          }
        } else if (!lookupState) {
          void prefetchLookup();
        }
      }
      document.addEventListener('visibilitychange', recheckAfterSignIn);
      window.addEventListener('focus', recheckAfterSignIn);

      let frame = 0;
      function onViewportChange() {
        if (!isOpen || frame) return;
        frame = window.requestAnimationFrame(() => {
          frame = 0;
          positionPanel();
        });
      }
      window.addEventListener('scroll', onViewportChange, { passive: true });
      window.addEventListener('resize', onViewportChange);

      let debounceTimer = null;
      function onPossibleNavigation() {
        if (debounceTimer) window.clearTimeout(debounceTimer);
        debounceTimer = window.setTimeout(() => {
          debounceTimer = null;
          if (window.location.href !== currentHref) {
            currentHref = window.location.href;
            lookupState = null;
            errorMsg = '';
            resetPick();
            inlineTries = 0;
            removeInline();
            if (isOpen) closePanel(false);
            updateFabBadge();
          }
          syncVisibility();
          void prefetchLookup();
        }, 400);
      }

      // Shop pages often draw the price late, or redraw it. Look again, a few times, until
      // the button has a place next to it.
      let placeTimer = null;
      function placeSoon() {
        if (placeTimer || isHidden || inlineOn() || inlineTries >= MAX_INLINE_TRIES) return;
        placeTimer = window.setTimeout(() => {
          placeTimer = null;
          syncVisibility();
        }, 500);
      }

      window.addEventListener('popstate', onPossibleNavigation);
      window.addEventListener('hashchange', onPossibleNavigation);
      const observer = new MutationObserver(() => {
        if (window.location.href !== currentHref) {
          onPossibleNavigation();
        } else {
          placeSoon();
        }
      });
      if (document.body) {
        observer.observe(document.body, { childList: true, subtree: true });
      }

      Promise.resolve(adapter.isShopHidden(host)).then((hidden) => {
        isHidden = Boolean(hidden);
        document.documentElement.appendChild(container);
        syncVisibility();
        void prefetchLookup();
      });
    }

    globalThis.__PT_PANEL__ = { mount, looksLikeProductPage };
  })();
  // === END SHARED PANEL UI ===

  const panel = globalThis.__PT_PANEL__;
  if (!panel || typeof panel.mount !== 'function') return;

  const lookupCache = new Map();

  function clearAuth() {
    GM_deleteValue(TOKEN_KEY);
    GM_deleteValue(USERNAME_KEY);
    lookupCache.clear();
  }

  function gmJsonRequest(method, url, body, token) {
    return new Promise((resolve) => {
      const headers = { Authorization: `Bearer ${token}` };
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      GM_xmlhttpRequest({
        method,
        url,
        headers,
        data: body !== undefined ? JSON.stringify(body) : undefined,
        onload(response) {
          let data = null;
          try {
            data = JSON.parse(response.responseText || 'null');
          } catch {
            data = null;
          }
          resolve({ status: response.status, data });
        },
        onerror() {
          resolve({ status: 0, data: null });
        }
      });
    });
  }

  function getHiddenHosts() {
    const raw = GM_getValue(HIDDEN_SHOPS_KEY, '[]');
    if (Array.isArray(raw)) return raw;
    try {
      const parsed = JSON.parse(String(raw));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function trackParams(details) {
    const params = new URLSearchParams();
    params.set('url', String(details.url || '').slice(0, 2000));
    if (details.title) params.set('title', String(details.title).slice(0, 300));
    if (details.image && /^https:\/\//i.test(details.image)) params.set('image', details.image);
    if (details.price) params.set('price', details.price);
    return params;
  }

  panel.mount({
    siteUrl: SITE,
    isConnected() {
      return Boolean(GM_getValue(TOKEN_KEY, ''));
    },
    async lookup(url) {
      const token = GM_getValue(TOKEN_KEY, '');
      if (!token) {
        return { ok: true, signedIn: false, tracked: null, categories: [], shopPaused: false };
      }
      const cached = lookupCache.get(url);
      if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
        return cached.data;
      }
      const { status, data } = await gmJsonRequest(
        'GET',
        `${SITE}/api/extension/lookup?url=${encodeURIComponent(url)}`,
        undefined,
        token
      );
      if (status === 401) {
        clearAuth();
        return { ok: true, signedIn: false, expired: true, tracked: null, categories: [], shopPaused: false };
      }
      if (status < 200 || status >= 300 || !data) {
        return { ok: false, signedIn: true, error: (data && data.error) || 'Could not check this product.' };
      }
      lookupCache.set(url, { at: Date.now(), data });
      return data;
    },
    async track(payload) {
      const token = GM_getValue(TOKEN_KEY, '');
      if (!token) return { ok: false, signedIn: false, error: 'Sign in required.' };
      const { status, data } = await gmJsonRequest(
        'POST',
        `${SITE}/api/extension/track`,
        payload,
        token
      );
      if (status === 401) {
        clearAuth();
        return { ok: false, signedIn: false, expired: true, error: 'Session expired. Sign in again.' };
      }
      if (status < 200 || status >= 300 || !data) {
        return { ok: false, signedIn: true, error: (data && data.error) || 'Could not add product.' };
      }
      const normalized = {
        ok: true,
        signedIn: true,
        readOnly: false,
        categories: [],
        tracked: data.tracked || null,
        shopPaused: Boolean(data.shopPaused)
      };
      lookupCache.set(payload.url, { at: Date.now(), data: normalized });
      return normalized;
    },
    async revoke() {
      const token = GM_getValue(TOKEN_KEY, '');
      if (token) {
        await gmJsonRequest('POST', `${SITE}/api/extension/revoke`, undefined, token);
      }
      clearAuth();
      return { ok: true };
    },
    async attach(payload) {
      const token = GM_getValue(TOKEN_KEY, '');
      if (!token) return { ok: false, signedIn: false, error: 'Sign in required.' };
      const { status, data } = await gmJsonRequest(
        'POST',
        `${SITE}/api/extension/attach`,
        { productId: payload.productId, url: payload.url },
        token
      );
      if (status === 401) {
        clearAuth();
        return { ok: false, signedIn: false, expired: true, error: 'Session expired. Sign in again.' };
      }
      if (status < 200 || status >= 300 || !data) {
        return { ok: false, signedIn: true, error: (data && data.error) || 'Could not add this link.' };
      }
      const normalized = {
        ok: true,
        signedIn: true,
        readOnly: false,
        categories: [],
        tracked: data.tracked || null,
        shopPaused: Boolean(data.shopPaused)
      };
      lookupCache.set(payload.url, { at: Date.now(), data: normalized });
      return normalized;
    },
    async searchProducts(payload) {
      const token = GM_getValue(TOKEN_KEY, '');
      if (!token) return { ok: false, signedIn: false, error: 'Sign in required.' };
      const params = new URLSearchParams();
      if (payload.url) params.set('url', String(payload.url).slice(0, 2000));
      if (payload.title) params.set('title', String(payload.title).slice(0, 300));
      if (payload.query && String(payload.query).trim()) params.set('q', String(payload.query).trim().slice(0, 80));
      const { status, data } = await gmJsonRequest(
        'GET',
        `${SITE}/api/extension/products?${params.toString()}`,
        undefined,
        token
      );
      if (status === 401) {
        clearAuth();
        return { ok: false, signedIn: false, expired: true, error: 'Session expired. Sign in again.' };
      }
      if (status < 200 || status >= 300 || !data) {
        return { ok: false, signedIn: true, error: (data && data.error) || 'Could not search your products.' };
      }
      return { ok: true, signedIn: true, products: Array.isArray(data.products) ? data.products : [] };
    },
    openConnect(details) {
      // After signing in, the connect page goes on to this product's /track picker
      // (same-site paths only).
      let target = `${SITE}/extension/connect`;
      if (details && /^https?:\/\//i.test(details.url || '')) {
        const next = `/track?${trackParams(details).toString()}`;
        target = `${SITE}/extension/connect?next=${encodeURIComponent(next)}`;
      }
      window.open(target, '_blank', 'noopener,noreferrer');
    },
    openTrack(details) {
      window.open(`${SITE}/track?${trackParams(details).toString()}`, '_blank', 'noopener,noreferrer');
    },
    isShopHidden(host) {
      return getHiddenHosts().includes(host);
    },
    hideShop(host) {
      const next = [...new Set([...getHiddenHosts(), host])];
      GM_setValue(HIDDEN_SHOPS_KEY, JSON.stringify(next));
    }
  });
})();
