# Visual Asset Staging Pack (15 Dec 2026)

Generated hub-and-spoke from `public/mascot/light.webp`, `docs/media/pip-pose-sheet-left.webp`, `docs/media/asset-pack/friend-kip-parrot.webp`, and `docs/media/asset-pack/friend-bob-bobtail.webp` following `ai-handoff/DESIGN-HANDBOOK.md` §9 (flat solid backgrounds, zero text, exact theme tokens, never mirror-flipped).

These files live in `docs/media/asset-pack/` as staging candidates until approved by the owner. Before wiring a Pip or spot-icon asset into `public/mascot/` or `public/themes/`, remove the solid white background cleanly (zero fringe) and export transparent `@2x` WebP with explicit `width`/`height` for `CLS = 0`.

## Pip mascot scenes (10)

| File | Size | Intended spot |
| --- | --- | --- |
| `pip-rottnest-daisy.webp` | 720×720 | Pip lore scene: Rottnest Island quokka in Perth with modest canvas lunch pouch & pale-blue Rottnest Island Daisy sprig (`/about` story) |
| `pip-guide-left-clear.webp` | 720×720 | Guide (`/about`) **Get started** Step 1 redraw with clearer left gaze toward heading (`HANDOFF.md` todo #4) |
| `pip-guide-step2-left-clear.webp` | 720×720 | Guide (`/about`) **Set a Goal** Step 2 redraw with clearer left gaze pointing at bullseye |
| `pip-guide-step3-left-clear.webp` | 720×720 | Guide (`/about`) **Read the price chart** Step 3 redraw with clearer left gaze and magnifying glass |
| `pip-guide-step4-left-clear.webp` | 720×720 | Guide (`/about`) **Add straight from a shop** Step 4 redraw walking left holding phone |
| `pip-goal-celebrate.webp` | 720×720 | Goal-reached / savings milestone empty/celebration spot (low-frequency) |
| `pip-shop-resting.webp` | 720×720 | Paused-shop / outage notice banner (e.g. Woolworths / Big W cyber-attack notice) |
| `pip-fuel-watch.webp` | 720×720 | Perth FuelWatch (`/fuel`) empty state or scroll-away page header |
| `pip-collector-car.webp` | 720×720 | Collection (`/collection`) empty state or header |
| `pip-activity-caught-up.webp` | 720×720 | Activity (`/activity`) empty / all-caught-up state |

## Sidekicks & WA Lore Scenes (5)

| File | Size | Intended spot |
| --- | --- | --- |
| `friend-kip-parrot.webp` | 720×720 | Kip the Perth Twenty-Eight Parrot canonical master (hub for future Kip scenes) |
| `friend-bob-bobtail.webp` | 720×720 | Bob the WA Bobtail Skink canonical master (hub for future Bob scenes) |
| `trio-perth-friends.webp` | 1280×960 | Pip, Kip & Bob together with Rottnest daisies & Drop Tag (About / Welcome / Install) |
| `kip-deals-scout.webp` | 720×720 | Kip perched with binoculars spotting a green Drop Tag (Deals empty/footer or New in shops) |
| `bob-wait-for-sale.webp` | 720×720 | Bob calmly sitting beside hourglass & calendar ("Wait for a sale" / Price Watch empty state) |

## UI visual packs & backgrounds (8)

| File | Size | Intended spot |
| --- | --- | --- |
| `ui-icon-badge-set.webp` | 1248×832 | 6 matching storybook badges (Drop Tag, price chart, Goal bullseye, fuel droplet, shopping basket, sale calendar) — slice individually for `/about`, `/install`, or section headers |
| `ui-striped-borders.webp` | 1280×720 | 4 theme-matched horizontal trim strips (Light diagonal ribbon, Bento pastel scallop washi tape, Paper ledger hairline/diamond divider, Pop comic diagonal stripe) — slice per theme for section/footer dividers |
| `ui-deco-bg-light.webp` | 1280×720 | Subtle WA eucalyptus + price-tag tileable hero/banner background for **Light** theme (`#f3f5f8`) |
| `ui-deco-bg-dark.webp` | 1280×720 | Subtle WA eucalyptus + price-tag tileable hero/banner background for **Dark** theme (`#111713`) |
| `ui-deco-bg-bento.webp` | 1280×720 | Subtle pastel stationery tileable hero/banner background for **Bento** theme (`#fbf8f3`) |
| `ui-deco-bg-paper.webp` | 1280×720 | Subtle vintage WA botanical & ledger watermark background for **Paper** theme (`#faf7f2`) |
| `ui-deco-bg-pop.webp` | 1280×720 | Crisp restrained cream/yellow halftone dot & comic frame background for **Pop** theme (`#fffbe6`) |
| `ui-chart-spot-pack.webp` | 1248×832 | 4 matching spot illustrations (price-drop chart card, compare scale, die-cast car shelf, savings Drop Tag jar) for `/watch`, `/compare`, `/collection`, `/about` |
