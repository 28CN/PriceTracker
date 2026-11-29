# PriceTracker visual design system

Status: active source of truth  
Last updated: 2026-11-29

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

- `src/lib/theme.ts` defines `THEMES` (`system`, `light`, `dark`, `explore`,
  `reef`, `pop`, `dusk`) plus `parseTheme`, `baseOf`, and `paletteOf`.
- Selecting an opt-in theme sets `data-theme` to its base mode (`light` or
  `dark`) and sets `data-palette` to the palette ID. Selecting `Auto`, `Light`,
  or `Dark` removes `data-palette`.
- The inline script in `src/app/layout.tsx` applies the same attributes before
  first paint so saved palettes do not flash.
- All palette tokens and CSS-only layout overrides live in the `Opt-in themes`
  section at the end of `src/app/globals.css`, using
  `html[data-palette='<id>'][data-theme]` selectors so they cleanly override
  base mode rules without modifying them.
- All foreground/background pairs are checked against WCAG AA (>= 4.5:1 for
  normal text) in `src/lib/theme.test.ts` via `PALETTE_CONTRAST`.

**Banner usage rule:**

- Opt-in theme banners (`public/themes/{explore,reef,dusk}/banner.webp`) are
  AI-generated, self-hosted `1280×720` WebP illustrations.
- Banners are loaded purely via CSS `background-image` inside
  `@media (min-width: 960px)` on `.guest-hero` and `.dashboard-overview::before`
  (a `138–144px` band across the top of the overview section), so viewports
  under `960px` never download them.
- Each banner uses `background-position: center bottom`, `background-size: cover`,
  and a top-left `var(--surface-2)`-to-transparent `linear-gradient` overlay so
  headings keep WCAG AA contrast. `Pop` uses no banner and keeps its halftone
  dots.

**Palette tokens:**

| Token | Explore (`light`) | Reef (`dark`) | Pop (`light`) | Dusk (`dark`) |
| --- | --- | --- | --- | --- |
| `--canvas` | `#f4ead8` | `#07131f` | `#fffdf5` | `#1a1226` |
| `--surface-2` (`--surface-strong`) | `#fffaf0` | `#0e2233` | `#ffffff` | `#241a33` |
| `--bg-accent` (`--surface-3`) | `#eadbc3` | `#13304a` | `#f4f0de` | `#2e2242` |
| `--text` | `#2a2118` | `#e6f3f7` | `#111111` | `#f6eefc` |
| `--muted` | `#5c4d3c` | `#93b6c7` | `#4d4d4d` | `#c3b3d6` |
| `--brand` | `#a84420` | `#3fd5c8` | `#1f4fff` (`--pop-yellow`: `#ffd400` on primary buttons) | `#f2a65a` (`#1a1226` text on primary buttons) |
| `--brand-soft` | `#f8e4da` | `#0e323d` | `#fff2a6` | `#3b2530` |
| `--accent` | `#2f6b55` | `#ff7a66` | `#c4006b` | `#b79cff` |
| `--accent-soft` | `#e2efe9` | `#3a1d22` | `#fde6f2` | `#2d2148` |
| `--success` / `--success-soft` | `#236048` / `#e2f0e9` | `#5ce0b6` / `#0e322a` | `#0d6b3d` / `#e0f7eb` | `#7fe0b0` / `#193530` |
| `--danger` / `--danger-soft` | `#a42d22` / `#fae5e2` | `#ff7a66` / `#3a1d22` | `#b81d18` / `#ffe6e5` | `#ff8a8a` / `#3f1f2b` |
| `--warn` / `--warn-soft` | `#7c4f0a` / `#f8ebd2` | `#f0c56c` / `#302714` | `#7d4d00` / `#fff2cc` | `#f5c77a` / `#382a1e` |
| `--info` / `--info-soft` | `#23556d` / `#e2eef4` | `#76ccf0` / `#0f2c3d` | `#14499e` / `#e5efff` | `#8cc8ff` / `#1c2c46` |
| `--blocked` / `--blocked-soft` | `#5e466b` / `#eee6f2` | `#c4a9e8` / `#261e38` | `#5d348a` / `#f1e6ff` | `#d4b3ff` / `#302147` |
| `--stock` / `--stock-soft` | `#665419` / `#f3ebd2` | `#e6cc78` / `#2d2815` | `#695200` / `#f7f0cc` | `#ebd384` / `#332b1c` |
| `--radius-lg` / `--radius-md` / `--radius-sm` | `24px` / `16px` / `10px` | `14px` / `10px` / `6px` | `6px` / `4px` / `4px` | `20px` / `14px` / `10px` |

**Layout and decorative differences (CSS only, DOM order preserved):**

- **Explore ("outback field guide"):** Roomier padding, larger rounded corners,
  subtle topographic contour tile (`public/themes/explore/contours.svg`),
  eucalyptus-accented field-guide overview with larger summary figures, and a
  dashed ticket-stub divider before product prices. On desktop (`>= 960px`),
  uses `public/themes/explore/banner.webp` on the guest hero (with wider copy
  column) and dashboard overview band, turns `HomeShortcuts` into a single
  horizontal bordered strip of field-guide tabs, and places the `This week`
  panel full-width above the product list via CSS grid areas.
- **Reef ("night dive"):** Tighter radii, subtle top light rays
  (`public/themes/reef/rays.svg`), slowly drifting bubbles
  (`public/themes/reef/bubbles.svg`, static under `prefers-reduced-motion`),
  and subtle aqua inner glow on hovered deal cards. On desktop (`>= 960px`),
  uses `public/themes/reef/banner.webp` on the guest hero and dashboard overview
  band with denser card spacing; at `>= 1100px`, moves the dashboard aside to
  the left column, renders product cards in a 2-column grid, and turns
  `HomeShortcuts` into a compact 4-up icon row (descriptions visually hidden for
  screen readers); at `>= 1280px`, expands the Deals grid to 4 columns.
- **Pop ("bold poster"):** Crisp 2px `#111111` borders, hard offset shadows
  (`4px 4px 0 #111111`, shifting `translate(-2px, -2px)` on hover when motion is
  enabled), electric yellow `#ffd400` primary buttons with `#111111` text,
  halftone dot tile (`public/themes/pop/dots.svg`, no banner), `HomeShortcuts`
  with coloured block backgrounds (yellow, pink-soft, cobalt-soft, white) that
  become 2×2 poster tiles on desktop (`>= 960px`), giant weight-900 overview
  numbers on desktop, ink (`var(--text)`) deal titles with cobalt underline only
  on hover/focus, uppercase section headings with yellow highlighter underlines,
  thick borders on Deals and Compare tables, and a 2px top border on the mobile
  bottom nav.
- **Dusk ("Perth sunset over the ocean"):** Deep plum canvas (`#1a1226`),
  peach-gold brand (`#f2a65a`) with dark button ink (`#1a1226`), soft violet
  secondary accent (`#b79cff`), warm glow hover shadows, and brand-coloured
  overview figures. On desktop (`>= 960px`), uses
  `public/themes/dusk/banner.webp` on the guest hero and dashboard overview
  band, glassy cards (`color-mix` surface transparency + `backdrop-filter: blur(10px)`
  with `@supports not` solid fallback), and the standard 3-column Deals grid.
- **Mobile (`< 960px`):** Keeps every palette lean with no horizontal scroll at
  390px—retaining theme colours, radii, borders, shadows, and subtle tiles while
  omitting desktop banners and layout shifts (and hiding heavy ambient layers
  below `520px`).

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
