# PriceTracker Design Handbook

**Last updated:** 27 Dec 2026  
**Status:** Canonical design reference (consolidates `DESIGN.md`, `VISUAL-DESIGN-SYSTEM.md`, and `VISUAL-DESIGN-SPEC.md`; verified against `src/app/globals.css`, `src/lib/theme.ts`, `src/components/BrandMark.tsx`, `src/components/Mascot.tsx`, and `src/components/PipArt.tsx` at `4802f94`).

---

## 1. Product character & copy principles

PriceTracker is an everyday Australian watchlist for people tracking shop prices. It should feel calm, dependable, and quietly crafted — utility first, with restrained warmth and zero clutter.

### Copy rules

1. **Structure before words.** Let heading hierarchy, grouping, spacing, and one clear primary action explain a screen. If a section needs a paragraph to make sense, fix the layout first.
2. **No filler copy.** Never add eyebrows that repeat the heading, subtitles that restate the title, slogans, tutorial paragraphs under every section, or emoji decoration.
3. **One primary action per view.** Label it with a clear verb ("Add a product", "Save", "Start tracking"). Keep secondary actions visibly quieter.
4. **Extra context goes in `InfoTip`.** Use `src/components/InfoTip.tsx` for helpful background that is not required to act. It must remain a real `<button>` with `aria-label`, keyboard focus/Escape handling, `role="tooltip"` via `aria-describedby`, and tap support on touch screens.
5. **Everyday language.** Write words a 70-year-old shopper understands. Avoid technical jargon ("demo mode", "read-only", "crawl", "rows", "URL").
6. **Always say Goal, never "Target".** Target is an Australian shop. The user's wished-for price is always called **Goal**, shown **once** per card (the chart may still draw the Goal line).
7. **Never hide a stale price.** Prices older than a week are shown directly in muted text with `Last seen <date>` (Sydney time; year omitted in the current year). Paused shops (e.g. Woolworths/Big W during an outage) keep their last saved price with `Last price before the outage` and an `InfoTip`.
8. **Accessibility and destructive warnings stay visible.** Keep visible form labels, accessible names on icon-only buttons, chart `aria-label`s, live `role="status"` messages, and explicit confirmation prompts naming what will be lost before deleting.

### Copy & UI review checklist

- [ ] Every visible line of text names something, triggers an action, or reports state/errors.
- [ ] No eyebrow, subtitle, or helper text repeats what the heading or button already says.
- [ ] Optional explanations live in an `InfoTip`.
- [ ] Form fields keep visible labels; icon-only buttons have `aria-label`.
- [ ] Destructive actions clearly state consequences and require confirmation.
- [ ] Checked at **390 px** mobile and desktop widths, in **Light** and **Dark** (and opt-in palettes when touching layout/surfaces), with `prefers-reduced-motion: reduce`.

---

## 2. Themes & colour tokens

Never hard-code hex colours inside components; use CSS variables defined in `src/app/globals.css`.

### Theme list & switching mechanism (`src/lib/theme.ts`)

PriceTracker ships **7 theme choices** (Auto + 6 distinct visual looks):

| Theme ID | Label | Base mode | Character |
| --- | --- | --- | --- |
| `system` | **Auto** | OS (`light` or `dark`) | Follows the device light/dark preference |
| `light` | **Light** | `light` | Calm utility — cool off-white canvas, translucent surfaces, slate-blue brand, eucalyptus-green drops |
| `dark` | **Dark** | `dark` | Night utility — deep forest-charcoal canvas, warm amber brand, mint-sage drops |
| `pop` | **Pop** | `light` | Bold poster — cream canvas, crisp `2px` `#111111` outlines, hard offset shadows, electric-yellow primary buttons, halftone dots |
| `paper` | **Paper** | `light` | Printed newspaper & ledger — warm newsprint, serif headings/prices, oxblood & navy inks, hairline rules, zero shadows/rounding, subtle paper grain |
| `console` | **Console** | `dark` | Trading terminal & spreadsheet — pure `#000000` canvas, `13px` monospace, phosphor green & amber accents, zebra table rows, subtle CRT scanlines |
| `bento` | **Bento** | `light` | Pastel tile mosaic — warm white canvas, `28px` tile radii, `999px` pills, rounded display type, electric-violet brand, pastel surfaces |

