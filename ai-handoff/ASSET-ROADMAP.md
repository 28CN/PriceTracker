# PriceTracker Multi-Cycle Visual Asset Plan

> **Review 18 Dec 2026 (owner request t74u):** the 23 staged assets were reviewed, sorted and partly applied. 5 are now live on `develop` in empty states (Activity, Collection, Perth fuel, Price watch, Deals empty), 7 stay here as reference/spare, 11 were deleted. Full table: `docs/media/asset-pack/README.md`.
> **Do not generate more assets just to add assets.** The planned Cycle 3 and Cycle 4 generations below are marked *not needed*. Only generate an asset when a real, named spot on a low-frequency page needs it and no existing asset fits; say which spot in the commit.

**Last updated:** 18 Dec 2026 (asset review)  
**Style anchor:** `public/mascot/light.webp` + `docs/media/pip-pose-sheet.webp` / `docs/media/pip-pose-sheet-left.webp` (hub-and-spoke generation; NEVER mirror-flip; solid pure `#FFFFFF` background; zero embedded text, letters, numbers, dollar signs, or floor cast shadows).  
**Staging folder:** `docs/media/asset-pack/` (compact `@2x` WebP candidates). Assets move into `public/mascot/` or `public/themes/` only after owner approval and clean transparent cutout.

---

## Cast & Western Australian Lore (Summary)

Full character bible lives in `ai-handoff/DESIGN-HANDBOOK.md` §9.

- **Pip (Quokka, *Setonix brachyurus*):** Young, practical quokka who took the ferry from **Rottnest Island (Wadjemup)** to **Perth** to work hard, stretch every dollar, and quietly save for good food and real bargains. Keeps a tiny pale-blue **Rottnest Island Daisy** (*Trachymene coerulea*) — an understated WA coastal wildflower matching our `#566797` slate-blue & `#437560` eucalyptus-green palette (never loud tourist blooms).
- **Kip (Perth Twenty-Eight Parrot, *Barnardius zonarius*):** Sharp-eyed backyard parrot in eucalyptus-green (`#437560`), warm amber collar (`#e3a45d`), and slate-blue wing accent (`#566797`). The cheerful bargain scout for Deals footers, Follow-a-series finds, and discovery empty states.
- **Bob (WA Bobtail / Shingleback Skink, *Tiliqua rugosa*):** Slow, calm, wise Perth backyard lizard with rounded pine-cone scales and a gentle half-smile. Never buys at full price — the embodiment of "Wait for a sale", Sale Calendar, and paused-shop patience.

**Placement guardrail:** Kip, Bob, and richer scenes appear **only** on low-frequency / empty / onboarding / Guide / About / Install / 404 / footer spots — **never** inside high-frequency Tracking list, Deals, or Picked for you cards.

---

## Generation Schedule by Gemini Quota Reset Cycle

**Measured quota cadence (15–18 Dec 2026):**
- **Batch 1 (15 Dec 07:35 UTC):** Yielded 13 images (Cycle 1 core scenes & UI primitives).
- **Batch 2 (15 Dec 11:56 UTC):** Yielded 10 images (Cycle 2 sidekick masters & left-gaze Guide redraws + Cycle 3 Kip scout & Bob patience; total 23 assets).
- **Batch 3 scheduled check (15 Dec 23:46 UTC / 16 Dec 07:46 AWST):** Live measurement on `gemini-nano-banana-3` returned:
  `Quota exceeded for model gemini-nano-banana-3: retry after 98h52m55s`.
