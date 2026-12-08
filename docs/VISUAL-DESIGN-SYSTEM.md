# PriceTracker visual design system

Status: active source of truth  
Last updated: 2026-12-08

## 1. Product character

PriceTracker should feel calm, dependable and quietly premium: the clarity of
Linear with the material restraint of Apple. It is a utility first, so decoration
must support scanning prices and status rather than compete with them.

Principles:

- Calm over loud: cool neutrals, muted sage and blue, no neon gradients.
- Layered over flat: translucent surfaces, hairline borders and soft shadows.
- Useful motion only: motion explains hierarchy, state and spatial change.
- Data first: product, current price and retailer remain the strongest hierarchy.
- Familiar controls: every action has a Lucide icon and a readable label or tooltip.

## 2. Colour tokens

Use semantic CSS variables rather than literal colours inside components.

### Visual tokens

Defined at the top of `src/app/globals.css` across `:root`, `@media (prefers-color-scheme: dark)`, `html[data-theme='light']` and `html[data-theme='dark']`:

- **Type scale & line-heights** (minimum body/label text size `12px`):
  - `--fs-xs: 12px` (`--lh-xs: 1.35`)
  - `--fs-sm: 13px` (`--lh-sm: 1.4`)
  - `--fs-base: 15px` (`--lh-base: 1.5`)
  - `--fs-md: 17px` (`--lh-md: 1.35`)
  - `--fs-lg: 20px` (`--lh-lg: 1.25`)
  - `--fs-xl: 28px` (`--lh-xl: 1.15`)
  - `--fs-hero: clamp(36px, 5vw, 60px)` (`--lh-hero: 1.04`)
- **Spacing scale:** `--space-1` through `--space-8` (`4, 8, 12, 16, 20, 24, 32, 48px`).
- **Radii:** `--radius-sm: 8px` (chips, thumbnails, inner controls), `--radius-md: 12px` (buttons, inputs, cards), `--radius-lg: 18px` (panels, sections, dialogs).
- **Surfaces:** `--surface-1` (page panels), `--surface-2` (cards and inputs), `--surface-3` (raised and hover states), derived from the theme canvas and surface colours.
- **Shadows:** `--shadow-1` (resting subtle hairline and soft elevation) and `--shadow-2` (hover and popovers).
- **Focus ring:** `--ring` (`2px` offset + `2px` accent ring via `color-mix` using `--brand`: light `#6677a8`, dark `#e3a45d`).

Card and focus rules:

- **Cards:** uniform `1px solid var(--line)` border (no heavy coloured left border); shop colour appears as a 6px circular dot beside the shop name. Inner padding is `--space-4` (`16px`), list gaps are `--space-3` (`12px`), and prices use `tabular-nums`. Hover applies `var(--shadow-2)` and `translateY(-1px)` using `transform`/`opacity`/`box-shadow` transitions only (disabled under `prefers-reduced-motion`).
- **Restrained colour:** `--brand` is reserved for primary actions, prices that hit Goal, focus rings, and selected states. Neutral surfaces and text are used elsewhere; below-goal/drop greens (`--success`) and usual-price rise ambers (`--warn`) remain semantic.
- **Focus:** every interactive element (`a`, `button`, `input`, `select`, `textarea`, `[role='option']`, `summary`, `.chip`) uses `:focus-visible { outline: none; box-shadow: var(--ring); }` (or an inset ring inside `overflow: hidden` containers so focus is never clipped). Focus styling is never removed without a visible replacement.

| Token | Light role | Dark role |
| --- | --- | --- |
| `--canvas` | cool off-white page | deep blue-charcoal |
| `--surface` | translucent white | translucent slate |
| `--surface-strong` | opaque raised surface | opaque raised slate |
| `--text` | near-black blue | soft white |
| `--muted` | slate grey | blue-grey |
| `--line` | low-contrast blue-grey | translucent white |
| `--brand` | desaturated indigo | soft periwinkle |
| `--success` | muted emerald | mint |
| `--warning` | muted amber | sand |
| `--danger` | muted rose | coral |

Category colours may use sage, sky, lilac, sand, rose and teal, but only as a
6–12% tint. Body copy must meet WCAG AA contrast. Price and state must never rely
on colour alone.

## 3. Typography

- Primary: Figtree, with system sans-serif fallback.
- Display: 32–48 px, 700–760 weight, tight tracking.
- Page title: 24–32 px, 700 weight.
- Card title: 15–17 px, 650–700 weight.
- Body: 14–15 px, 1.5 line height.
- Meta and labels: 11–13 px, 600 weight where useful.
- Use tabular numerals for all prices and counts.

## 4. Spacing and layout

Use a 4 px base grid. Preferred gaps: 8, 12, 16, 24 and 32 px.