**How switching works:**
- `Auto`, `Light`, and `Dark` are the approved default looks (`data-theme="system|light|dark"`, no `data-palette`). Opt-in themes set `data-theme` to their base polarity (`light` or `dark`) plus `data-palette="<id>"` and override tokens under `html[data-palette='<id>'][data-theme]` without disturbing the defaults.
- Unknown or retired values (`explore`, `reef`, `dusk`) fall back to `system`.
- Signed-in (non-demo) accounts sync their theme to `user_preferences.theme`; browsers keep `localStorage['pricetracker.theme']` as fallback. An inline bootstrap script (`themeBootstrapScript` in `src/lib/themePreference.ts`, rendered by `src/app/layout.tsx`) sets attributes before first paint so themes do not flash.
- Foreground/background contrast pairs for all 6 visual themes are enforced at `>= 4.5:1` for text (`>= 3.0:1` for UI rules) by `BASE_CONTRAST` and `PALETTE_CONTRAST` in `src/lib/theme.ts` + `src/lib/theme.test.ts`.

### Verified palette tokens (`src/app/globals.css`)

#### Default themes (`Light` and `Dark`)

| Token | Light (`html[data-theme='light']` / `:root`) | Dark (`html[data-theme='dark']` / `@media dark :root`) | Role |
| --- | --- | --- | --- |
| `--canvas` | `#eef2f7` | `#0e1410` | Page background |
| `--surface` | `rgba(247, 249, 252, 0.84)` | `rgba(20, 28, 23, 0.86)` | Translucent glass panels |
| `--surface-1` | `#f7f9fc` | `#141c17` | Container wells & recessed tracks |
| `--surface-strong` / `--surface-2` | `#ffffff` | `#1a241e` | Cards, Deal cards, active pills, elevated panels |
| `--surface-3` | `#e6ecf5` | `#233028` | Deeper inset wells & hover fills |
| `--bg-accent` | `#e5ebf4` | `#222e27` | Tinted hover/secondary surface |
| `--line` | `rgba(54, 68, 94, 0.16)` | `rgba(214, 230, 218, 0.14)` | Hairline borders |
| `--text` | `#182030` | `#f1f4ed` | Primary text |
| `--muted` | `#556073` | `#a6b0a6` | Secondary text & dates |
| `--brand` | `#566797` *(note 1)* | `#e3a45d` | Primary buttons, Goal hits, focus ring, selected states |
| `--brand-soft` | `#e6ebf6` | `#33281c` | Active chip/pill tint |
| `--accent` / `--accent-soft` | `#556696` / `#e6ebf6` | `#d69553` / `#33281c` | Brand mark & secondary accent |
| `--success` / `--success-soft` | `#1f6b45` / `#e6f4ec` | `#8fcea8` / `#1c3527` | Below goal, real discount, good drops |
| `--danger` / `--danger-soft` | `#b42318` / `#fdecea` | `#ef9a8d` / `#3b211d` | Errors, destructive actions |
| `--warn` / `--warn-soft` | `#8a5607` / `#fcf1dc` | `#e3bd72` / `#352d1a` | Fake discount / usual-price rise / warnings |
| `--info` / `--info-soft` | `#1f5278` / `#e7f1f8` | `#8bc1ad` / `#192d26` | Neutral informational badges |
| `--blocked` / `--blocked-soft` | `#634b7d` / `#f1ecf7` | `#c4ab91` / `#302820` | Blocked / limited shop checks |
| `--stock` / `--stock-soft` | `#6b5a1f` / `#f5f0dd` | `#dfc47f` / `#332d1d` | Out-of-stock / stock notices |

> **Notes verified from `src/app/globals.css`:**
> 1. Earlier docs (`AGENTS.md`, `VISUAL-DESIGN-SYSTEM.md`) cited `#6677a8` for Light `--brand`; the actual shipped value in `globals.css` (and `BASE_CONTRAST`) is `#566797` so white button text clears WCAG AA (`>= 4.5:1`).
> 2. `:root` (`Auto` light) and `@media (prefers-color-scheme: dark) { :root }` (`Auto` dark) are unified 1:1 with explicit `html[data-theme='light']` and `html[data-theme='dark']`. Default themes (`html:not([data-palette])`) use a 3-tier surface hierarchy — atmospheric `--canvas` with soft daylight/forest-amber radial glow and whisper-fine micro-grain, `--surface-1` container wells with top sheen and recessed segmented tracks, and crisp elevated `--surface-2` cards, uniform Deal cards, inactive filter chips, and active/count pills — without touching the 4 opt-in palettes (`Pop`, `Paper`, `Console`, `Bento`).

