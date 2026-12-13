# Track in PriceTracker (Chrome extension v1.1.0)

Adds:
- Automatic sign-in sync when you visit PriceTracker while signed in (using a scoped, revocable `ptx_` token in `chrome.storage.local`).
- A small floating button on supported Australian shop product pages (rendered in a Shadow DOM) for one-tap tracking, or showing tracked prices, Goal, and a mini price history chart.
- Toolbar button and right-click entry ("Track in PriceTracker") that open `/track` in a popup window as a fallback.

Commands:
- Build the zips and sync the userscript: `node scripts/build-extension.mjs`
  (writes `public/pricetracker-extension-1.1.0.zip`, `public/pricetracker-extension.zip`, and syncs `userscript/pricetracker.user.js` -> `public/pricetracker.user.js`).
- Test in Chromium: start the site (`PT_PORT=3101 scripts/local-test.sh start`), then
  `PT_PORT=3101 node scripts/test-extension.mjs`.
- Install steps for users are on `/install` and the privacy policy is on `/privacy`.
