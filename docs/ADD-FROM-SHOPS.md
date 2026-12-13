# Adding a product straight from a shop

There are four ways to add a product while browsing a shop: the Chrome/Edge extension, the userscript fallback, Android Share, and an iPhone Shortcut (plus the classic bookmarklet). All fallback flows open `/track?url=…&title=…` (or `/add`), which cleans the link (`cleanHttpUrl`) and requires sign-in.

## On a computer: Chrome / Edge extension (v1.1.0)

Download the extension zip from `/install` (`public/pricetracker-extension-1.1.0.zip`, built from `extension/` via `node scripts/build-extension.mjs`):

1. Visit PriceTracker while signed in — the extension's site bridge automatically mints a scoped, revocable `ptx_` token via `POST /api/extension/connect` and stores it in `chrome.storage.local`. (Clicking **Sign in to PriceTracker** inside the panel opens `/extension/connect` to do the same.)
2. On any supported Australian shop product page, a small semi-transparent tab appears on the right edge (inside a Shadow DOM so shop CSS cannot interfere).
3. Click the tab to run a single cached lookup (`GET /api/extension/lookup`, cached 5 minutes per URL, no polling):
   - **Not tracked:** edit the product name, optionally choose a category and **Goal** price, and click **Add to tracking** (`POST /api/extension/track`), or click **More options** to open `/track`.
   - **Already tracked:** view **✓ Tracked**, current / lowest / usual price, Goal, an inline SVG mini price history chart, and **Open in PriceTracker** (`/#p-<id>`).
   - **Paused shops** (Woolworths, Big W): still allow adding, with a short note that price checks are paused.
4. Click **Hide on this shop** to hide the floating button on a specific shop, or **Disconnect** to revoke the token server-side (`POST /api/extension/revoke`) and clear browser storage. Connected browsers can also be revoked from `/account`.
5. Clicking the toolbar icon or right-clicking **Track in PriceTracker** still opens `/track` in a popup window on any shop site.

See [docs/EXTENSION-STORE.md](./EXTENSION-STORE.md) for Chrome Web Store publishing notes and `/privacy` for the privacy policy.

## Userscript fallback (Firefox for Android, Kiwi, Violentmonkey / Tampermonkey)

Chrome on Android and browsers on iPhone/iPad cannot install Chrome extensions. For browsers that support userscripts (such as Firefox for Android or desktop browsers with Violentmonkey or Tampermonkey):

1. Install **Violentmonkey** or **Tampermonkey**.
2. Open `https://pricetracker-au.vercel.app/pricetracker.user.js` (`userscript/pricetracker.user.js`, synced with `extension/panel-ui.js`).
3. Visit PriceTracker while signed in once so it stores a revocable extension token via `GM_setValue`.

It provides the same floating Shadow DOM panel using `GM_xmlhttpRequest` with Bearer auth and a 5-minute in-memory lookup cache.

## On Android: Share

1. In Chrome, open the site, then **⋮ → Add to home screen → Install**.
2. In a shop's app or in Chrome, tap **Share → PriceTracker**.

The web app manifest (`src/app/manifest.ts`) has a GET `share_target` pointing at `/track`. Android puts the link in `text`, not `url`, so `/track` picks the first link out of `text`. Share only appears after the site is installed.

## On iPhone and iPad: a Shortcut

Safari does not support `share_target`, so use the Shortcuts app once:

1. Open **Shortcuts**, tap **+**, and name it **Add to PriceTracker**.
2. Tap **ⓘ**, turn on **Show in Share Sheet**, and set it to receive **URLs**.
3. Add the action **URL Encode** with **Shortcut Input**.
4. Add **Open URLs** with `https://pricetracker-au.vercel.app/track?url=` and then the **URL Encoded Text** variable.
5. On a product page in Safari, tap **Share → Add to PriceTracker**.

## On a computer without an extension: the bookmark button

1. Open **Manage → Add**, or `/add`.
2. Drag **Add to PriceTracker** to the bookmarks bar.
3. On a product page, click the bookmark.

The bookmark is `javascript:` code that opens `/track?url=<page link>&title=<page title>`. See `bookmarkletFor` in `src/lib/addTools.ts`.

## This week's specials

The add page shows a row of links to each shop's sale pages: Coles on special, Woolworths half price, Kmart catalogue, Big W deals, Target deals and the Chemist Warehouse catalogue. They live in `SPECIALS_LINKS` (`src/lib/addTools.ts`).

## Starter packs

To add a ready-made list of common Australian products in one tap, see [Starter packs](./STARTER-PACKS.md).