#### Opt-in palettes (`Pop`, `Paper`, `Console`, `Bento`)

| Token | Pop (`light`) | Paper (`light`) | Console (`dark`) | Bento (`light`) |
| --- | --- | --- | --- | --- |
| `--canvas` | `#fffdf5` | `#f1ece0` | `#000000` | `#fbf8f3` |
| `--surface-1` / `--surface-2` | `#ffffff` / `#ffffff` | `#f5f0e4` / `#faf6ec` | `#050805` / `#050805` | `#ffffff` / `#ffffff` |
| `--bg-accent` / `--surface-3` | `#f4f0de` / `#f6f2df` | `#e5decb` | `#0c170f` | `#f1ece3` |
| `--text` | `#111111` | `#1c1a17` | `#d6ffd9` | `#1b1b2f` |
| `--muted` | `#4d4d4d` | `#524c42` | `#7ec489` | `#4a4866` |
| `--line` | `#111111` | `#857c6c` | `#14331f` (`--console-ui-line: #2b6e42`) | `rgba(27, 27, 47, 0.14)` |
| `--brand` | `#1f4fff` (`--pop-yellow: #ffd400` on primary buttons, `#111111` ink) | `#8a1c1c` (`#ffffff` ink) | `#39ff88` (`#021208` ink) | `#5b3df5` (`#ffffff` ink) |
| `--brand-soft` | `#fff2a6` | `#f5e2de` | `#0a2614` | `#ede9ff` |
| `--accent` / `--accent-soft` | `#c4006b` / `#fde6f2` | `#24435c` / `#e4ecf2` | `#ffc34d` / `#261d06` | `#b5226a` / `#fce6f1` |
| `--success` / `--success-soft` | `#0d6b3d` / `#e0f7eb` | `#1f5c3a` / `#e3efe6` | `#39ff88` / `#0a2614` | `#116641` / `#d8f5e6` |
| `--danger` / `--danger-soft` | `#b81d18` / `#ffe6e5` | `#8a1c1c` / `#f5e2de` | `#ff5d5d` / `#2b0c0c` | `#b81f38` / `#ffe2e7` |
| `--warn` / `--warn-soft` | `#7d4d00` / `#fff2cc` | `#754708` / `#f4e9cf` | `#ffc34d` / `#261d06` | `#7c4900` / `#fff0c4` |
| `--info` / `--info-soft` | `#14499e` / `#e5efff` | `#24435c` / `#e4ecf2` | `#5ce1ff` / `#09222b` | `#185094` / `#d9ecff` |
| `--blocked` / `--blocked-soft` | `#5d348a` / `#f1e6ff` | `#593e69` / `#ede5f2` | `#cfa3ff` / `#1f1130` | `#5b338a` / `#ede4ff` |
| `--stock` / `--stock-soft` | `#695200` / `#f7f0cc` | `#614f14` / `#efe8ce` | `#e8d468` / `#24210b` | `#664f06` / `#f7eec9` |
| `--radius-lg` / `-md` / `-sm` | `6px` / `4px` / `4px` | `2px` / `1px` / `0px` | `0px` / `0px` / `0px` | `28px` / `20px` / `14px` |
| Extra accents & textures | `public/themes/pop/dots.svg` mask; `4px 4px 0 #111111` shadow | `public/themes/paper/grain.svg` mask; zero shadows | CRT scanline CSS overlay (off under reduced motion / high contrast) | `--bento-mint` `#d8f5e6`, `--bento-peach` `#ffe3d1`, `--bento-sky` `#d9ecff`, `--bento-butter` `#fff2bf`, `--bento-lilac` `#e6defd` |

**Theme layout behaviour (CSS only, DOM order preserved):**
- **Pop:** `2px` ink borders, hard offset shadows, yellow primary buttons, `2×2` poster shortcut tiles on desktop, bold outlined selected pills, 2-line product name clamp on mobile.
- **Paper:** Serif headings/names/prices, zero shadows, hairline ledger rules with dotted name-to-price leaders, centred desktop masthead, multi-column newspaper Deals on wide screens.
- **Console:** Compact `13px` monospace everywhere (`>= 12px` floor), zebra table rows, sticky right-aligned green price column, single-row ticker summary strip, `[ NAV ]` bracketed links.
- **Bento:** Chunky rounded display headings/prices, pill controls, pastel summary/dashboard tiles, floating pill top bar and mobile dock. *(See Section 6 for the Deals tile colour cleanup.)*

