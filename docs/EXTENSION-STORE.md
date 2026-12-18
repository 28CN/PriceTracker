# Extension & Userscript Distribution Notes

Evaluation and publishing checklist for the PriceTracker Chrome extension (`v1.1.0`) and userscript fallback. Nothing is published automatically from this repo.

## 1. Chrome Web Store evaluation

### Account & cost
- **Developer fee:** One-time **US$5** registration fee on the Chrome Web Store Developer Dashboard (Google account with 2-step verification required).
- **Review time:** Typically 1–5 business days for an extension requesting host permissions on specific retail domains; first review or permission additions may trigger a slightly longer manual review.
- **Privacy policy URL (required):** `https://pricetracker-au.vercel.app/privacy`
- **Homepage / Support URL:** `https://pricetracker-au.vercel.app/about`

### Single-purpose description
> Check whether the Australian shop product page you are viewing is on your PriceTracker watchlist, inspect its price history and Goal price, or add it to your watchlist in one tap.

### Permission justifications (for the Web Store review form)
- **`storage`**: Stores the user's scoped, revocable PriceTracker extension token (`ptx_...`) and username in `chrome.storage.local`, per-shop hide preferences, and a short 5-minute lookup cache in `chrome.storage.session`.
- **`activeTab`**: Reads the current tab's URL, title, product image, and listed price only when the user clicks the toolbar icon or context menu entry to open the `/track` picker.
- **`contextMenus`**: Adds the "Track in PriceTracker" right-click menu item on pages and links.
- **`scripting`**: Runs the lightweight metadata reader on the active tab when the user clicks the toolbar icon or right-click menu on shops outside the built-in content-script allowlist.
- **`host_permissions`**:
  - `https://pricetracker-au.vercel.app/*`: Connects the extension automatically when the user is signed in on PriceTracker, and lets the background service worker call the authenticated `/api/extension/*` endpoints.
  - `https://*.<supported Australian shop>/*` (17 explicit retail domains matching `SUPPORTED_RETAILERS` in `src/lib/retailerMeta.ts`): Displays the unobtrusive Shadow DOM floating button on product pages of supported Australian shops so users can view tracked price history or add an item in one tap. No `<all_urls>` or wildcard `*://*/*` permission is requested.
- **Remote code:** None. All JavaScript is bundled in the extension package.

### Store assets checklist
- **Store icon (128×128 PNG):** Ready at `docs/media/store/icon-128.png`.
- **Small promo tile (440×280 PNG):** Ready at `docs/media/store/promo-440x280.png`.
- **Screenshots (1280×800 PNG, 1–5 images):**
  - Ready (captured on local stand-in shop pages via `PT_SHOTS_DIR=docs/media/store node scripts/test-extension-panel.mjs`):
    1. `docs/media/store/panel-untracked-1280x800.png` — floating panel open on an untracked product page (category + Goal + "Add to tracking").
    2. `docs/media/store/panel-tracked-1280x800.png` — floating panel open on a tracked product showing Current / Lowest / Usual / Goal and the inline mini sparkline.
    3. `docs/media/store/panel-tracked-one-price-1280x800.png` — tracked product with one price point ("Only one price so far.").
  - Optional extras to capture when signed in: `/extension/connect` showing "Connected ✓", and toolbar click opening the `/track` popup picker.

### Draft store listing copy

- **Name:** `Track in PriceTracker`
- **Short description** (101 / 132 chars):
  > One-tap Australian shop price tracking with current, lowest, usual price and mini history chart.
- **Full description:**
  > Track in PriceTracker brings your Australian shop watchlist directly onto supported product pages.
  >
  > What it does:
  > - Sign in once on PriceTracker and stay connected with a revocable extension token.
  > - On supported Australian shop product pages (Kmart, Target, Big W, Coles, Woolworths, Bunnings, Chemist Warehouse, Priceline, Terry White, Repco, Supercheap Auto, Autobarn, The Reject Shop, Toys R Us, Toymate, Toyworld, Best & Less), tap the quiet tab on the right edge to check whether the item is already on your list.
  > - Already tracked? See your current price, lowest price, usual price, Goal price, a mini price history chart, and a link straight to the item in PriceTracker.
  > - Not tracked yet? Pick a category and optional Goal price, then click "Add to tracking" in one tap.
  > - Hide the button on any shop you prefer, or use the toolbar icon and right-click menu on any shop website.
  >
  > Privacy first:
  > - No ads, no selling data, no third-party analytics.
  > - When connected, checks supported product pages against your list (cached for 5 minutes) so the tab shows "✓ Tracked" before you click; makes no lookups when disconnected.
  > - Disconnect any time from the panel or your PriceTracker Account page.

## 2. Greasy Fork publishing notes (Userscript)

For shoppers on Firefox for Android, Kiwi-style mobile browsers, or desktop browsers with Violentmonkey / Tampermonkey, PriceTracker also ships a userscript fallback at `userscript/pricetracker.user.js` (served directly at `https://pricetracker-au.vercel.app/pricetracker.user.js`).

### Publishing checklist for Greasy Fork
- **License:** `MIT` (already declared in `@license MIT`).
- **Source sync:** Greasy Fork supports syncing directly from a raw GitHub URL or `https://pricetracker-au.vercel.app/pricetracker.user.js`.
- **External code / minification:** Greasy Fork forbids obfuscated or minified code and external unapproved `@require`s. The script inlines `extension/panel-ui.js` in plain readable JavaScript via `node scripts/build-extension.mjs`, with zero external `@require` dependencies.
- **Metadata checks:** Includes explicit `@match` patterns for PriceTracker and the 17 supported shops (no `*://*/*`), `@connect pricetracker-au.vercel.app`, and `@grant GM_xmlhttpRequest`, `GM_setValue`, `GM_getValue`, `GM_deleteValue`.
- **Privacy note:** Link to `https://pricetracker-au.vercel.app/privacy` in the Greasy Fork script description.
