# Track in PriceTracker (Chrome extension v1.2.0)

Adds:
- Automatic sign-in sync when you visit PriceTracker while signed in (using a scoped, revocable `ptx_` token in `chrome.storage.local`).
- A small **Track** button next to the price (or the title) on supported Australian shop product pages, rendered in a Shadow DOM. When the page has no place for it, a tab on the right edge is shown instead, never both. It opens a panel that adds the product as new, or attaches the shop link to a product you already track (short search of your own products), or shows tracked prices, Goal and a mini price history chart.
- Signed out: the panel's sign-in opens `/extension/connect?next=<this product's /track path>`. The site asks you to sign in, connects the extension, then continues to the `/track` picker for the same shop link (same-site paths only).
- Toolbar button and right-click entry ("Track in PriceTracker") that open `/track` in a popup window as a fallback.

Commands:
- Build the zips and sync the userscript: `node scripts/build-extension.mjs`
  (writes `public/pricetracker-extension-1.2.0.zip`, `public/pricetracker-extension.zip`, and syncs `userscript/pricetracker.user.js` -> `public/pricetracker.user.js`).
- Test in Chromium: start the site (`PT_PORT=3101 scripts/local-test.sh start`), then
  `PT_PORT=3101 node scripts/test-extension.mjs`.
- Install steps for users are on `/install` and the privacy policy is on `/privacy`.