---

## 3. Typography, spacing, surfaces & focus

### Typography
- **Default font (`Light`, `Dark`, `Pop`):** `Figtree` (`next/font/google`, CSS variable `--font-sans`) with `'Segoe UI', sans-serif` fallback.
- **Paper:** System serif stack (`Georgia, 'Iowan Old Style', 'Times New Roman', serif`) for headings, product names, and prices; sans for compact UI metadata.
- **Console:** System monospace (`ui-monospace, 'SF Mono', Menlo, Consolas, monospace`) at `13px` body (`>= 12px` minimum for all labels).
- **Bento:** Rounded display stack (`ui-rounded, 'SF Pro Rounded', 'Nunito', system-ui, sans-serif`) for headings, product names, and large prices.
- **Numerals:** Always use `font-variant-numeric: tabular-nums` on prices, counts, dates, and comparisons so columns align cleanly.
- **Type scale (`globals.css`):** `--fs-xs: 12px` (`1.35`), `--fs-sm: 13px` (`1.4`), `--fs-base: 15px` (`1.5`), `--fs-md: 17px` (`1.35`), `--fs-lg: 20px` (`1.25`), `--fs-xl: 28px` (`1.15`), `--fs-hero: clamp(36px, 5vw, 60px)` (`1.04`).

### Spacing, widths, radii & surfaces
- **4 px spacing scale:** `--space-1` (4 px) through `--space-8` (48 px).
- **Page widths:** `--page-max: 780px` up to 960 px, `--page-max-wide: 1180px` at `>= 960px`, expanding to `1340px` at `>= 1280px`.
- **Default radii:** `--radius-sm: 8px`, `--radius-md: 12px`, `--radius-lg: 18px`, `999px` for pills.
- **Surfaces & elevation:** `--surface-1` (page panels), `--surface-2` (cards & inputs), `--surface-3` (hover/raised), with `--shadow-1` resting and `--shadow-2` hover/popover. Glass surfaces always provide an opaque fallback and a hairline border.
- **Focus rings:** Every interactive element uses `:focus-visible { outline: none; box-shadow: var(--ring); }` (or an inset ring inside `overflow: hidden` boxes). Never remove focus styling without a visible replacement.
- **Iconography:** Standard UI icons use `lucide-react` (16 px inline/compact, 18 px buttons/nav, 20–22 px icon-only controls, 1.8–2 px stroke). The sole custom UI mark is the **Drop Tag** SVG in `src/components/BrandMark.tsx`.

---

## 4. Site icon & brand mark (Drop Tag)

PriceTracker replaced its old dark-green upward stock-chart icon with the **Drop Tag**: an upright chamfered retail price tag with a punch-hole eyelet at top and a bold **downward arrow** inside — unmistakably communicating "price dropped" rather than stock-market growth.

- **Palette:** Slate-blue `#566797` rounded tile, `#ffffff` tag, `#437560` eucalyptus-green downward arrow.
- **Files:**
  - `src/app/icon.svg` and `public/favicon.svg` (32×32 vector SVG, `rx="7"`).
  - `public/icon-192.png`, `public/icon-512.png`, `public/icon-maskable-512.png` (edge-to-edge `rx="0"` keeping tag inside the 80% safe zone), `public/apple-touch-icon.png`.
  - `extension/icons/icon-{16,32,48,128}.png` — generated from `public/icon-512.png` by `scripts/build-extension.mjs`.
- **Top-bar brand mark (`src/components/BrandMark.tsx`):** Inline `24×24` SVG using `stroke="currentColor"` (`strokeWidth={2}` matching Lucide) so it adapts to every theme automatically.
- **Easter egg (`src/components/BrandLogo.tsx`):** Tapping the top-bar logo 3 times within 1.5 s hops `/illustrations/kangaroo.svg` across the bottom of the screen (disabled under `prefers-reduced-motion: reduce`).

---

## 5. Card, grid & image rules