- **Batch 4 scheduled check (16 Dec 05:47 UTC / 13:47 AWST):** Live measurement confirmed active countdown timer: returned `Quota exceeded: retry after 92h52m39s`.
- **Batch 5 scheduled check (16 Dec 11:46 UTC / 19:46 AWST):** Live measurement confirmed active countdown timer: returned `Quota exceeded: retry after 86h54m21s` (precisely 5h58m cooldown elapsed since Batch 4). Confirms exact unlock projection at **~02:40 UTC / 10:40 AWST on Sunday, 20 Dec 2026**.
- **Batch 6 scheduled check (16 Dec 17:47 UTC / 17 Dec 01:47 AWST):** Live measurement confirmed active countdown timer: returned `Quota exceeded: retry after 80h53m9s` (precisely 6h01m cooldown elapsed since Batch 5). Further corroborates exact unlock projection at **~02:40 UTC / 10:40 AWST on Sunday, 20 Dec 2026**.
- **Batch 7 scheduled check (16 Dec 23:47 UTC / 17 Dec 07:47 AWST):** Live measurement confirmed active countdown timer: returned `Quota exceeded: retry after 74h53m24s` (precisely 6h00m cooldown elapsed since Batch 6). Further corroborates exact unlock projection at **~02:40 UTC / 10:40 AWST on Sunday, 20 Dec 2026**.
- **Batch 8 scheduled check (17 Dec 05:47 UTC / 13:47 AWST):** Live measurement confirmed active countdown timer: returned `Quota exceeded: retry after 68h53m28s` (precisely 6h00m cooldown elapsed since Batch 7). Further corroborates exact unlock projection at **~02:40 UTC / 10:40 AWST on Sunday, 20 Dec 2026**.
- **Batch 9 scheduled check (17 Dec 11:47 UTC / 19:47 AWST):** Live measurement confirmed active countdown timer: returned `Quota exceeded: retry after 62h52m49s` (precisely 6h00m cooldown elapsed since Batch 8). Further corroborates exact unlock projection at **~02:40 UTC / 10:40 AWST on Sunday, 20 Dec 2026**.
- **Batch 10 scheduled check (17 Dec 17:47 UTC / 18 Dec 01:47 AWST):** Live measurement confirmed active countdown timer: returned `Quota exceeded: retry after 56h53m43s` (precisely 5h59m cooldown elapsed since Batch 9). Further corroborates exact unlock projection at **~02:40 UTC / 10:40 AWST on Sunday, 20 Dec 2026**.
- **Batch 11 scheduled check (17 Dec 23:46 UTC / 18 Dec 07:46 AWST):** Live measurement confirmed active countdown timer: returned `Quota exceeded: retry after 50h53m31s` (precisely 6h00m cooldown elapsed since Batch 10). Re-confirms exact unlock projection at **~02:40 UTC / 10:40 AWST on Sunday, 20 Dec 2026**.
- **Batch 12 scheduled check (18 Dec 05:46 UTC / 13:46 AWST):** Live measurement confirmed active countdown timer: returned `Quota exceeded: retry after 44h53m46s` (precisely 5h59m cooldown elapsed since Batch 11). Re-confirms exact unlock projection at **~02:40 UTC / 10:40 AWST on Sunday, 20 Dec 2026**.
- **Finding:** Gemini image generation enforces a multi-day rolling / weekly quota pool (~20–25 images per multi-day period with a ~98-hour cooldown).
- **Next execution:** When quota unlocks on 20 Dec, the active cron trigger (`e5a7d7fd-e2a7-51f0-8a8d-9cb6898c68b0`) was set to resume to generate the remaining 8 Cycle 3 assets (see review note at top: these are now marked not needed) using `friend-kip-parrot.webp` and `friend-bob-bobtail.webp` as canonical hubs.

### Cycle 1 — Core Utility Scenes & UI Primitives (DONE — 15 Dec 2026, 12 assets)

