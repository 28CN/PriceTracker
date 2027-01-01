# PriceTracker User Guide

**Last updated:** 14 Dec 2026  
**Live site:** <https://pricetracker-au.vercel.app>

A plain-English guide to everything you can do in PriceTracker.

---

## 1. Getting started

- **Try it first:** On the home page, tap **View example** to explore a real sample watchlist (read-only, no account needed).
- **Create an account:** Tap **Start tracking** to pick a username and password. New watchlists are private by default.

---

## 2. Tracking a product

You can add items to your list in four ways:

### A. Paste a shop link (`/add` or `/manage`)
1. Open **Add** (in the top bar or bottom menu).
2. Paste a product link from an Australian shop (such as Coles, Kmart, Target, Bunnings, Toyworld, Supercheap Auto, Autobarn, Repco, Chemist Warehouse, Priceline, and more).
3. PriceTracker fills in the shop name automatically and starts with one link row — add more shop links for the same item whenever you want to compare stores.
4. Choose a category (optional), set a **Goal** price (optional), and tap **Save**.

### B. Search from your dashboard (`/`)
1. Click the **"Search your list or shops"** box at the top of your list (or press `/` on a keyboard).
2. You can also **paste a shop product link** straight into the search box to jump straight to **Track this link**.
3. As you type, results group into three sections:
   - **On your list** — instant filter of products you already track (handles typos, spacing like `hotwheels`, and nicknames like `woolies`, `bigw`, `jb`, `chemist`). Selecting one jumps straight to that card.
   - **From our shop list** — instant, free matches from PriceTracker's built-in Australian shop catalogue; tick items and choose which active shops to track in one go (paused shops are clearly marked and cannot be ticked).
   - **Other shops** — shows recent shared search results immediately (dated with `Prices from <date>` if older), ranking shops we can track automatically first. Press Enter or click **Search shops** to run a live search (within daily quotas). When results are mostly from shops we do not check yet, direct search links for active supported shops (such as Coles, Kmart, Target, Chemist Warehouse, Bunnings, and JB Hi-Fi) and a **Paste a shop link** shortcut appear underneath.

### C. Add straight from a shop page (`/track`)
- **Desktop Chrome/Edge extension (v1.2.0):** Install the extension from `/install` (see Section 11), then visit PriceTracker while signed in — the extension connects itself and stays signed in. On supported shop product pages a small **Track** button sits next to the price (a tab on the right edge when the page has no place for it): click it to add the product in one tap (optional category and Goal), or choose **Add to existing** to attach this shop link to a product you already track. Signed out, **Sign in** opens PriceTracker and brings you back to the picker for the same product. If you already track it, the panel shows **✓ Tracked**, current / lowest / usual price, your Goal, a mini price history chart and **Open in PriceTracker**. The toolbar icon and right-click **Track in PriceTracker** still open the `/track` picker.
- **Userscript (Firefox for Android and other userscript browsers):** install Violentmonkey or Tampermonkey, then open `/pricetracker.user.js` from `/install`. It shows the same floating panel.
- **Desktop bookmark button:** On `/add`, drag **Add to PriceTracker** to your bookmarks bar, then click it on any product page.
- **Android phone:** Install PriceTracker as an app (Section 10), then tap **Share → PriceTracker** from Chrome or a shop's app.
- **iPhone / iPad:** Set up a simple Apple **Shortcuts** Share Sheet action pointing to `https://pricetracker-au.vercel.app/track?url=` (or `/add?url=`, see `/about` → *Add straight from a shop*).

All of these open the compact **Track in PriceTracker** picker where you can either save a **New product** (with optional category and Goal) or choose **Add to existing** to attach that shop link to an item you already track.

### D. Starter packs (`/add`, `/manage`, or empty home page)
Want a quick starting list? Open **Starter packs** and pick any of the 12 ready-made Australian packs (*Household*, *Paper goods*, *Milk & dairy*, *Snacks*, *Pantry*, *Garden*, *Makita tools*, *DeWalt tools*, *Car care*, *Hot Wheels & Matchbox*, *Toys*, *Pharmacy basics*). Untick anything you do not want and tap to add the rest — an **Undo** option stays available briefly if you change your mind. While a shop is paused (such as Woolworths or Big W), items that only exist at paused shops are hidden from mixed packs, and packs made up only of paused shops show a **Price checks paused** notice with items left unticked.

---

## 3. Reading your list, prices & Goals