- Main content width: 1180 px.
- Page gutters: 16 px mobile, 24 px tablet, 32 px desktop.
- Cards: 16–20 px inner padding.
- Radius: 14 px controls, 18–22 px cards, full radius for pills.
- Desktop may use two columns; mobile always preserves one clear reading column.

## 5. Surfaces

Glass surfaces use translucent colour plus `backdrop-filter: blur(18px)`. Always
include an opaque fallback colour and a subtle border.

Default card shadow:

`0 1px 2px rgba(15, 23, 42, .04), 0 12px 35px rgba(15, 23, 42, .07)`

Hovered card shadow:

`0 18px 45px rgba(15, 23, 42, .12)`

Avoid strong black shadows, thick borders and nested glass on every child.

## 6. Imagery and illustration

- Real product images remain the first choice because they identify tracked items.
- If a product has no image, show a curated Unsplash photograph selected from its
  category theme. Use fixed `images.unsplash.com` URLs, not random endpoints, so
  cards do not visually change between loads.
- Photographs use a gentle overlay and `object-fit: cover`; retailer/product assets
  that need legibility use `object-fit: contain` on a light pad.
- Background decoration and empty states use original inline SVG geometry. SVGs
  are decorative (`aria-hidden`) unless they communicate state.
- Page ambience uses broad translucent glows and flowing curves. Avoid fine dot
  grids, isolated grey specks and small floating blocks, especially on mobile,
  because they can resemble screen dirt or rendering artefacts.
- Never leave a large empty panel with text alone.

## 7. Iconography

Use `lucide-react` only. Standard sizes:

- 16 px inline and compact controls
- 18 px standard buttons and navigation
- 20–22 px icon-only controls
- 24–32 px feature or empty-state illustrations

Icons use a 1.8–2 px stroke. Icon-only buttons require `aria-label` and `title`.

## 8. Motion

Use Framer Motion for orchestrated mounting and expanding; use CSS transitions for
simple hover, focus and press feedback.

- List entrance: 280–420 ms fade + 10–16 px rise, stagger 45–65 ms.
- Card hover: translateY(-3 px), optional scale up to 1.008.
- Button press: scale(0.97).
- Panels: 180–240 ms fade + 6 px rise.
- Skeleton shimmer: 1.6 s, low contrast.
- Respect `prefers-reduced-motion`; remove transforms and nonessential animation.
- Do not animate live price changes in a way that delays reading.

## 9. Core component rules

- Top bar: sticky glass surface, logo, labelled navigation, theme toggle,
  notifications and refresh.
- Home overview: compact status bar rather than a marketing hero. Product and
  retailer totals are supporting metadata, never standalone statistic cards.
- Target-price matches are the only highlighted home metric and must be
  interactive, opening a concise ready-to-buy list with current price, target,
  retailer and shop link.
- Reserve a compact account/notification slot for future profile, email and push
  preferences without allowing an unavailable feature to dominate the page.
- Category panel: tinted glass, category icon, count and deal status, clear expand
  affordance.
- Product card: image, name, target state, strongest current price and shop, with
  detail rows revealed progressively.
- Forms: grouped fields, persistent labels, icon-led actions and visible focus ring.
- Empty state: useful next action plus custom SVG illustration.
- Loading: page/card-shaped skeletons rather than a centered spinner.

## 10. Theme and accessibility

The theme control in the top bar opens a popover menu (`role="menu"` with
`role="menuitemradio"` options) that persists the chosen theme under
`pricetracker.theme`. When no choice exists, follow the operating system
(`Auto`). Set `color-scheme` and `<meta name="color-scheme">` to keep native
controls consistent, and sync `<meta name="theme-color">` to `--canvas` while
an opt-in palette is active.

### Opt-in themes

**Approved defaults rule:** `Auto` (`system`), `Light` (`light`), and `Dark`
(`dark`) are the approved default looks and must remain pixel-identical. New
opt-in themes only activate when `html[data-palette='<id>']` is present and
never alter the default themes.

**Base + palette mechanism:**

- `src/lib/theme.ts` defines `THEMES` (`system`, `light`, `dark`, `pop`,
  `paper`, `console`, `bento`) plus `parseTheme`, `baseOf`, and `paletteOf`.
  Unknown or legacy saved values (`explore`, `reef`, `dusk`) fall back to
  `system`.
- Selecting an opt-in theme sets `data-theme` to its base mode (`light` or
  `dark`) and sets `data-palette` to the palette ID. Selecting `Auto`, `Light`,
  or `Dark` removes `data-palette`.
- The inline script in `src/lib/themePreference.ts` (rendered by
  `src/app/layout.tsx`) applies the same attributes before first paint so saved
  palettes do not flash.
- All palette tokens and CSS-only layout overrides live in the `Opt-in themes`
  section of `src/app/globals.css`, using
  `html[data-palette='<id>'][data-theme]` selectors so they cleanly override
  base mode rules without modifying them.
