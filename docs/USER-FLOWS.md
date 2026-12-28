# PriceTracker User Flows & Site Map

**Last updated:** 15 Dec 2026  
**Verified against:** `src/app/` routes, `src/lib/navItems.ts`, `src/components/TopBar.tsx`, and `src/components/AccountMenu.tsx` (`develop` at `4802f94`).

---

## 1. Navigation & Site Map

PriceTracker renders its primary navigation in the sticky top bar on wide screens and as a bottom tab bar on phones (`src/components/MainNav.tsx`).

### Main navigation (`src/lib/navItems.ts`)

| Viewer state | Desktop top bar | Phone bottom bar | Top-bar utilities |
| --- | --- | --- | --- |
| **Signed out (visitor)** | **Home** (`/`), **Deals** (`/deals`), **Guide** (`/about`), **Install** (`/install`) | Same 4 tabs | **Sign in** (`/login`), **Theme** palette picker |
| **Signed in** | **Dashboard** (`/`), **Add** (`/add`, also active on `/manage`), **Compare** (`/compare`), **Deals** (`/deals`, with badge for new matching deals), **Guide** (`/about`), **Install** (`/install`) | 4 tabs: **Dashboard**, **Add**, **Compare**, **Deals** *(Guide & Install move to Account menu)* | **Manage** (`/manage`, hidden in sample list), **Theme** picker, **Notifications** bell, **Refresh** (admin only), **Account** menu |

### Account menu (`src/components/AccountMenu.tsx`, signed in)
- **Price watch** (`/watch`)
- **Activity** (`/activity`)
- **Experimental** *(collapsible submenu shown only when at least one switch is on in `/account#experimental-features`)*: **Hunt board** (`/hunt`, also adds the `Hunt` tab to main navigation when on), **Collection** (`/collection`), **At a shop** (`/today`), **Perth fuel** (`/fuel`), plus **Manage switches** (`/account#experimental-features`)
- **AUD / ~RMB** display currency toggle
- **Account settings** (`/account`, hidden in sample list)
- **Public profile** (`/[publicSlug]`, shown only if watchlist is public)
- **Guide** (`/about`)
- **Install app** (`/install`)
- **Sign out**

### Complete route map (`src/app/`)

