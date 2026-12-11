# Track in PriceTracker (Chrome extension)

Adds a toolbar button and a right-click entry, "Track in PriceTracker". Both open the site's
`/track` page in a small window with the shop page's link and title; the site does the rest with
your existing sign-in. It has no host permissions and reads nothing from a page except a picture
and price, only when you click.

- Build the download: `node scripts/build-extension.mjs` (writes `public/pricetracker-extension.zip`;
  commit it together with any change in this folder, a unit test checks they match).
- Test it in Chromium: start the site (`PT_PORT=3101 scripts/local-test.sh start`), then
  `PT_PORT=3101 node scripts/test-extension.mjs`.
- Install steps for users are on the site's `/install` page.