- All foreground/background pairs are checked against WCAG AA (`>= 4.5:1` for
  normal text, `>= 3.0:1` for UI borders/rules) in `src/lib/theme.test.ts` via
  `PALETTE_CONTRAST`.
- Desktop-only decorative layers load purely via CSS inside
  `@media (min-width: 960px)`. Small textures (`public/themes/pop/dots.svg`,
  `public/themes/paper/grain.svg`) are hand-written SVGs under `2 KB`, tinted
  through CSS `mask-image` and theme variables.

**Theme concepts:**

- **Pop (`light`):** Bold graphic poster — crisp `2px` ink borders, hard offset
  shadows, electric yellow primary buttons, halftone dots, and outlined selected
  pills.
- **Paper (`light`):** Printed newspaper and ledger — system serif headings,
  product names and prices on warm newsprint with oxblood accents, hairline
  rules, zero shadows/rounding, and a centred desktop masthead.
- **Console (`dark`):** Trading terminal and spreadsheet — pure black canvas,
  phosphor green and amber accents, compact `13px` monospace everywhere, zebra
  table rows, sticky right-aligned price column, and bracketed command nav.
- **Bento (`light`):** Bright pastel tile mosaic — warm white canvas with
  rotating pastel tiles (`mint`, `peach`, `sky`, `butter`, `lilac`), electric
  violet brand, `28px` tile radii, `999px` pills, chunky rounded display type,
  and floating pill navigation.

**Palette tokens:**

| Token | Pop (`light`) | Paper (`light`) | Console (`dark`) | Bento (`light`) |
| --- | --- | --- | --- | --- |
| `--canvas` | `#fffdf5` | `#f1ece0` | `#000000` | `#fbf8f3` |
| `--surface-2` (`--surface-strong`) | `#ffffff` | `#faf6ec` | `#050805` | `#ffffff` |
| `--bg-accent` (`--surface-3`) | `#f4f0de` | `#e5decb` | `#0c170f` | `#f1ece3` |
| `--text` | `#111111` | `#1c1a17` | `#d6ffd9` | `#1b1b2f` |
| `--muted` | `#4d4d4d` | `#524c42` | `#7ec489` | `#4a4866` |
| `--line` | `#111111` | `#857c6c` | `#14331f` (`#2b6e42` UI controls) | `rgba(27, 27, 47, 0.14)` |
| `--brand` | `#1f4fff` (`--pop-yellow`: `#ffd400` on primary buttons) | `#8a1c1c` (`#ffffff` button ink) | `#39ff88` (`#021208` button ink) | `#5b3df5` (`#ffffff` button ink) |
| `--brand-soft` | `#fff2a6` | `#f5e2de` | `#0a2614` | `#ede9ff` |
| `--accent` | `#c4006b` | `#24435c` | `#ffc34d` | `#b5226a` |
| `--accent-soft` | `#fde6f2` | `#e4ecf2` | `#261d06` | `#fce6f1` |
| `--success` / `--success-soft` | `#0d6b3d` / `#e0f7eb` | `#1f5c3a` / `#e3efe6` | `#39ff88` / `#0a2614` | `#116641` / `#d8f5e6` |
| `--danger` / `--danger-soft` | `#b81d18` / `#ffe6e5` | `#8a1c1c` / `#f5e2de` | `#ff5d5d` / `#2b0c0c` | `#b81f38` / `#ffe2e7` |
| `--warn` / `--warn-soft` | `#7d4d00` / `#fff2cc` | `#754708` / `#f4e9cf` | `#ffc34d` / `#261d06` | `#7c4900` / `#fff0c4` |
| `--info` / `--info-soft` | `#14499e` / `#e5efff` | `#24435c` / `#e4ecf2` | `#5ce1ff` / `#09222b` | `#185094` / `#d9ecff` |
| `--blocked` / `--blocked-soft` | `#5d348a` / `#f1e6ff` | `#593e69` / `#ede5f2` | `#cfa3ff` / `#1f1130` | `#5b338a` / `#ede4ff` |
| `--stock` / `--stock-soft` | `#695200` / `#f7f0cc` | `#614f14` / `#efe8ce` | `#e8d468` / `#24210b` | `#664f06` / `#f7eec9` |
| `--radius-lg` / `--radius-md` / `--radius-sm` | `6px` / `4px` / `4px` | `2px` / `1px` / `0px` | `0px` / `0px` / `0px` | `28px` / `20px` / `14px` |
| Extra tiles / accents | `--pop-yellow: #ffd400` | `--paper-rule-soft: rgba(28, 26, 23, 0.24)` | `--console-ui-line: #2b6e42` | `--bento-mint: #d8f5e6`, `--bento-peach: #ffe3d1`, `--bento-sky: #d9ecff`, `--bento-butter: #fff2bf`, `--bento-lilac: #e6defd` |