### Product card structure & states
- **Reading order:** Product thumbnail (fixed box) → product name → cheapest fresh price (or state) → shop name + checked/last-seen date → Goal (once) → Edit button.
- **Aligned price column:** Cards share a consistent price column (`12.5rem` at card width `>= 560px`; right-aligned block on narrower cards; compact left-aligned mobile layout). Never truncate shop names or dates with an ellipsis.
- **One state at a time:**

| Situation | Card copy |
| --- | --- |
| Fresh price (within 7 days) | Price, shop, and `Checked <date>` |
| Only stale prices (> 7 days old) | Newest last price (muted), shop, and `Last seen <date>` |
| Paused shop (e.g. Woolworths / Big W outage) | Last saved price (muted) + `Last price before the outage` + `InfoTip` |
| Every shop out of stock | **Unavailable** |
| Check queued, no price yet | **Checking soon** |
| Check running, no price yet | **Checking…** |
| No price and nothing queued | **No price yet** |
| Shop without a dedicated crawler | **Not checked here** + link to shop |

- Fresh prices always beat stale prices for the card headline and **Cheapest**. If only stale prices exist, the newest one leads.

### Grid, height & control hygiene (shipped #135, #139, #141)
- **Equal card heights per row:** `.product-grid` uses `align-items: stretch` so sibling cards in the same row share one height whether or not a card has a Goal line.
- **No redundant control rows:** Never add a second action row that bloats card height. For example, in **Picked for you** (`PicksForYouClient.tsx`), **Not interested** sits in the card's bottom row alongside the shop logos, and dismissing a card swaps that slot into an **in-place Undo strip** instead of adding banners or extra rows.
- **Fixed thumbnail box (`ProductThumb.tsx`):** Product thumbnails occupy a fixed box (`76×76` desktop, `64×64` phone) showing the shop-logo placeholder (`ProductPlaceholder`) while loading so text never shifts left/right. Cached thumbnails that finish before hydration are detected on mount so photos never vanish after reload. Unreachable hosts (`woolworths.media`, `woolworths.com.au`, `bigw.com.au`) fall back to another shop link's loadable image before falling back to the shop logo.
- **Whole-image framing (`object-fit: contain` + matching pad):** Product and deal photos must be shown **whole**, never cropping off product labels or top/bottom edges:
  - Product thumbnails use `object-fit: contain` inside a matching pad.
  - **Bento Deals** wide image banner (`.deal-thumb`, `140px` tall) uses `grid-template-rows: minmax(0, 1fr)` with `object-fit: contain` on a crisp `#ffffff` framed background so square OzBargain thumbnails fit completely with balanced white side margins.
- **Phone tap safety (`<= 720px`):** Keep touch targets `>= 44×44 px`, avoid mis-tappable action buttons in the top-right corner of cards/sections (put Edit at bottom-left, pin/track actions left or bottom-left), and allow tapping anywhere on a product card to expand/collapse it.

---

## 6. Deals store styling

### Current code audit (`DealsBoard.tsx` & `src/app/globals.css`)
- `/deals` has three tabs: **Shops we check** (offline AU stores: Coles, Woolworths, Kmart, Target, Big W, Toymate, Bunnings, Chemist Warehouse, JB Hi-Fi), **Online shopping** (Amazon AU, eBay, Temu, AliExpress, Kogan), and **Eat** (fast-food deals + Perth map).
- In **Light, Dark, Pop, Paper, and Console**, `.deal-card` does not colour cards by store (`DealsBoard.tsx` does not attach `data-shop` to `.deal-card`).
- In **Bento**, however, `html[data-palette='bento'] .deal-card:nth-child(5n + 1..5)` (`globals.css` lines 14967–14985) assigned five rotating pastel backgrounds (`--bento-mint`, `--bento-peach`, `--bento-sky`, `--bento-butter`, `--bento-lilac`) across the Deals grid. **Fixed (PRO-30):** every Bento deal card now uses the single `var(--surface-1)` card colour; the pastel rotation stays on the summary tiles, and the Bento Tracking list product cards still cycle five pastels (`nth-child(5n + …)`) — **owner decision pending** on whether they should also use one colour. Console keeps its subtle two-shade zebra striping (near-black greens, not per store).
- Separately, `globals.css` (lines 5248–5348) defines 22 per-store accent variables (`--shop-coles`, `--shop-woolworths`, `--shop-kmart`, `--shop-bunnings`, etc.) applied via `[data-shop='...']` on product-card 6 px shop dots, logo placeholders, and active `/today` pills.