| Route | Auth | Purpose & key tasks |
| --- | --- | --- |
| `/` | Public or Signed in | **Signed out:** Guest landing (`Watch the price. Jump on the deal.`), shortcut cards, static **Example** card, supported shops cloud. **Signed in:** Tracking list (Dashboard) — search bar, sort (`Default`, `Biggest drop`, `Lowest price vs usual`), summary strip & **This week** panel (desktop), collapsible categories, product cards + expandable offer rows & price charts (or sticky side panel on desktop), **New in shops**, **Picked for you**, and **Starter packs** (when empty). |
| `/add` | Signed in | Add a product by pasting shop links, browse **Picked for you**, add **Starter packs**, manage **Follow a series** + **Track all**, open **This week's specials**, or drag the desktop bookmarklet. Also accepts legacy `/add?url=...` shared links. |
| `/track` | Signed in | One-tap quick picker opened by the Chrome extension (`from=ext` popup hides site chrome), Android PWA Share (`share_target`), and desktop bookmarklet. Choose **New product** or **Add to existing** with fuzzy search, suggested matches, and same-shop warnings. |
| `/manage` | Signed in (non-demo) | Full management workspace: add products, create/rename/reorder/manage categories, edit products and shop links, move products between categories, delete items. |
| `/extension/connect` | Signed in | Connects the Chrome extension v1.1.0 / userscript: issues a scoped, revocable `ptx_` extension token so the extension remembers the sign-in. Tokens can be revoked in Account settings. |
| `/privacy` | Public | Privacy policy, including what the extension reads and stores. |
| `/compare` | Signed in | Side-by-side shop comparison grouped by rivals (**Supermarkets**, **Variety**, **Toy shops**, **Auto**, **Pharmacy**). Switch **Prices** vs **Plan my trip** and **Price** vs **Per unit** (`?by=unit`). Build & save a weekend trip run (optionally shared on Partner link). |
| `/deals` | Public (personalised when signed in) | Three tabs: **Shops we check** (AU bricks-and-mortar OzBargain feeds), **Online shopping** (Amazon AU, eBay, Temu, AliExpress, Kogan), and **Eat** (WA/national fast-food deals, weekly specials, nearest Perth stores & map). Filter by shop, sort (`Newest`, `Most votes`, `Most saved`), toggle `Ends soon` or `On my list`, follow/mute brands. |
| `/eat` | Public | Permanent redirect to `/deals?tab=eat`. |
| `/watch` | Signed in | **Price watch** decision hub: Buy now (real sales, lowest ever), Wait for a sale + Sale calendar, Price lately (Low/Typical/High), Catalogue highlights, Smaller pack warnings, Bought it spend/savings, Restock reminders, and all tracked items. |
| `/activity` | Signed in | Last 30 days of price drops, goals reached, new series finds, and back-in-stock events grouped by Perth day with kind filter chips. |
| `/hunt` | Signed in (opt-in experimental) | **Diecast hunt board**: dense carded-photo shelf reference for 2026–2027 Hot Wheels STH/TH, Matchbox Super Chase, Car Culture 0/5, Monster Trucks TH, Premium/Silver/Rig standouts, Tomica picks, `2025 leftovers`, and `Archive`. Adds a `Hunt` tab to main nav when switched on. |
| `/collection` | Signed in (opt-in experimental) | Collector tracker (e.g. Hot Wheels / Matchbox): mark items **Owned** or **Wanted**, add case/wave notes with tap-to-fill suggestions, view cost per item and cost to complete. |
| `/today` | Signed in (opt-in experimental) | **At a shop** pocket checklist: filter by store you are standing in to see below-goal, buy-now, restock-due, and wanted items with quick **Bought** and **Owned** buttons. |
| `/fuel` | Public (opt-in menu; prefs saved when signed in) | **Perth fuel** (WA FuelWatch): check whether to fill up today or wait until tomorrow for your suburb & fuel type, with cheapest nearby stations and map. |
| `/account` | Signed in (non-demo) | Display name & bio, public/private watchlist & category toggles, **Partner link** (private read-only share URL), CSV export/import, theme & AUD/~RMB preferences, **Experimental features** switches (`Diecast hunt board`, `Collection`, `At a shop`, `Perth fuel`), password change, authenticator (admin), recovery/email settings (off while email is disabled), delete account. |
| `/about` | Public | Plain-English **Guide** with jump links and Pip step illustrations. |
| `/about/built` | Public | Short engineering case study ("How PriceTracker is built"). |
| `/install` | Public | Install PWA (Computer, Android, iPhone/iPad) + **Track from any shop** (Chrome extension `.zip` download & setup + Android Share) + Questions. |
| `/login`, `/register` | Public | Username/password sign-in and account creation (`next` parameter preserves destination such as `/track?...`). |
| `/forgot-password`, `/reset-password`, `/verify-email`, `/unsubscribe` | Public | Email-backed recovery/verification flows (currently return disabled notice while email is off). |
| `/[username]` | Public | Read-only public watchlist for any user who opted into sharing their list (e.g. `/demo-shop`). |
| `/s/[token]` | Public (by unguessable token) | Private **Partner link**: read-only `List`, `This trip`, and `Wanted` tabs without making the user's watchlist public. |
| `/demo`, `/demo/exit` | Route handlers | `POST /demo` enters the 1-hour read-only **View example** session; `POST /demo/exit` leaves it and returns home. |
| `/preview/*` | Local/Preview only | Static fixture pages (`/preview/cards`, `/preview/dashboard`, `/preview/track`) for UI testing; `/preview/dashboard` and `/preview/track` return 404 in production. |

---

## 2. Journey A — New visitor (not signed in)

```mermaid
flowchart LR
  landing["/ Guest Landing"] -->|"View example"| demo["Sample Watchlist (read-only)"]
  landing -->|"Deals"| deals["/deals (Shops, Online, Eat)"]
  landing -->|"Guide / Install"| info["/about or /install"]
  landing -->|"Start tracking"| reg["/register"]
  demo -->|"Make my own list"| reg
  reg --> home["/ Empty Tracking List"]
```

1. **Lands on `/`:** Sees the headline (*"Watch the price. Jump on the deal."*), three buttons (**Start tracking**, **View example**, **Sign in**), the kangaroo aisle hero, quick shortcut cards, a static **Example** product card, and **Shops we check**.
2. **Tries before signing up (optional):**
   - Taps **View example** (`POST /demo`) to explore a real read-only sample watchlist with charts, Compare, Price watch, and themes — no account required. A slim banner at the top offers **Make my own list** or exit.
   - Browses **Deals** (`/deals`), **Eat** (`/deals?tab=eat`), **Perth fuel** (`/fuel`), **Guide** (`/about`), or **Install** (`/install`), and can try all 7 themes immediately via the palette button in the top bar.
3. **Creates an account:** Taps **Start tracking** → `/register`, chooses a username and password (accounts default to private; no email required while email is off), and lands signed in on `/`.

---

## 3. Journey B — Signed-in new user (first 5 minutes)