| Status | File (`docs/media/asset-pack/`) | Category | Purpose |
| --- | --- | --- | --- |
| Deleted | `pip-guide-left-clear.webp` | Pip scene | Clear 3/4 left-gaze Guide Step 1 redraw (`HANDOFF.md` todo #4) |
| Kept (spare) | `pip-goal-celebrate.webp` | Pip scene | Goal reached / savings milestone celebration |
| Kept (spare) | `pip-shop-resting.webp` | Pip scene | Paused shop / maintenance outage notice |
| Applied | `pip-fuel-watch.webp` | Pip scene | Perth FuelWatch (`/fuel`) scene |
| Applied | `pip-collector-car.webp` | Pip scene | Collection (`/collection`) die-cast car scene |
| Applied | `pip-activity-caught-up.webp` | Pip scene | Activity (`/activity`) all-caught-up teacup scene |
| Kept (reference) | `ui-icon-badge-set.webp` | UI icons | 6 matching storybook icon badges (3×2 sheet) |
| Deleted | `ui-striped-borders.webp` | Borders | 4 themed horizontal trim strips (Light / Bento / Paper / Pop) |
| Deleted | `ui-chart-spot-pack.webp` | Spots | 4 empty-state / chart spot illustrations (2×2 sheet) |
| Deleted | `ui-deco-bg-light.webp` | Background | Seamless Light eucalyptus + price-tag pattern |
| Deleted | `ui-deco-bg-dark.webp` | Background | Seamless Dark forest eucalyptus + price-tag pattern |
| Deleted | `ui-deco-bg-bento.webp` | Background | Seamless Bento soft pastel stationery pattern |

### Cycle 2 — Rottnest Lore, Sidekick Masters, Guide Left-Gaze Set & Paper/Pop Backgrounds (DONE — 15 Dec 2026, 9 assets)

| Status | File (`docs/media/asset-pack/`) | Category | Purpose |
| --- | --- | --- | --- |
| Kept (reference) | `pip-rottnest-daisy.webp` | Lore / Pip | Pip with pale-blue Rottnest Island Daisy sprig & tidy canvas lunch pouch (`/about` story) |
| Kept (reference) | `friend-kip-parrot.webp` | Character master | Kip the Perth Twenty-Eight Parrot canonical master (hub for future Kip scenes) |
| Kept (reference) | `friend-bob-bobtail.webp` | Character master | Bob the WA Bobtail Skink canonical master (hub for future Bob scenes) |
| Kept (reference) | `trio-perth-friends.webp` | Trio scene | Pip, Kip & Bob together with Rottnest daisies & Drop Tag (About / Welcome / Install) |
| Deleted | `pip-guide-step2-left-clear.webp` | Pip scene | Clear left-gaze Guide Step 2 (Goal bullseye) |
| Deleted | `pip-guide-step3-left-clear.webp` | Pip scene | Clear left-gaze Guide Step 3 (Magnifying glass + price chart) |
| Deleted | `pip-guide-step4-left-clear.webp` | Pip scene | Clear left-gaze Guide Step 4 (Walking left holding phone) |
| Deleted | `ui-deco-bg-paper.webp` | Background | Subtle vintage WA botanical & ledger watermark background for Paper theme |
| Deleted | `ui-deco-bg-pop.webp` | Background | Crisp restrained cream/yellow halftone dot & comic frame background for Pop theme |

### Cycle 3 — Sidekick Feature Scenes & More UI Components (2/10 DONE — resumes next reset)

| Status | Target File | Category | Purpose |
| --- | --- | --- | --- |
| Applied | `kip-deals-scout.webp` | Kip scene | Kip perched with tiny binoculars spotting a green Drop Tag (Deals empty/footer or New in shops) |
| Not needed — "New in shops" empty line on /add is a single text line; art would add height | `kip-series-finder.webp` | Kip scene | Kip carrying a little wrapped box/tag (Follow a series empty state on `/add`) |
| Applied | `bob-wait-for-sale.webp` | Bob scene | Bob calmly sitting by an hourglass & calendar ("Wait for a sale" / Price Watch empty state) |
| Not needed — paused-shop notes are small inline hints; `pip-shop-resting.webp` is already kept as spare | `bob-paused-patience.webp` | Bob scene | Bob sipping tea beside a sleeping shop shutter (gentle paused-shop companion scene) |
| Not needed — Compare / Plan my trip is an approved layout | `trio-weekend-trip.webp` | Trio scene | Pip, Kip & Bob with a tidy shopping basket & route map (Compare → Plan my trip empty state) |
| Not needed — buttons use lucide icons; `ui-icon-badge-set.webp` kept as reference | `ui-button-stamps.webp` | UI icons | 6 storybook circular/pill button stamps (Add, Compare, Watch, Fuel, Collection, Share) |
| Not needed — decoration with no named spot; adds clutter | `ui-corner-botanicals.webp` | Decor | 4 delicate WA Rottnest daisy + eucalyptus corner flourishes (for Paper/Light hero headers) |
| Not needed — dividers add rows; striped borders were deleted for the same reason | `ui-divider-ornaments.webp` | Borders | 4 subtle horizontal section dividers with tiny daisy/tag centrepiece (Light/Dark/Paper/Bento) |
| Not needed — backgrounds were deleted as clutter | `ui-console-grid-bg.webp` | Background | Subtle phosphor-green `#39ff88` wireframe terminal corner grid for Console theme |
| Later, only if the owner decides to publish on the Chrome Web Store (needs a 1400×560 marquee then) | `store-promo-marquee.webp` | Marketing | 1400×560 Chrome Web Store marquee banner featuring Pip & Drop Tag (zero baked text; add text in HTML/CSS) |

### Cycle 4 — Theme-Specific Sidekick Variants & Seasonal WA Moments (Following Reset, ~8 assets)

| Status | Target File | Category | Purpose |
| --- | --- | --- | --- |
| Not needed — theme variants have no named spot | `trio-bento-stickers.webp` | Theme pack | Pastel stationery sticker sheet of Pip, Kip, Bob & daisies for Bento theme accents |
| Not needed — theme variants have no named spot | `trio-paper-woodcut.webp` | Theme pack | Pen-and-ink newspaper woodcut vignettes of Pip, Kip & Bob for Paper theme |
| Not needed — theme variants have no named spot | `trio-pop-badges.webp` | Theme pack | Bold comic-ink sticker badges of Pip, Kip & Bob for Pop theme |
| Not needed — theme variants have no named spot | `trio-console-wireframe.webp` | Theme pack | Phosphor-green terminal line-art sprites of Pip, Kip & Bob for Console theme |
| Not needed — no seasonal spot planned | `seasonal-wa-spring.webp` | Seasonal | Pip & friends among quiet Perth spring wildflowers (Rottnest daisies & blue leschenaultia) |
| Not needed — no seasonal banner spot planned | `seasonal-wa-summer.webp` | Seasonal | Pip & Bob staying cool under eucalyptus shade (Boxing Day / summer specials banner) |
| Not needed — no empty/intro spot identified on Account → Partner link | `pip-partner-share.webp` | Feature scene | Pip handing a tidy shared checklist envelope to Kip (Account → Partner link empty/intro) |
| Not needed — no empty spot identified on Account → Backup/CSV | `pip-csv-backup.webp` | Feature scene | Pip tucking a neat ledger folder into a safe box (Account → Backup/CSV section) |

---

## Workflow Rules for Executing Any Cycle

1. Always pass `public/mascot/light.webp` + `docs/media/pip-pose-sheet-left.webp` (or `pip-pose-sheet.webp`) as references for Pip; once Cycle 2 saves `friend-kip-parrot.webp` and `friend-bob-bobtail.webp`, pass those as hub references for all Cycle 3–4 sidekick scenes.
2. Convert generated images to compact WebP (`720×720` for characters, `1280px` max width for wide packs/backgrounds) into `docs/media/asset-pack/`.
3. Update the status column above (`Pending` → `Done`), update `docs/media/asset-pack/README.md`, and present a visual preview gallery artifact for the owner before cutting out backgrounds and wiring into `public/`.
4. Before generating anything, name the exact page and spot it will go to. If there is no such spot, skip it. Do not run scheduled checks whose only output is another cooldown measurement commit.
5. Applied assets: transparent cutout, tight crop to content (natural aspect ratio, no square tiles), rendered size chosen per spot and smaller on phones.
