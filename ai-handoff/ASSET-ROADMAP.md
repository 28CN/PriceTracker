# PriceTracker Multi-Cycle Visual Asset Plan

**Last updated:** 15 Dec 2026  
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

**Measured quota cadence (17 Dec 2026):** `gemini-nano-banana-3` returned `Quota exceeded: retry after ~56h53m` (extended multi-day quota window; reset expected ~02:40 UTC / 10:40 AWST on Sunday 20 Dec 2026). The scheduled task cron `45 19,1,7,13 * * *` (Australia/Perth) remains active and will resume image generation immediately upon quota reset. Plan **8–10 images per reset cycle**, compress into `docs/media/asset-pack/`, and maintain this audit log.

### Cycle 1 — Core Utility Scenes & UI Primitives (DONE — 15 Dec 2026, 12 assets)

| Status | File (`docs/media/asset-pack/`) | Category | Purpose |
| --- | --- | --- | --- |
| Done | `pip-guide-left-clear.webp` | Pip scene | Clear 3/4 left-gaze Guide Step 1 redraw (`HANDOFF.md` todo #4) |
| Done | `pip-goal-celebrate.webp` | Pip scene | Goal reached / savings milestone celebration |
| Done | `pip-shop-resting.webp` | Pip scene | Paused shop / maintenance outage notice |
| Done | `pip-fuel-watch.webp` | Pip scene | Perth FuelWatch (`/fuel`) scene |
| Done | `pip-collector-car.webp` | Pip scene | Collection (`/collection`) die-cast car scene |
| Done | `pip-activity-caught-up.webp` | Pip scene | Activity (`/activity`) all-caught-up teacup scene |
| Done | `ui-icon-badge-set.webp` | UI icons | 6 matching storybook icon badges (3×2 sheet) |
| Done | `ui-striped-borders.webp` | Borders | 4 themed horizontal trim strips (Light / Bento / Paper / Pop) |
| Done | `ui-chart-spot-pack.webp` | Spots | 4 empty-state / chart spot illustrations (2×2 sheet) |
| Done | `ui-deco-bg-light.webp` | Background | Seamless Light eucalyptus + price-tag pattern |
| Done | `ui-deco-bg-dark.webp` | Background | Seamless Dark forest eucalyptus + price-tag pattern |
| Done | `ui-deco-bg-bento.webp` | Background | Seamless Bento soft pastel stationery pattern |

### Cycle 2 — Rottnest Lore, Sidekick Masters, Guide Left-Gaze Set & Paper/Pop Backgrounds (1/9 DONE — resumes next reset ~20 Dec 2026)

| Status | File (`docs/media/asset-pack/`) | Category | Purpose & Prompt Anchor |
| --- | --- | --- | --- |
| Done | `pip-rottnest-daisy.webp` | Lore / Pip | Pip with pale-blue Rottnest Island Daisy sprig & tidy canvas lunch pouch (`/about` story) |
| Pending | `friend-kip-parrot.webp` | Character master | Kip the Perth Twenty-Eight Parrot canonical master (hub for Kip scenes; `#437560` eucalyptus, `#e3a45d` collar, `#566797` slate-blue wing accent; pure `#FFFFFF` bg, zero shadow) |
| Pending | `friend-bob-bobtail.webp` | Character master | Bob the WA Bobtail Skink canonical master (hub for Bob scenes; pine-cone scales, gentle half-smile; pure `#FFFFFF` bg, zero shadow) |
| Pending | `trio-perth-friends.webp` | Trio scene | Pip, Kip & Bob together with Rottnest daisies & Drop Tag (About / Welcome / Install; pure `#FFFFFF` bg) |
| Pending | `pip-guide-step2-left-clear.webp` | Pip scene | Clear left-gaze Guide Step 2 (Goal bullseye; 3/4 left facing, pointing left, pure `#FFFFFF` bg) |
| Pending | `pip-guide-step3-left-clear.webp` | Pip scene | Clear left-gaze Guide Step 3 (Magnifying glass + price chart; 3/4 left facing, inspecting chart, pure `#FFFFFF` bg) |
| Pending | `pip-guide-step4-left-clear.webp` | Pip scene | Clear left-gaze Guide Step 4 (Walking left holding phone; side profile, walking left, pure `#FFFFFF` bg) |
| Pending | `ui-deco-bg-paper.webp` | Background | Subtle vintage WA botanical & ledger watermark background for Paper theme (16:9, muted cream `#fcfbf7`) |
| Pending | `ui-deco-bg-pop.webp` | Background | Crisp restrained cream/yellow halftone dot & comic frame background for Pop theme (16:9, warm cream `#faf6ea`) |

### Cycle 3 — Sidekick Feature Scenes & More UI Components (Next Quota Reset, ~10 assets)

| Status | Target File | Category | Purpose |
| --- | --- | --- | --- |
| Planned | `kip-deals-scout.webp` | Kip scene | Kip perched with tiny binoculars spotting a green Drop Tag (Deals empty/footer or New in shops) |
| Planned | `kip-series-finder.webp` | Kip scene | Kip carrying a little wrapped box/tag (Follow a series empty state on `/add`) |
| Planned | `bob-wait-for-sale.webp` | Bob scene | Bob calmly sitting by an hourglass & calendar ("Wait for a sale" / Price Watch empty state) |
| Planned | `bob-paused-patience.webp` | Bob scene | Bob sipping tea beside a sleeping shop shutter (gentle paused-shop companion scene) |
| Planned | `trio-weekend-trip.webp` | Trio scene | Pip, Kip & Bob with a tidy shopping basket & route map (Compare → Plan my trip empty state) |
| Planned | `ui-button-stamps.webp` | UI icons | 6 storybook circular/pill button stamps (Add, Compare, Watch, Fuel, Collection, Share) |
| Planned | `ui-corner-botanicals.webp` | Decor | 4 delicate WA Rottnest daisy + eucalyptus corner flourishes (for Paper/Light hero headers) |
| Planned | `ui-divider-ornaments.webp` | Borders | 4 subtle horizontal section dividers with tiny daisy/tag centrepiece (Light/Dark/Paper/Bento) |
| Planned | `ui-console-grid-bg.webp` | Background | Subtle phosphor-green `#39ff88` wireframe terminal corner grid for Console theme |
| Planned | `store-promo-marquee.webp` | Marketing | 1400×560 Chrome Web Store marquee banner featuring Pip & Drop Tag (zero baked text; add text in HTML/CSS) |

### Cycle 4 — Theme-Specific Sidekick Variants & Seasonal WA Moments (Following Reset, ~8 assets)

| Status | Target File | Category | Purpose |
| --- | --- | --- | --- |
| Planned | `trio-bento-stickers.webp` | Theme pack | Pastel stationery sticker sheet of Pip, Kip, Bob & daisies for Bento theme accents |
| Planned | `trio-paper-woodcut.webp` | Theme pack | Pen-and-ink newspaper woodcut vignettes of Pip, Kip & Bob for Paper theme |
| Planned | `trio-pop-badges.webp` | Theme pack | Bold comic-ink sticker badges of Pip, Kip & Bob for Pop theme |
| Planned | `trio-console-wireframe.webp` | Theme pack | Phosphor-green terminal line-art sprites of Pip, Kip & Bob for Console theme |
| Planned | `seasonal-wa-spring.webp` | Seasonal | Pip & friends among quiet Perth spring wildflowers (Rottnest daisies & blue leschenaultia) |
| Planned | `seasonal-wa-summer.webp` | Seasonal | Pip & Bob staying cool under eucalyptus shade (Boxing Day / summer specials banner) |
| Planned | `pip-partner-share.webp` | Feature scene | Pip handing a tidy shared checklist envelope to Kip (Account → Partner link empty/intro) |
| Planned | `pip-csv-backup.webp` | Feature scene | Pip tucking a neat ledger folder into a safe box (Account → Backup/CSV section) |

---

## Workflow Rules for Executing Any Cycle

1. Always pass `public/mascot/light.webp` + `docs/media/pip-pose-sheet-left.webp` (or `pip-pose-sheet.webp`) as references for Pip; once Cycle 2 saves `friend-kip-parrot.webp` and `friend-bob-bobtail.webp`, pass those as hub references for all Cycle 3–4 sidekick scenes.
2. Convert generated images to compact WebP (`720×720` for characters, `1280px` max width for wide packs/backgrounds) into `docs/media/asset-pack/`.
3. Update the status column above (`Pending` → `Done`), update `docs/media/asset-pack/README.md`, and present a visual preview gallery artifact for the owner before cutting out backgrounds and wiring into `public/`.