**Layout and decorative differences (CSS only, DOM order preserved):**

- **Pop ("bold poster"):** Crisp `2px` `#111111` borders, hard offset shadows
  (`4px 4px 0 #111111`, shifting `translate(-2px, -2px)` on hover when motion is
  enabled), electric yellow `#ffd400` primary buttons with `#111111` text,
  halftone dot tile (`public/themes/pop/dots.svg`), `HomeShortcuts` with
  coloured block backgrounds that become `2×2` poster tiles on desktop
  (`>= 960px`), giant weight-900 overview numbers on desktop, uppercase section
  headings with yellow highlighter underlines, thick borders on Compare tables,
  a `2px` top border on the mobile bottom nav, selected pills/tabs/chips/nav
  items outlined with `2px solid var(--text)` plus a hard shadow (unselected
  items keep a `1px` outline), and 2-line product name clamping on mobile.
- **Paper ("printed newspaper / ledger"):** System serif stack (`Georgia`,
  `'Iowan Old Style'`, `'Times New Roman'`, `serif`) for headings, product names
  and prices with sans for small UI labels; subtle newsprint grain
  (`public/themes/paper/grain.svg`); zero shadows and `0–2px` corners; hairline
  rules instead of card boxes; double-rule small-caps section headers; product
  cards styled as single-column flat ledger rows with a dotted leader line
  between product name and price; landing hero with a double-rule frame and
  bordered "plate" around the kangaroo scene; centred desktop (`>= 960px`)
  masthead via CSS grid on `.topbar-inner` with nav links centred beneath; and
  Deals rendered as a multi-column newspaper list (`columns: 2` at `>= 960px`,
  `columns: 3` at `>= 1200px`) with column rules, collapsing to a single column
  on mobile.
- **Console ("trading terminal / spreadsheet"):** System monospace stack
  (`ui-monospace`, `'SF Mono'`, `Menlo`, `Consolas`, `monospace`) everywhere at
  compact `13px` body (`>= 12px` minimum for all labels); `0px` radii and zero
  shadows; faint CRT scanline overlay disabled under
  `prefers-reduced-motion: reduce` or `prefers-contrast: more`, plus a blinking
  block cursor after `main h1` only when motion is enabled; densest table-row
  product layout with uppercase column header bar (`ITEM / GOAL` / `PRICE`),
  zebra rows and sticky right-aligned bold phosphor green prices; single
  horizontal ticker strip for dashboard overview tiles; bracketed `[ NAV ]`
  desktop links and `[Label]` command-bar mobile bottom nav via decorative
  `::before`/`::after` pseudo-elements.
- **Bento ("bright pastel tile mosaic"):** Chunky `700`-weight system rounded
  display type (`ui-rounded`, `'SF Pro Rounded'`, `'Nunito'`, `system-ui`) for
  headings and large prices; `28px` tile radii, `999px` pills, `1px` inner
  highlight border and soft tinted drop shadow; rotating 5-pastel tiles via
  `:nth-child` across product cards, Deals, summary tiles, HomeShortcuts and
  Compare standings; 2-column compact tall product mosaic on mobile (`< 760px`)
  expanding to 3 columns (`>= 960px`) and 4 columns (`>= 1280px`) on desktop
  with `This week` spanning 2 columns above as a lilac feature tile;
  `HomeShortcuts` as big square-ish pastel tiles with large white icon badges;
  Deals cards as square pastel tiles with full-width image on top; floating pill
  bottom dock on mobile; floating pill top bar (`margin: 12px`, `999px` radius)
  and static blurred pastel radial-gradient background blobs on desktop only
  (`>= 960px`).
- **Mobile (`< 960px`):** Keeps every palette lean with no horizontal scroll at
  `390px` and `>= 40px` tap targets, omitting desktop-only blobs, mastheads, and
  multi-column desktop layouts.

All interactive elements need keyboard focus, at least a 40 px target where space
allows, and visible hover/focus/disabled states. Decorative images use empty alt
text; meaningful product images use the product name. Keep HTML semantic and do
not replace buttons or headings with generic elements.

## 11. Change protocol

All future visual work must:

1. Reuse or deliberately extend these tokens and rules.
2. Update this document when a new aesthetic decision is agreed.
3. Verify both themes, mobile width, desktop width and reduced motion.
4. Avoid changing data behaviour merely to achieve a visual effect.

## 12. Rendering resilience

Development and production builds use separate Next.js output directories so a
production build cannot invalidate an active local preview. A minimal inline
critical stylesheet must always constrain page width, decorative SVGs and product
images; if the main CSS asset fails, the page should remain readable and images
must never expand to their natural dimensions.