### Design rule (14 Dec 2026)
- **Unified styling on Deals — no per-store card background colours.** With 9+ offline stores (Coles, Woolworths, Kmart, Target, Big W, Toymate, Toyworld, Bunnings, Chemist Warehouse, JB Hi-Fi…) and growing, assigning different background colours per store (or rotating multi-colour Bento fills across a mixed-store feed) adds clutter and is impossible to memorise.
- **How to distinguish stores:** Show the store's **logo (`RetailerLogo`) and small store name label** on a calm, uniform card surface (matching the active theme's card background).
- **Reserve colour for meaning:** Keep subtle accent borders/badges strictly for shopper state (`On your list`, `New for you`, `Save X%`, `Ends soon`), never store identity backgrounds.

---

## 7. Density & readability

The **Tracking list (`/`)** and **Deals (`/deals`)** are daily scanning surfaces:

- **Aim for organized, comfortable density:** Show enough products/deals per screen that shoppers can scan and compare without endless scrolling, while keeping whitespace, borders, and alignment calm enough for low eye fatigue.
- **Avoid extremes:** Neither sparse oversized cards that show only 1–2 items per phone screen, nor cramped spreadsheet walls trying to pack 100 items onto one screen.
- **Maintain consistency:** Equal card heights per row, steady thumbnail boxes, tabular prices, 2-line clamped titles on mobile (expandable for full name), and zero redundant control rows.
- **Deal titles:** long OzBargain deal titles clamp at **3 lines** (`.deal-title`, full title on hover), not 2, so the price and shop name in the title stay visible (PRO-30, 14 Dec 2026).
- **Mobile category headers** stay on one line; the product count must not wrap onto a second line (PRO-33).

---

## 8. Charts & motion

### Charts (`PriceChart.tsx`)
- Always wrap charts in outer `.pc-plot` (`max-width: 720px`) and inner `.pc-canvas` with `aspect-ratio: 560 / 160`.
- **Never** use `preserveAspectRatio="none"` on chart SVGs.