- **Cheapest shop on top:** Each card shows the cheapest **fresh** price (checked within the last week), the shop name, and when it was checked. Tap a card on mobile (or click it on desktop) to view all shops and the price chart. On desktop, the right-hand detail panel stays pinned as you scroll down your list.
- **Newly added products:** Products added in the last 24 hours that have not received their first price yet show **New · first price check pending** (prices are checked about once an hour) and are not flagged under **Needs attention** on `/manage`.
- **Older & paused prices stay visible:** If a shop has not been checked for more than a week, its last known price is still shown muted with **`Last seen <date>`** — never hidden behind a click. If a shop is temporarily paused during an outage (such as Woolworths and Big W after the 8 Dec 2026 outage), its last saved price stays visible with **`Last price before the outage`**.
- **Goal price:** Your **Goal** is the price you would be happy to pay. Set or edit it by opening a product's **Edit** form (the pencil button at the bottom-left of a card on phones, or Edit on desktop). When a fresh price reaches or drops below your Goal, the card highlights in green (**Below goal**) and sorts to the top in `Default` sort.
- **Sorting your list:** Switch between **Default** (below goal first, then A–Z), **Biggest drop**, and **Lowest price vs usual** at the top of your dashboard.
- **Price chart & verdicts:** Open any product to inspect its price chart (solid line = lowest price; dashed line = that shop's **usual price**). Badges tell you whether a drop is a **Real discount**, **Raised before the drop** (a fake sale), **Usual price**, or **Not enough history yet**, along with **Buy now** / **Wait** hints and **All-time low** markers.
- **AUD / ~RMB toggle:** Open the **Account** menu (top right) or **Account settings** to display prices in approximate RMB (`≈ ¥…`) alongside AUD. Goals, form inputs, and CSV exports always stay in AUD.

---

## 4. Organising categories (create, rename, pin, move)

- **Pin a category:** Tap the pin button on a category header to keep it pinned at the top and expanded.
- **Rename a category:** Tap the pencil icon on the left side of a category header (on the dashboard or `/manage`), type the new name, and press **Enter** (or **Escape** to cancel). *Uncategorised* cannot be renamed.
- **Move a product to another category:** Open **Edit** on a product card (or from the desktop detail panel or `/manage`), change its **Category** dropdown to an existing category, *Uncategorised*, or **New category…**, and tap **Save**.
- **Delete a link or product:** Open **Edit** on a product (desktop detail panel, mobile card, or `/manage`) and tap **Delete product** to remove it from your list, or **Delete** on a shop link to remove that link only. `/manage` also keeps a **Delete** button on each row. You will always see a confirmation prompt before anything is deleted; deleting a product hides it from your list while keeping its price history intact (and tracking it again later restores it). Products with no shop links left show **Add shop link** right away.

---

## 5. Compare rival shops & Plan my trip (`/compare`)

**Compare** lines up your tracked items across rival stores in five groups:
- **Supermarkets** (Coles, Woolworths)
- **Variety** (Kmart, Target, Big W, The Reject Shop)
- **Toy shops** (Toyworld, Toymate, Toys R Us, etc.)
- **Auto** (Supercheap Auto, Autobarn, Repco)
- **Pharmacy** (Chemist Warehouse, Priceline, Terry White)

What you can do on `/compare`:
- **See which shop wins:** Top summary tiles show how many items each shop is cheapest on and how much extra the other shops cost (tiles only appear once at least two shops have comparable prices, so you will never see `0/0 cheapest`).
- **Price vs Per unit:** Switch between **Price** (sticker price) and **Per unit** (per 100 g, litre, or item where pack size is known).
- **Plan my trip:** Switch the view from **Prices** to **Plan my trip** to pick just the items you need for a weekend run (or pre-fill with *Buy now & due* items), see which stops to make with subtotals, and save the run so it also appears on your **Partner link**.

---

## 6. Deals (`/deals`)

Deals gathers bargains posted on **OzBargain** across three tabs:

1. **Shops we check** — Australian bricks-and-mortar shops (Coles, Woolworths, Kmart, Target, Big W, Toymate, Bunnings, Chemist Warehouse, JB Hi-Fi).
2. **Online shopping** — Big online retailers (Amazon AU, eBay, Temu, AliExpress, Kogan).
3. **Eat** — WA and national fast-food deals (grouped for everyone, WA only, and in-app), weekly regular specials (highlighting tomorrow), and a Perth nearby-stores finder & map.

**Useful Deals controls:**
- Filter by a single shop chip, sort by **Newest**, **Most votes**, or **Most saved**, or toggle **Ends soon**.
- When signed in, toggle **On my list** to see deals matching exact products or brands you track/follow (including a mini 90-day price sparkline on exact matches).
- Tap any brand tag on a deal card to **Follow** or **Mute** that brand. Muted brands appear at the bottom of the page so you can unmute them anytime.

---

## 7. Picked for you (`/` and `/add`)

**Picked for you** suggests untracked items from our catalogue based on brands and categories you already track:

- **Add (`+`):** Opens a picker so you can save it as a **New product** (choosing a category) or **Add to existing** (attaching its shop links to a product you already track; if a shop is already linked, choose **Keep existing** or **Replace with new link**).
- **Not interested:** Tap the eye-off button in the bottom row of a pick card to hide it for your account. An inline **Undo** strip appears immediately in the same slot in case you tapped by mistake.
- **Show more / Refresh:** Load additional picks from the current list or rotate to the next batch.

---

## 8. Follow a series (`/add` & dashboard)

Ideal for collectors or recurring releases (such as *Hot Wheels Premium*, *Car Culture*, *Matchbox Moving Parts*, or *Makita 18V*):

1. Open **Add** → **Follow a series** and enter a series or brand keyword.
2. PriceTracker checks supported shops daily for matching items and groups them by product line (with year/case/wave tags where detected).
3. New untracked finds appear under **New in shops** on your dashboard and in collapsible groups on `/add`.
4. Tap **Track** on one item, use the two-tap **Track all** button (up to 10 items per tap) on a group, or turn on **Auto-add** on a followed series to automatically add up to 5 new finds per run into your **Followed** category.

---

## 9. Extra tools in the Account menu

- **Price watch (`/watch`):** Shows **Buy now** real sales, **Wait for a sale** + **Sale calendar**, **Price lately** (Low/Typical/High), **Catalogue highlights**, **Smaller pack** shrinkflation alerts, **Bought it** spend & savings log, and **Restock** reminders.
- **Activity (`/activity`):** 30-day timeline of drops, goals reached, new series finds, and back-in-stock notices with filter chips.
- **Collection (`/collection`):** Open a product and tap **Collection** to mark it Owned or Wanted, add case/wave notes (plus tap-to-fill suggestions for Hot Wheels & Matchbox), and track cost to complete. A marked item shows Owned or Wanted on the Collection button.
- **At a shop (`/today`):** Pocket checklist for when you are physically in a store — filter by shop to see items below goal, buy-now, due for restock, or wanted, with quick **Bought** and **Owned** buttons.
- **Perth fuel (`/fuel`):** WA FuelWatch helper showing whether to fill up today or wait until tomorrow for your suburb and fuel type, with nearby cheap stations and a map.
- **Partner link & CSV backup (`/account`):**
  - Create one private, read-only **Partner link** (`/s/<token>`) so a partner can see your **List**, **This trip**, and **Wanted** items without making your watchlist public; turn it off anytime.
  - Export your list as an Excel-safe CSV or import items from a CSV file.

---

## 10. Themes

Tap the **palette icon** in the top bar (works signed in or signed out) to pick from 7 options:
- **Auto** (follows your device light/dark mode)
- **Light** (calm off-white & slate-blue)
- **Dark** (deep forest-charcoal & warm amber)
- **Pop** (bold comic poster with hard ink borders)
- **Paper** (printed newspaper & ledger serif layout)
- **Console** (monochrome phosphor-green terminal table)
- **Bento** (rounded pastel tile mosaic)

When you are signed in, your theme saves to your account and follows you across devices.

---

## 11. Install the app, Chrome extension & sharing (`/install`)

### Install as an app (PWA — no app store needed)
- **Computer (Chrome or Edge):** Open `/install` and click **Install** (or the Install icon at the right of the address bar).
- **Android (Chrome):** Tap **⋮ → Add to Home screen → Install**. Installing enables **Share → PriceTracker** from any shop app or browser.
- **iPhone / iPad (Safari):** Tap **Share → Add to Home Screen → Add**.

### Chrome extension (computer)
1. Open `/install` → **Track from a shop** and download the extension zip (v1.2.0, `/pricetracker-extension-1.2.0.zip`).
2. Unzip it to a folder you will keep.
3. Open `chrome://extensions`, turn on **Developer mode** (top right), and click **Load unpacked** → pick the unzipped folder.
4. Pin **PriceTracker** from the toolbar puzzle icon.
5. Visit PriceTracker while signed in. The extension connects automatically and remembers you. Use **Disconnect** in the shop panel, or **Account → Connected browser extensions**, to sign it out.
6. On a supported shop product page, click the small **Track** button next to the price to add the item, attach it to a product you already track, or see its price history.

> **Note:** Chrome's own built-in *"Track price"* button in the address bar only saves to Chrome's shopping list — it does not add items to PriceTracker. And because Chrome on Android and iOS does not support desktop extensions, use **Android Share** (after installing the PWA) or an **iPhone Shortcut** on phones.