1. **Empty Tracking list (`/`):** Sees Pip with an empty basket plus immediate **Starter packs** and **Add a product** — no blank wall or lecture.
2. **Populates first items (pick any path):**
   - **Starter packs:** Taps a ready-made pack (e.g. *Milk & dairy*, *Snacks*, *Hot Wheels & Matchbox*), unticks anything unwanted, and tracks in one tap (with a 10-second **Undo**).
   - **Search (`/`):** Types into **"Search your list or shops"** — matches local catalogue (**From our shop list**) immediately with zero quota, checks shared cache (**Other shops**), or submits **Search shops** for a live lookup.
   - **Paste a link (`/add`):** Pastes a shop product URL (shop name fills in automatically; add extra shop links on demand), sets an optional **Goal** and category, and saves.
   - **From a shop page (`/install` → `/track`):** Installs the Chrome extension (desktop) or PWA (Android) / Shortcut (iPhone) so future items are one tap away from any retailer page.
3. **Personalises setup (optional):**
   - Picks a favourite theme from the top-bar palette button (saves to account across devices).
   - Sets a **Goal** price on key products and pins favourite categories so they stay open at the top.
   - Follows a brand or series on `/add` (**Follow a series**) to catch new releases automatically.

---

## 4. Journey C — Returning user (daily & weekly habits)

### Daily check-in (1–2 minutes on phone or desktop)
1. **Scan `/` (Tracking list):**
   - Products at or under **Goal** rise to the top (in `Default` sort), or switch to **Biggest drop** / **Lowest price vs usual**.
   - On desktop, skim the 3-tile summary strip and **This week** panel (biggest drops, newly below goal, usual-price rises) and click any card to inspect its chart in the sticky side panel.
   - On phone, tap any card to expand all shops and the price chart; tap the bottom-left pencil icon to edit Goal, category, or shop links.
   - Check the **Deals** badge in the nav if new deals match your tracked items or followed brands.
2. **Browse `/deals`:** Filter by **On my list**, **Ends soon**, or a specific shop; tap a brand chip to **Follow** or **Mute** it.
3. **Check **Picked for you** (`/` or `/add`):** Tap **+** to add as a new product or attach a shop link to an existing item (choosing Keep or Replace if that shop is already linked), tap **Not interested** (with inline **Undo**), or tap **Show more** / **Refresh**.

### Weekly shopping & organising
1. **Decide when to buy (`/watch`):** Review **Buy now** (real discounts / all-time lows), **Wait for a sale** + **Sale calendar**, **Smaller pack** shrinkflation warnings, and **Restock** reminders.
2. **Compare & plan a trip (`/compare`):** Pick a shop group (e.g. Supermarkets, Variety, Toy shops), compare by **Price** or **Per unit**, then open **Plan my trip** to pick weekend items and see stop totals.
3. **Shop in-store (`/today` & `/fuel`):** Open **At a shop** from the Account menu, pick the store you walked into, and mark items **Bought** (logging price paid) or **Owned** (for collections). Check **Perth fuel** before filling up.
4. **Tidy categories & share (`/`, `/manage`, `/account`):** Rename a category inline with the pencil button, move products between categories in Edit, export/import CSV backups, or turn on a read-only **Partner link** (`/s/[token]`) so a partner can see your list, weekend trip, and wanted items.

---

## 5. Ordinary CRUD actions (must keep working — checked in every test pass)

The owner wants testing to walk through everyday operations, not only page loads.

| Action | Where | Current behaviour (15 Dec 2026) |
| --- | --- | --- |
| Create a product | `/add` (paste link), search, starter pack, Picked for you `+`, `/track` picker, extension panel | Shop name detected from the link; several shop links per product allowed. |
| Rename a category | Pencil on the category header (`/`, `/manage`) | Enter saves, Escape cancels; names differing only by case merge; renaming to an existing name in another case is refused. |
| Recategorize / move a product | Edit form on the card, `/manage` | Move to another category, to Uncategorised, or to **New category...**; an emptied category disappears. |
| Change a Goal | Edit form | Goal shown once per card. |
| Add a shop link to an existing product | Edit form, Picked for you **Add to existing** | Same-shop conflict offers **Keep existing** / **Replace with new link**. Re-adding a previously removed URL restores that link and its price history. |
| Remove a shop link | Edit form → SHOP LINKS → Delete (asks for confirmation) | Soft delete (`tracked_links.removed_at`); price history is kept. |
| Delete a product | Detail panel, mobile card, `/manage` | Archives the product (`archived_products`); price history is kept and re-tracking restores it. |
| Picked for you hide / undo | **Not interested** → inline **Hidden · Undo** | Hidden items stay hidden after reload. |
| Paused shops | Starter packs, `/add` specials, search, Deals chips | Woolworths and Big W are marked or skipped while paused. |
