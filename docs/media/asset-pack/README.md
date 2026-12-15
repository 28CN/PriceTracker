# Visual Asset Staging Pack (15 Dec 2026)

Generated hub-and-spoke from `public/mascot/light.webp` and `docs/media/pip-pose-sheet-left.webp` following `ai-handoff/DESIGN-HANDBOOK.md` (flat solid backgrounds, zero text, exact theme tokens, never mirror-flipped).

These files live in `docs/media/asset-pack/` as staging candidates until approved by the owner. Before wiring a Pip or spot-icon asset into `public/mascot/` or `public/themes/`, remove the solid white background cleanly (zero fringe) and export transparent `@2x` WebP with explicit `width`/`height` for `CLS = 0`.

## Pip mascot scenes (7)

| File | Size | Intended spot |
| --- | --- | --- |
| `pip-rottnest-daisy.webp` | 720×720 | Pip lore scene: Rottnest Island quokka in Perth with modest canvas lunch pouch & pale-blue Rottnest Island Daisy sprig (`/about` story) |
| `pip-guide-left-clear.webp` | 720×720 | Guide (`/about`) **Get started** redraw with clearer left gaze toward heading (`HANDOFF.md` todo #4) |
| `pip-goal-celebrate.webp` | 720×720 | Goal-reached / savings milestone empty/celebration spot (low-frequency) |
| `pip-shop-resting.webp` | 720×720 | Paused-shop / outage notice banner (e.g. Woolworths / Big W cyber-attack notice) |
| `pip-fuel-watch.webp` | 720×720 | Perth FuelWatch (`/fuel`) empty state or scroll-away page header |
| `pip-collector-car.webp` | 720×720 | Collection (`/collection`) empty state or header |
| `pip-activity-caught-up.webp` | 720×720 | Activity (`/activity`) empty / all-caught-up state |

## UI visual packs (6)

| File | Size | Intended spot |
| --- | --- | --- |
| `ui-icon-badge-set.webp` | 1248×832 | 6 matching storybook badges (Drop Tag, price chart, Goal bullseye, fuel droplet, shopping basket, sale calendar) — slice individually for `/about`, `/install`, or section headers |
| `ui-striped-borders.webp` | 1280×720 | 4 theme-matched horizontal trim strips (Light diagonal ribbon, Bento pastel scallop washi tape, Paper ledger hairline/diamond divider, Pop comic diagonal stripe) — slice per theme for section/footer dividers |
| `ui-deco-bg-light.webp` | 1280×720 | Subtle WA eucalyptus + price-tag tileable hero/banner background for **Light** theme (`#f3f5f8`) |
| `ui-deco-bg-dark.webp` | 1280×720 | Subtle WA eucalyptus + price-tag tileable hero/banner background for **Dark** theme (`#111713`) |
| `ui-deco-bg-bento.webp` | 1280×720 | Subtle pastel stationery tileable hero/banner background for **Bento** theme (`#fbf8f3`) |
| `ui-chart-spot-pack.webp` | 1248×832 | 4 matching spot illustrations (price-drop chart card, compare scale, die-cast car shelf, savings Drop Tag jar) for `/watch`, `/compare`, `/collection`, `/about` |