### Motion
- **No `framer-motion`** (removed in PR #128 to keep phone JS lean). Use lightweight CSS transitions on `transform` and `opacity` only (zero layout shift) plus tiny focused JS helpers (`src/lib/motion.ts`).
- **Always respect `prefers-reduced-motion: reduce`** (both CSS media queries and JS `matchMedia` checks).
- **Signature micro-interactions (each plays once, off under reduced motion):**
  - Summary tile number count-up (~600 ms, `CountUp.tsx`, reserved `ch` width + tabular figures).
  - First-open chart draw-in (left-to-right clip transform; does not replay on hover/range change).
  - Below-goal sparkle burst (at most 3 per page load, remembered in `sessionStorage`).
  - Desktop card-to-detail-panel photo morph via View Transitions (one card at a time).
  - 3-tap logo kangaroo easter egg.
- Dialogs use native `<dialog>` with `showModal()` so Escape, focus return, backdrop, and scroll containment come from the browser.

---

## 9. Pip the quokka mascot

### Character bible & Western Australian cast

- **Pip — Western Australian quokka (*Setonix brachyurus*), main mascot:**
  - **Backstory:** A young quokka who took the ferry from **Rottnest Island (Wadjemup)** to **Perth** to work hard and build a practical life on the mainland. Cares about genuine value for money, saves patiently for good groceries and treats, and keeps a small jar of **Rottnest Island Daisies** (*Trachymene coerulea* — a quiet, understated pale misty-blue WA coastal wildflower that naturally harmonises with `#566797` slate-blue and `#437560` eucalyptus-green; never flashy tourist blooms).
  - **Locked proportions & face:** `1.6` heads tall (head ~48%, torso ~42%, feet ~10%), two short rounded semi-circular ears at 10-and-2 o'clock, short plump paws, sturdy feet, short stubby side tail, wide-set dark-espresso dot eyes (`#2b2420`), tiny rounded triangular nose, calm closed-mouth `"w"` quokka smile, faint peach cheek ovals.
  - **Signature props:** Slate-blue knit scarf (`#566797`), chamfered **Drop Tag** (matching the site icon) with eyelet and downward arrow, and an occasional tiny sprig of pale-blue Rottnest Island Daisy.
- **Sidekick friends (low-density / empty / story / onboarding scenes only — never inside product or deal cards):**
  - **Kip — Perth Twenty-Eight Parrot (*Barnardius zonarius*):** Sharp-eyed neighbourhood bargain scout in muted eucalyptus-green (`#437560`), warm amber-yellow collar (`#e3a45d`), and slate-blue cheek/wing accents (`#566797`). Spots genuine specials and new finds (Deals footer, Follow a series, discovery empty states).
  - **Bob — WA Bobtail / Shingleback Skink (*Tiliqua rugosa*):** Slow, calm, wise Perth backyard lizard with rounded pine-cone scales and a gentle half-smile. Never buys at full price — represents patience, "Wait for a sale", Sale Calendar, and paused-shop calm.
- **Strict cleanliness:** Zero embedded text, letters, numbers, dollar signs, or floor cast shadows in any character or UI spot asset. See [`ASSET-ROADMAP.md`](ASSET-ROADMAP.md) for the multi-cycle generation schedule.

### Theme outfits (Phase 1 — `public/mascot/{theme}.webp`)

| Theme | Outfit & rendering style |
| --- | --- |
| `light` | Slate-blue knit scarf (`#566797`), white Drop Tag with eucalyptus-green arrow; clean flat-vector storybook style |
| `dark` | Deep forest hoodie (`#19221d`) with amber drawstring, glowing amber Drop Tag with mint arrow, warm rim light |
| `pop` | Royal-blue & yellow cap, retro sunglasses pushed up on forehead (eyes visible), yellow tag with magenta arrow, thick `#111111` comic ink & halftone |
| `paper` | Tailored navy waistcoat, half-moon spectacles, pencil behind ear, cream tag with oxblood arrow; pen-and-ink woodcut hatching |
| `console` | Wireframe terminal headset, phosphor-green (`#39ff88`) vector linework on black with amber arrow |
| `bento` | Violet beanie, lilac cardigan with peach pocket, puffy mint Drop Tag with violet arrow; soft rounded stationery sticker style |

*(Note: `Auto`/`system` resolves to `light` or `dark` via CSS; no duplicate `system` asset.)*

### Decoration frequency rule (updated 14 Dec 2026)

- **High-frequency pages (Tracking list `/`, Deals `/deals`):**
  - Priority #1 is efficient, readable, well-organized information density.
  - **Never** put Pip inside product cards, Picked for you cards, or deal cards.
  - Decoration is **not banned**: small, unobtrusive Pip spots are welcome where they stay out of the scanning flow — such as a **scroll-away header area**, **page footer**, or **dropdown menus** (e.g. theme picker or account menu).
- **Low-frequency & onboarding pages (Home landing, Login/Register, Guide `/about`, Install `/install`, 404, empty states):**
  - Richer, playful Pip illustrations are welcome and encouraged to give first-time and occasional screens personality.
- **Guest landing kangaroo:** The existing CC BY 4.0 kangaroo aisle animation (`GuestLanding.tsx`) and the 3-tap logo kangaroo easter egg stay as they are unless the owner decides to swap the landing hero later.

### Facing rule & generation pipeline (mandatory — 14 Dec 2026)

1. **Always face the content:** Pip must face toward the heading, copy, or UI element it accompanies or points at (for example, a Pip sitting on the right of a heading should face **left** toward the heading; a Pip on the left should face **right**).
2. **Never mirror-flip existing art:** Do **not** apply `transform: scaleX(-1)` or horizontally flip a generated PNG/WebP to change direction. Flipping breaks left/right-hand prop logic (e.g. pointer stick, clipboard, checklist, phone, scarf drape, pencil behind ear). Always **regenerate** proper left-facing and right-facing poses from the reference sheet.
3. **Reference sheet & hub-and-spoke consistency:**
   - The canonical multi-pose base sheet (6 empty-paw poses: front standing, side profile, walking, pointing/teaching, sitting, curious lean-in) lives in the repo at **`docs/media/pip-pose-sheet.webp`** (right-facing set).
   - The matching **left-facing** base sheet (front standing, side profile facing left, walking left, pointing left, sitting facing left, curious lean-in looking left) is **`docs/media/pip-pose-sheet-left.webp`**. Pick the sheet whose direction matches where Pip will sit, and pass it with the masters as references.
   - Generate every new scene hub-and-spoke from the Phase 1 master (`01-master-light-3q.png` + `02-turnaround.png`, kept in the local art-pipeline notes outside the repo) **plus** `docs/media/pip-pose-sheet.webp` — never chain one generated scene into the next.
   - Generate on a flat solid background (never request fake "transparent PNG"), remove background cleanly with zero edge fringe, export as transparent WebP (`@2x`, explicit `width`/`height` for `CLS = 0`, `loading="lazy"` below the fold, `alt=""` + `aria-hidden="true"`).
   - Dark & Console themes apply a subtle warm `drop-shadow(0 0 10px rgba(245, 236, 222, 0.16))` to light-theme `.pip-art` scenes so outlines stay crisp against dark canvases.

### Where Pip appears today (after the PRO-30 facing pass)

| Asset (`public/mascot/`) | Component | Where rendered | Facing | Display height (desktop / phone) |
| --- | --- | --- | --- | --- |
| `light.webp`, `dark.webp`, `pop.webp`, `paper.webp`, `console.webp`, `bento.webp` | `Mascot.tsx` (CSS `.mascot`, fetches active theme only) | Login & Register (`AuthPanel.tsx`), Guide hero (`/about`) | Front-facing, on the right of the title: fine | 112 px / 64–72 px |
| `install-phone.webp` (seated, holding a phone) | `PipArt.tsx` | Install hero (`/install`), right of the title | Faces left toward the title; replaces the theme Pip there | 112 px / 72 px |
| `empty-tracked.webp` | `Mascot.tsx` (`variant="empty"`) | Empty Tracking list (`DashboardWorkspace.tsx`) | Front-facing, centred above the text: fine | 124 px |
| `guide-step-1-left.webp` (pointer + clipboard) | `PipArt.tsx` | Guide (`/about`) → **Get started** | Left, pointer aimed at the heading | 84 px / 64 px |
| `guide-step-2-left.webp` (bullseye Goal) | `PipArt.tsx` | Guide (`/about`) → **Set a Goal** | Left, pointing at the target on its left | 84 px / 64 px |
| `guide-step-3-left.webp` (magnifying glass + chart) | `PipArt.tsx` | Guide (`/about`) → **Read the price chart** | Left, looking at the chart on its left | 84 px / 64 px |
| `guide-step-4-left.webp` (walking with phone) | `PipArt.tsx` | Guide (`/about`) → **Add straight from a shop** | Left, phone held up on the left | 84 px / 64 px |
| `scene-404.webp` (lost with trail map) | `PipArt.tsx` | 404 page (`src/app/not-found.tsx`) | Front-facing, centred above the text: fine | 168 px / 136 px |
| `empty-compare.webp` (balance scale) | `PipArt.tsx` | Empty Compare state (`src/app/(app)/compare/page.tsx`) | Front-facing, centred above the text: fine | 124 px / 104 px |
| `pip-peek.webp` (head and shoulders) | plain `<img class="pip-peek">` | Deals page footer above the OzBargain credit line; account menu next to the signed-in name | Front-facing, tiny (28–34 px) | 28 px / 34 px |

**Caveat (15 Dec 2026):** the left-facing Guide art still looks mostly front-on; it needs a redraw with a clearer gaze toward the left.

The right-facing `guide-step-1..4.webp` files are kept for any future spot where Pip sits to the **left** of its content.


---

## 10. Rendering resilience & rejected patterns

- **Inline critical fallback CSS:** `src/app/layout.tsx` includes a minimal `<style>` fallback constraining layout widths, decorative SVGs, and `.product-thumb` dimensions so pages stay readable even if the main CSS asset fails.
- **Plain `<img>` for retailer photos:** Product images come from arbitrary Australian shop domains; plain `<img>` via `/api/thumb` (and future Supabase Storage cache) avoids brittle `next/image` host allowlists.
- **Rejected UI patterns (do not reintroduce):**
  - Truncating shop names to narrow pixel widths or hiding them on phones.
  - Using **Checking soon** as a fallback whenever a date is missing.
  - Showing someone's real private list on the public home page.
  - Adding Unsplash stock photography as product placeholders (use the shop logo or neutral package icon).
  - Adding a standalone shopping-list modal (removed after PRs #35–#38; **At a shop** `/today` and **Plan my trip** inside `/compare` cover in-store needs better).
  - Per-store card background colours on Deals.
