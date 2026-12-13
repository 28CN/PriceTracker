# PriceTracker visual design spec — site icon, mascot, multi-theme kit

Prepared 2026-12-13 (KL). Read-only on the repo: inspected `origin/develop` at 7fae8c6 in a temporary detached worktree, since removed. No branches, commits or PRs were touched.

## 0. Current state (from the repo)

- **Site icon:** `src/app/icon.svg` and `public/favicon.svg` are the same file: a dark green (#1f4d3a) rounded square with a pale mint line that zigzags **upward** and ends in a dot. The PNG sizes `public/icon-192.png`, `icon-512.png`, `icon-maskable-512.png` and `apple-touch-icon.png` use the same art. `scripts/build-extension.mjs` makes the extension icons 16/32/48/128 by resizing `public/icon-512.png`, so changing the 512 PNG and the two SVGs changes all of them.
- **Top bar:** `src/components/BrandLogo.tsx` uses Lucide `ChartNoAxesCombined`, which is also an upward chart. Tapping the logo 3 times plays a kangaroo easter egg (`/illustrations/kangaroo.svg`).
- **Existing character:** the guest landing hero (`GuestLanding.tsx`) shows a kangaroo hopping in a shop aisle. It is a third-party CC BY 4.0 animation (`kangaroo.gif` 246 KB, `kangaroo-still.webp` 6 KB), credited at the bottom of the landing page.
- **Themes** (`src/lib/theme.ts`, 7 options): `system` (Auto), `light`, `dark`, `pop`, `paper`, `console`, `bento`.
  - light: canvas #f3f5f8, brand slate-blue #566797, success #437560
  - dark: canvas #111713, brand amber #e3a45d, accent #7fb5a0
  - pop: "bold poster", cream #fffdf5, black outlines, blue #1f4fff, yellow #ffd400, magenta #c4006b, hard offset shadows
  - paper: "printed newspaper & ledger", #f1ece0, serif, oxblood #8a1c1c, navy #24435c, grain
  - console: "trading terminal", black, phosphor green #39ff88, amber #ffc34d, monospace
  - bento: "pastel tile mosaic", #fbf8f3, violet #5b3df5, pastel tiles, big radii
  - Existing theme textures: `public/themes/pop/dots.svg`, `public/themes/paper/grain.svg` (used as ambient masks).
- **Good spots for mascot art** (none of them are product cards): guest landing hero, login/register, About/Guide hero, 404 (`src/app/not-found.tsx`, currently text only), empty states (`.card empty` / `.watch-empty` / `.compare-empty` on the tracked list, Watch, Collection, Compare, Manage), the theme picker, the Install page.

## 1. Google AI Pro image generation on the box — result

- `agy` has **no image command or image model** in `agy --help` or `agy models`. But the CLI agent **does have an `image-generator` subagent** (Nano Banana), which it can call with `invoke_subagent`. It is not in the tool list the main agent reports.
- **Tested and it works:** `agy --model gemini-4-neon-medium --dangerously-skip-permissions -p "use the image-generator subagent..."` produced 1024×1024 JPEGs under `~/.gemini/antigravity-cli/brain/<conversation>/`. It can take reference images, so theme variants stay consistent with the master character.
- It uses the Google AI Pro account, but **image generation has its own quota, separate from the text quota.** After 1 test image plus 8 batch images it returned `RESOURCE_EXHAUSTED (429)` with "quota resets after 4h52m", so it should be back around **15:40 KL today**. At that moment the Gemini text quota still showed 36% weekly and 95% of the 5-hour limit.
- No Gemini API key or gcloud is set up on the box.
- **Best way to generate:** keep using the agy `image-generator` subagent. It runs on her Pro quota and needs no browser. Once the image quota resets, generate the remaining scenes in small batches of about 8. Gemini web in a box browser is not needed. Grok Bot's `GenerateImage` would work but spends Grok Bot quota instead of the unused Google image quota.

## 2. First test batch (in `/workspace/notes-pro27/assets/`)

| File | What |
|---|---|
| `agy-test-icon.png` | Capability test: tilted white price tag with a down arrow on a slate-blue tile |
| `01-master-light-3q.png` | Pip, master 3/4 view, Light theme (blue scarf, white tag with green down arrow) |
| `02-turnaround.png` | Front / 3/4 / side turnaround |
| `03-theme-dark.png` | Dark: forest hoodie, amber tag |
| `04-theme-pop.png` | Pop: blue-yellow cap, sunglasses on forehead, yellow tag with magenta arrow, halftone |
| `05-theme-paper.png` | Paper: ink/engraving style, navy waistcoat, round spectacles, pencil behind ear, oxblood arrow |
| `06-theme-console.png` | Console: phosphor-green outline on black, headset, amber arrow |
| `07-theme-bento.png` | Bento: violet beanie, lilac cardigan, mint tag with violet arrow |
| `08-empty-tracked.png` | Empty "nothing tracked yet": Pip with an empty basket |
| `contact-sheet.jpg` | Overview of the 7 mascot images |
| `../icon/` | Hand-coded SVG icon drafts rendered at 16/32/48/128/512 plus `preview-sheet.png` |

Not generated because the image quota ran out: `09-404.png`, `10-icon-concepts.png`, plus the landing/login/About/Install hero scenes and the compare empty state. Generate these after about 15:40 KL.

Review notes on the batch:
- The character stays consistent across all 6 themes: same pear body, round ears, dot eyes and gentle smile, always holding the drop tag. The reference-image approach works.
- Console came out as an outline drawing with a headset and mic (a "nerd at a terminal" feel). It suits the theme, and its black background can be kept as-is for Console or turned into transparency.
- Paper is more detailed and textured than the others. It fits the newspaper look, but at small sizes (≤96 px) it will lose detail, so use a simplified version for stickers.
- The images are JPEGs on solid backgrounds. Before use they need background removal (e.g. `rembg`, not installed yet, or a flood fill), trimming, and WebP export within the budgets in section D.
- Pop's cap and sunglasses read as "pop star" style, as Ruoilin suggested.

## 3. Decisions and open points

- **Icon:** recommended is the "Drop Tag": an upright white price tag with a punch hole and a bold green downward arrow on a slate-blue (#566797) tile. The SVG renders cleanly at 16 px (see `icon/preview-sheet.png`). Alternative 2 is a tilted falling tag; alternative 3 is a magnifier over a tag, which gets too busy at 16 px. Also swap the top-bar `ChartNoAxesCombined` for the inline `currentColor` Drop Tag mark (`icon/brand-mark.svg`).
- **Mascot:** "Pip", a Western Australian quokka. It is round and compact, suits square badges, and ties to WA. The landing kangaroo is CC BY 4.0 third-party art. Gemini suggests replacing it with Pip later and keeping the 3-tap kangaroo easter egg. The landing look may be something Ruoilin likes, so treat replacing it as optional and ask before removing it.
- Console's theme description is "trading terminal", but Ruoilin pictured Console as a bespectacled nerd. The generated headset-and-mic quokka covers both.


## Phase 2 — Pip pose sheet and low-frequency scenes (2026-12-13)

### Frequency rule (owner decision, 2026-12-13)

- **High-frequency pages — Tracking list / Dashboard and Deals: zero decorative mascot art.** Scanning efficiency comes first. No Pip on product cards, Picked for you cards or Deals cards.
- **Low-frequency / onboarding pages — Home landing, Login/Register, Guide (`/about`) sections, Install, About, 404 and empty states (for example empty Compare): richer, playful Pip illustrations are welcome.** People see these once or twice, so charm and polish are worth the space there.
- The guest landing kangaroo and the 3-tap logo kangaroo easter egg stay as they are.

### Consistency foundation

- Canonical Pip: `01-master-light-3q.png` and `02-turnaround.png` (Phase 1 masters, kept outside the repo in the PRO-27 notes).
- **Base multi-pose reference sheet** (`p2-01-pose-sheet.png`, 16:9): the same Pip in six poses with empty paws — front standing, side profile, walking, pointing/teaching, sitting, curious lean-in. It was generated from the two canonical masters with the Antigravity image-generator and is the pose anchor for every later illustration. A copy is kept in the repo at `docs/media/pip-pose-sheet.webp`; future Pip illustrations should be generated with it plus the canonical master as references.
- Every Phase 2 scene was generated with three references: canonical master + turnaround + base pose sheet (hub-and-spoke, never chaining one scene into the next). Light-theme colours only (slate-blue scarf, eucalyptus-green accents), plain white background for matting, no text in the artwork.

### Phase 2 asset inventory (`public/mascot/`, transparent WebP, 360 px tall)

| File | Scene | Where it is used | Size |
| --- | --- | --- | --- |
| `guide-step-1.webp` | Pip as a teacher with a pointer stick and a checklist clipboard | Guide → Get started | 20 KB |
| `guide-step-2.webp` | Pip pointing at a bullseye target with an arrow in the centre | Guide → Set a Goal | 27 KB |
| `guide-step-3.webp` | Pip with a magnifying glass looking at a small chart that dips to a green dot | Guide → Read the price chart | 24 KB |
| `guide-step-4.webp` | Pip walking while holding up a phone with a shopping bag and plus badge | Guide → Add straight from a shop | 20 KB |
| `scene-404.webp` | Pip holding an open trail map with a dotted path and an X mark | 404 page (replaces the generic theme Pip there) | 18 KB |
| `empty-compare.webp` | Pip beside a balance scale weighing two price tags | Empty Compare state | 31 KB |

Not generated: the Install phone scene (image quota ran out). Install keeps the Phase 1 theme Pip.

Placement: Guide illustrations sit at the right end of the section heading row (84 px tall on desktop, 64 px on phones), so cards grow only a little. The 404 scene is 168 px tall (136 px on phones); empty Compare is 124 px (104 px on phones). One transparent WebP per scene is used in every theme; Dark and Console add a faint warm glow so the outline stays readable. Rendered by `src/components/PipArt.tsx`.

The Guide sections Compare rival shops, Deals and Install the app are left plain on purpose, which keeps the Guide calm and keeps Deals undecorated.

---

# Appendix — Antigravity Gemini (gemini-4-neon-high) design spec, verbatim

# PriceTracker — Brand Icon, Mascot & Visual System Specification

---

## A. Site Icon & Brand Mark Redesign

The current dark-green upward zigzag chart (`#1f4d3a` + pale mint) and `ChartNoAxesCombined` header icon visually communicate *stock trading / portfolio growth*. For an Australian personal bargain tracker, the visual semantics must flip: **retail price tag + downward drop = deal found**.

### 1. Three Icon Directions

| Direction | Concept | Why It Reads at 16×16 | Palette | Trade-Offs |
| :--- | :--- | :--- | :--- | :--- |
| **1. The Drop Tag *(Recommended)*** | Upright chamfered retail swing tag with a punch-hole eyelet at top and a chunky **downward arrow** inside the tag body. | Pure vertical/horizontal pixel-grid alignment (no blurry diagonal strokes); only 3 high-contrast shapes (tile, tag, arrow). Unmistakably says *"price dropped"*. | Tile: `#566797` (Light brand slate-blue)<br>Tag: `#ffffff`<br>Arrow: `#437560` (Light `--success` eucalyptus green) | Zero ambiguity; drops the brokerage green tile completely while keeping eucalyptus green strictly for the "good drop" signal. |
| **2. The Swooping Tag** | 45°-tilted price tag falling downward-right with two crisp trailing drop-notches / arc lines. | Strong dynamic tag silhouette; conveys literal falling motion (subtle nod to die-cast speed). | Tile: `#3f4f78`<br>Tag: `#fff2bf` (warm butter)<br>Notches: `#437560` | Diagonal tag edges anti-alias softer at 16×16; motion notches lose clarity on low-DPI favicon tabs. |
| **3. Deal Loupe** | Clean circular magnifier lens with short bottom-right handle, framing a miniature price tag + downward chevron inside the glass. | Directly merges "search/track" with "deal". Familiar utility-app silhouette. | Tile: `#566797`<br>Loupe: `#ffffff`<br>Inner tag: `#e3a45d` + `#1d2433` chevron | Too many nested layers at 16×16 — the inner chevron shrinks to ~3px and collapses into a dot. |

### 2. Recommended Icon: **Direction 1 — The Drop Tag**

- **Why it wins**: 3 simple primitives, 100% pixel-crisp at `16×16` (extension & browser tab), scales effortlessly to `512×512`, and stays strictly inside the **80% circular maskable safe zone** (maximum corner radius from center `(16, 16)` is `12.6` vs. safe limit `12.8`).
- **Colour logic**: Moves the app tile from finance-dark-green (`#1f4d3a`) to PriceTracker's actual calm brand slate (`#566797`, WCAG AA `5.5:1` vs. white). The downward arrow uses Light's `--success` eucalyptus (`#437560`, `5.3:1` vs. white), framing price drops as calm good news rather than stock losses.

#### Primary Site Icon SVG (`src/app/icon.svg`, `public/favicon.svg`, extension 16–128)
*(For `public/icon-maskable-512.png`, render the exact same SVG with `rx="0"` on the background `<rect>` so Android adaptive masks bleed edge-to-edge without corner gaps.)*

```xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32" role="img" aria-label="PriceTracker">
  <rect width="32" height="32" rx="7" fill="#566797"/>
  <path d="M13 4.5H19Q20 4.5 20.7 5.2L24.3 8.8Q25 9.5 25 10.5V23Q25 26.5 21.5 26.5H10.5Q7 26.5 7 23V10.5Q7 9.5 7.7 8.8L11.3 5.2Q12 4.5 13 4.5Z" fill="#ffffff"/>
  <circle cx="16" cy="9.2" r="1.75" fill="#566797"/>
  <path d="M16 14v8.4M12 18.4l4 4 4-4" fill="none" stroke="#437560" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
```

#### Console Theme Monochrome Variant (Sharp CRT Terminal)
Use for the `console` theme picker icon, themed favicon swap (optional), or terminal UI branding:

```xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32" role="img" aria-label="PriceTracker">
  <rect width="32" height="32" fill="#000000"/>
  <rect x="1.5" y="1.5" width="29" height="29" fill="none" stroke="#39ff88" stroke-width="1.5"/>
  <path d="M12.5 5.5H19.5L24.5 10.5V25.5H7.5V10.5L12.5 5.5Z" fill="none" stroke="#39ff88" stroke-width="2" stroke-linejoin="miter"/>
  <rect x="14.75" y="8.5" width="2.5" height="2.5" fill="#39ff88"/>
  <path d="M16 14V22M12 18L16 22L20 18" fill="none" stroke="#39ff88" stroke-width="2.2" stroke-linecap="square" stroke-linejoin="miter"/>
</svg>
```

#### Top-Bar Brand Mark (Replaces Lucide `ChartNoAxesCombined`)
Inline `24×24` SVG matching Lucide's `stroke-width="2"` geometry. Fully `currentColor`-driven so it inherits every theme automatically. Optionally apply `stroke="var(--success)"` on the second `<path>` to subtly highlight the price drop.

```xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M8.5 3h7L20 7.5V19a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7.5L8.5 3Z"/>
  <circle cx="12" cy="7.5" r="1" fill="currentColor" stroke="none"/>
  <path d="M12 11.5v6M9.5 15l2.5 2.5 2.5-2.5"/>
</svg>
```

---

## B. Unified Mascot Specification

### Species Recommendation: **Western Australian Quokka** *(over Kangaroo)*
- **Personal & Regional Authenticity**: Quokkas (*Setonix brachyurus*) are iconic Western Australian endemics (Rottnest Island / WA southwest), grounding the app in Ruoilin's home state rather than generic tourist-Australia shorthand.
- **Superior Compact Geometry**: Kangaroos are tall, narrow, and tail-heavy, forcing awkward cropping in `40px` badges and `120px` mobile empty states. A quokka's naturally plump, rounded pear silhouette fits square tiles, rounded Bento cards, and minimal mobile layouts cleanly.
- **Emotional Match**: Known for their calm, content half-smile — playful without ever feeling frantic, loud, or gimmicky.
- **Relationship to Existing Kangaroo**:
  1. **Retire** the third-party CC BY 4.0 shop-aisle kangaroo animation on the guest landing hero (removes external attribution mismatch and unifies art direction under our custom Quokka).
  2. **Preserve** the secret 3-tap logo-tap kangaroo SVG hop as a charming legacy easter egg ("Pip's big roo cousin popping by"), honoring existing muscle memory with zero extra weight.

### Character Bible — **Pip**

| Attribute | Specification |
| :--- | :--- |
| **Name** | **Pip** *(short, crisp, evokes a price tick / pip and playful compactness)* |
| **Species** | Western Australian Quokka (*Setonix brachyurus*) |
| **Silhouette** | Plump rounded pear-bean body (`1 : 1.2` width-to-height standing). Two short semi-circular ears placed wide at 10-and-2 o'clock. Short tucked forepaws, sturdy little feet, short tapered tail peeking out slightly to one side. Instantly legible even as a `32px` solid silhouette. |
| **Proportions** | `1.6` heads tall — head ~48% of height, torso ~42%, feet ~10%. Soft, rounded, plush storybook limbs; no sharp claws or skinny ankles. |
| **Face** | Wide-set soft espresso dot eyes (`#2b2420`), tiny rounded cocoa triangular nose, gentle curved `"w"` quokka smile, faint apricot-peach cheek ovals. Zero heavy eyebrows, no realistic fur noise, no open-mouth yelling. |
| **Signature Prop** | Oversized chamfered **Drop Tag** (matching the site icon — flat bevelled top, punch-hole eyelet, twine loop, bold downward arrow) held in paws, slung over a shoulder, or tucked neatly beside Pip. |
| **Personality** | Calm, observant, quietly delighted by a fair deal — *"thoughtful WA collector spotting a clearance Matchbox car"*, never *"frantic coupon shopper"*. |
| **Base Palette (Light)** | Fur `#b89474`, oat belly/muzzle `#eadcc9`, inner ear & blush `#d99a82`, linework/eyes `#2b2420`, tag `#ffffff`, tag cord `#566797`, drop arrow `#437560`. |

### Non-Negotiable Consistency Rules *(Never Change Across Themes)*
1. **Locked Silhouette & Proportions**: Always `1.6` heads tall, rounded pear body, 10-and-2 rounded ears, short stubby side tail.
2. **Locked Facial Geometry**: Wide-set dot eyes + tiny rounded nose + calm gentle quokka smile. Never add human teeth, anime sparkles, or angry/shocked expressions.
3. **Always Carries the Drop Tag**: The chamfered tag with eyelet and downward arrow appears in every theme and hero/empty asset (styled to match the theme).
4. **Grounded Calm Posture**: Default 3/4 view facing slightly right; standing, sitting, or peeking calmly (never mid-air chaos).
5. **Zero Embedded Text**: No dollar signs, numerals, brand names, or letters inside any mascot artwork.

---

## C. Theme Outfits & Art Styles (All 7 Themes)

| Theme ID | Outfit | Rendering Style | Theme-Token Palette | Small Prop |
| :--- | :--- | :--- | :--- | :--- |
| **`system`** *(Auto)* | *Inherits `light` or `dark` dynamically* | No duplicate assets; resolved via active OS/theme state (`light` or `dark`). | Uses resolved `light` or `dark` tokens. | Inherits resolved Drop Tag. |
| **`light`** *(Calm Utility)* | Simple slate-blue knit scarf (`#566797`) or minimalist canvas crossbody tote. | Clean modern flat-vector storybook style; uniform warm-espresso `2px` outlines, 1-step soft cel shading, no drop shadows. | Fur `#b89474`, belly `#eadcc9`, scarf `#566797`, trim `#e7eaf4`, arrow `#437560`, ink `#1d2433`. | Crisp white Drop Tag on a `#566797` twine cord with `#437560` down-arrow. |
| **`dark`** *(Night Utility)* | Cozy deep forest hoodie (`#19221d`) with warm amber drawstring (`#e3a45d`). | Smooth nocturnal flat-vector with crisp warm-amber (`#e3a45d`) rim lighting + cool eucalyptus (`#7fb5a0`) edge bounce so Pip separates cleanly from `#111713` without a white sticker border. | Cocoa-taupe fur `#9e7c5f`, muzzle `#d8cab8`, hoodie `#19221d`/`#2c3d34`, rim glow `#e3a45d`, arrow `#7fb5a0`, dark ink `#0c110e`. | Softly glowing amber Drop Tag (`#e3a45d`) with `#7fb5a0` down-arrow. |
| **`pop`** *(Bold Poster)* | Chunky royal-blue & yellow cap (`#1f4fff`/`#ffd400`) + retro sunglasses pushed up onto forehead (dot eyes remain visible). | Neo-brutalist comic / risograph poster; heavy uniform `#111111` ink outlines, flat high-saturation fills, Ben-Day halftone dot shadow areas, hard offset shadow (`4px 4px 0 #111`). | Golden-tan fur `#d49b5a`, cream belly `#fffdf5`, blue `#1f4fff`, yellow `#ffd400`, magenta `#c4006b`, ink `#111111`. | Thick-outlined yellow (`#ffd400`) Drop Tag with bold magenta (`#c4006b`) down-arrow. |
| **`paper`** *(Newspaper & Ledger)* | Tailored navy waistcoat (`#24435c`), tiny half-moon spectacles low on snout, pencil tucked behind ear. | Vintage editorial pen-and-ink woodcut with fine stipple & cross-hatching on cream ledger paper; 2-spot-ink wash (oxblood + navy), zero drop shadows. | Paper negative space `#f1ece0`, ink & hatch `#1c1a17`, navy vest `#24435c`, oxblood stamp `#8a1c1c`. | Cream ledger Drop Tag stamped in oxblood ink (`#8a1c1c`) with down-arrow. |
| **`console`** *(Trading Terminal)* | Minimal wireframe headset / visor band around ears (dot eyes stay crisp phosphor pixels). | Ultra-clean monochrome/3-colour phosphor vector or crisp pixel-art linework (`radius 0`, zero soft blur), `#000000` fill, glowing `#39ff88` strokes with minimal `#ffc34d` / `#5ce1ff` data ticks. | Black `#000000`, green strokes `#39ff88`, pale highlight `#d6ffd9`, amber `#ffc34d`, cyan `#5ce1ff`. | Wireframe `#39ff88` Drop Tag with bright `#ffc34d` amber down-arrow. |
| **`bento`** *(Pastel Tile Mosaic)* | Plush violet beanie (`#5b3df5`) + soft lilac cardigan (`#e6defd`) with tiny peach pocket (`#ffe3d1`). | Ultra-rounded kawaii-minimalist vector ("squishy stationery sticker"); soft tinted purple-brown outlines (`#3b3054`), pillowy silhouettes, pastel flat shading. | Biscuit fur `#c9a27e`, butter belly `#fff2bf`, violet `#5b3df5`, lilac `#e6defd`, mint `#d8f5e6`, peach `#ffe3d1`, sky `#d9ecff`. | Puffy rounded mint (`#d8f5e6`) Drop Tag with violet (`#5b3df5`) down-arrow. |

---

## D. Theme Decorative Accents & Placement Map

### 1. Lightweight Decorative Accents per Theme *(Pure CSS / Inline SVG < 1 KB Only)*
- **`system`**: Resolves to `light` or `dark` accents.
- **`light`**: Soft radial wash of `--brand-soft` (`#e7eaf4`) behind hero mascot; subtle `1px` hairline dividers; calm `12px`/`18px` container radii.
- **`dark`**: Faint warm-amber radial halo (`rgba(227,164,93,0.07)`) behind hero/404 mascot only; 3–4 tiny inline SVG `#7fb5a0` sparkle dots on empty states.
- **`pop`**: CSS `radial-gradient` halftone dot patches (`#111` at 8% opacity) tucked in hero/404 corners; hard `4px 4px 0 #111` offset frame on hero callout; subtle yellow/magenta corner accent tab.
- **`paper`**: Fine SVG grain texture overlay; classic `border-double` horizontal rules (`#1c1a17` / `#8a1c1c`); tiny printer registration marks (`+`) framing About/Hero headers.
- **`console`**: Subtle 2px CRT scanline CSS overlay (4% opacity); ASCII box corners (`┌ ┐ └ ┘`) and bracketed `[ STATUS: WATCHING ]` micro-headers around hero and empty states.
- **`bento`**: 4–6 small floating pastel tile shapes (rounded pills/squares in `#d8f5e6`, `#ffe3d1`, `#d9ecff`, `#fff2bf`, `#e6defd`) framing hero and empty states behind the mascot.

### 2. Placement Map & Asset Budgets

| Page / Spot | Asset Key | Display Size (Desktop / Mobile) | Max KB | Format | Loading | Mobile Behaviour |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Top-Bar Brand Mark** | Inline Drop Tag | `24×24` / `20×20` | `< 1 KB` | Inline SVG | Eager (DOM) | Left-aligned with wordmark; **never** adds icons or triggers in top-right zone. |
| **Guest Landing Hero** | `hero-landing` | `280×220` / `180×140` | `35 KB` | WebP (`@2x`) *(or SVG for Console)* | Eager (`fetchpriority="high"`) | Stacks compactly above headline; explicit `width`/`height` for `0` CLS. |
| **Login / Register** | `hero-auth` | `136×136` / `96×96` | `18 KB` | WebP (`@2x`) | Eager | Centred above card; auto-hidden when `max-height: 600px` so inputs stay above fold. |
| **About / Guide Hero** | `hero-about` | `240×180` / `160×120` | `30 KB` | WebP (`@2x`) | Lazy | Compact centred banner; zero text overlay on image. |
| **404 Page** | `state-404` | `200×200` / `140×140` | `22 KB` | WebP (`@2x`) | Eager | Centred above message + single "Back to tracker" button. |
| **Empty States** *(Tracked / Watch / Collection)* | `empty-tracked` | `120×120` / `96×96` | `14 KB` | WebP (`@2x`) | Lazy | Compact centred illustration; shared across Tracked, Watch, and Collection to keep cache lean. |
| **Empty Compare State** | `empty-compare` | `120×120` / `96×96` | `14 KB` | WebP (`@2x`) | Lazy | Centred above "Pick items to compare" prompt. |
| **Theme Picker Preview** | `sticker-head` | `40×40` / `36×36` | `5 KB` | WebP (`80×80`) | Lazy *(on drawer open)* | Only fetched when user opens theme selector; never loaded on initial page paint. |
| **PWA Install Page** | `hero-pwa` | `160×160` / `120×120` | `18 KB` | WebP (`@2x`) | Lazy | Centred above install steps; scales down smoothly. |
| **Loading States** | Inline Drop Tag Pulse | `32×32` / `28×28` | `< 1 KB` | Inline SVG + CSS | Eager (DOM) | Gentle vertical bob (`4px`); no raster fetch. |
| **3-Tap Logo Easter Egg** | Existing Roo Hop | `32×32` | `< 2 KB` | Inline SVG | On-demand | Preserved legacy kangaroo cameo; disabled/static under `prefers-reduced-motion`. |
| **Product Cards** *(List & Grid)* | **NONE** | — | `0 KB` | — | — | **Strictly forbidden.** Never add mascots, stickers, corner ribbons, or extra vertical padding to product cards. |

### 3. Hard Performance & UI Guardrails
- **Zero Product-Card Bloat**: Product cards remain strictly utility-first — no mascot badges, no decorative corners, no increased card height or padding on mobile.
- **Mobile First-Load Cap**: Total visual/mascot payload on first mobile paint must not exceed **40 KB** (1 hero WebP + inline SVGs).
- **Lazy Below the Fold**: Every non-hero illustration uses `loading="lazy" decoding="async"` plus explicit `width` and `height` attributes (`CLS = 0`).
- **SVG Preferred**: Site icons, top-bar mark, loading spinner, decorative dividers/patterns, and optionally the `console` mascot must be SVG or pure CSS. Raster illustrations ship strictly as alpha-transparent WebP (`@2x`).
- **`prefers-reduced-motion: reduce`**: Disables all idle float/bob animations, loading bounces, CSS pattern motion, and the 3-tap kangaroo hop (fall back to static artwork or `150ms` opacity fade).
- **Top-Right Safety Zone**: Never place mascot widgets, interactive badges, or easter-egg triggers near top-right utility controls.

---

## E. Ready-to-Use Image Generation Prompts (Gemini / Nano Banana)

> **Background Rule for AI Generation**: Never ask Nano Banana for a "transparent PNG" directly (models often paint a fake grey-and-white checkerboard). Always generate on a **flat, solid, single-colour background** (`#FFFFFF` for light themes, `#000000` for `dark`/`console`) with **no floor shadow**, then strip cleanly in the production pipeline (Section F).

### 1. Master Style Lock *(Prepend to every prompt below)*
> `Character reference — Pip: an adorable, calm, minimalist Western Australian quokka mascot. Compact rounded pear-shaped body, 1.6 heads tall, head about half the total height, two short rounded semi-circular ears set wide at 10-and-2 o'clock, short plump paws, small sturdy feet, short stubby tapered tail peeking out slightly to one side. Simple friendly face: wide-set small dark espresso dot eyes, tiny rounded dark-brown triangular nose, gentle calm closed-mouth "w" quokka smile, faint soft peach cheek ovals. Holding a clean chamfered retail price tag with a small round eyelet hole at top and a bold simple downward arrow symbol on the tag. Clean, modern, uncluttered editorial illustration style. Strictly NO text, NO letters, NO numbers, NO currency symbols, NO watermarks, NO floor cast shadow.`

### 2. Base Character & Turnaround Sheet

- **Master 3/4 Reference (`1:1`)**:
  > `[Style Lock] Full-body 3/4 view facing slightly right, standing calmly and holding the white chamfered price tag with a eucalyptus-green (#437560) downward arrow in both paws. Wearing a simple slate-blue (#566797) knit scarf. Warm sandy-taupe fur (#b89474), soft oat-cream belly and muzzle (#eadcc9). Clean flat-vector storybook style with uniform thin dark-espresso outlines and subtle 1-step cel shading. Centered with generous margin on a completely flat solid pure white (#FFFFFF) background. Aspect ratio 1:1.`

- **Character Turnaround Sheet (`16:9`)**:
  > `[Style Lock] Clean character design turnaround sheet showing the exact same quokka character in three standing poses side by side: front view, 3/4 view facing right, and side profile view. Consistent proportions, warm sandy-taupe fur (#b89474), oat-cream belly (#eadcc9), simple slate-blue (#566797) scarf, holding the white chamfered price tag with a muted green (#437560) downward arrow. Clean flat-vector storybook illustration with crisp uniform dark-espresso outlines. Arranged evenly with generous spacing on a completely flat solid pure white (#FFFFFF) background. No grid lines, no labels, no text. Aspect ratio 16:9.`

### 3. Theme Variant Prompts *(Use Master 3/4 Reference as character-consistency image input)*

- **`light` (`1:1`)**:
  > `[Style Lock] Match the reference quokka exactly. Full-body 3/4 pose facing slightly right, wearing a clean slate-blue (#566797) knit scarf with pale blue-grey (#e7eaf4) trim, gently holding a white chamfered price tag displaying a calm eucalyptus-green (#437560) downward arrow. Warm sandy-taupe fur (#b89474), oat-cream belly (#eadcc9). Calm modern flat-vector illustration with uniform thin dark-slate (#1d2433) outlines and minimal soft shading. Isolated on a completely flat solid pure white (#FFFFFF) background. Aspect ratio 1:1.`

- **`dark` (`1:1`)**:
  > `[Style Lock] Match the reference quokka exactly. Full-body 3/4 pose facing slightly right, wearing a cozy deep forest-charcoal hoodie (#19221d) with a warm amber drawstring (#e3a45d). Holding a softly glowing warm-amber (#e3a45d) chamfered price tag displaying a cool mint-cyan (#7fb5a0) downward arrow. Deeper cocoa-taupe fur (#9e7c5f) with crisp warm-amber (#e3a45d) rim lighting along the ear and cheek edges so the silhouette pops clearly. Smooth nocturnal flat-vector illustration. Isolated on a completely flat solid pure black (#000000) background with no halo haze extending to the edges. Aspect ratio 1:1.`

- **`pop` (`1:1`)**:
  > `[Style Lock] Match the reference quokka silhouette and face exactly. Bold neo-brutalist comic poster / risograph illustration style. Wearing a royal-blue (#1f4fff) and bright yellow (#ffd400) cap with small retro sunglasses resting up on the forehead so the dot eyes stay clearly visible. Holding a chunky yellow (#ffd400) chamfered price tag with a bold magenta (#c4006b) downward arrow. Thick uniform solid black (#111111) ink outlines, flat high-saturation colours, subtle black Ben-Day halftone dots in shadow zones, crisp hard offset shadow feel. Isolated on a completely flat solid pure white (#FFFFFF) background. Aspect ratio 1:1.`

- **`paper` (`1:1`)**:
  > `[Style Lock] Match the reference quokka silhouette and face exactly. Vintage editorial newspaper pen-and-ink and fine woodcut stipple illustration style. Wearing a tailored navy (#24435c) waistcoat, tiny spectacles perched low on the snout, and a small pencil tucked behind one ear. Holding a cream ledger price tag stamped with an oxblood-red (#8a1c1c) downward arrow. Fine charcoal-black (#1c1a17) ink linework and delicate cross-hatching with limited muted navy (#24435c) and oxblood (#8a1c1c) spot-ink washes, zero drop shadows. Isolated on a completely flat solid warm off-white (#F1ECE0) background. Aspect ratio 1:1.`

- **`console` (`1:1`)**:
  > `[Style Lock] Match the reference quokka silhouette and face exactly. Crisp retro monochrome trading-terminal vector line-art on a pitch-black screen. Wearing a sleek minimalist wireframe headset around the ears. Holding a wireframe neon phosphor-green (#39ff88) chamfered price tag with a bright amber (#ffc34d) downward arrow. Clean uniform glowing phosphor-green (#39ff88) vector lines with tiny cyan (#5ce1ff) accent dots, completely dark black (#000000) interior fills, sharp angular terminal aesthetic, zero soft gradients or photorealism. Isolated on a completely flat solid pure black (#000000) background. Aspect ratio 1:1.`

- **`bento` (`1:1`)**:
  > `[Style Lock] Match the reference quokka silhouette and face exactly. Soft kawaii-minimalist stationery sticker illustration style with ultra-rounded pillowy shapes. Wearing a bright violet (#5b3df5) knit beanie and a soft lilac (#e6defd) cardigan with a tiny peach (#ffe3d1) pocket. Holding a puffy rounded pastel-mint (#d8f5e6) chamfered price tag displaying a violet (#5b3df5) downward arrow. Warm biscuit-tan fur (#c9a27e), butter-cream belly (#fff2bf), soft muted purple-brown (#3b3054) outlines, gentle matte pastel shading. Isolated on a completely flat solid pure white (#FFFFFF) background. Aspect ratio 1:1.`

### 4. Hero Scene Prompts *(Swap outfit/palette clause per theme; examples shown in `light` base)*

- **Guest Landing Hero (`4:3`)**:
  > `[Style Lock] Match the reference quokka in light-theme style (slate-blue #566797 scarf). Calm minimal horizontal vignette: Pip stands happily on the right holding a crisp white chamfered price tag with a eucalyptus-green (#437560) downward arrow, next to a tidy minimalist low shelf displaying two tiny unbranded geometric toy silhouettes (a sleek miniature die-cast car in slate-blue and a small cute sky-blue toy cube — zero logos, zero copyrighted characters). Soft airy spacing, clean flat-vector storybook style. Isolated on a completely flat solid pure white (#FFFFFF) background with no outer border or floor rectangle. Aspect ratio 4:3.`

- **Login / Register Hero (`1:1`)**:
  > `[Style Lock] Match the reference quokka in light-theme style. Friendly half-body pose: Pip peeking warmly over a simple rounded horizontal pill ledge, resting both tiny paws on the edge with a small white chamfered price tag (eucalyptus-green #437560 downward arrow) tucked beside one paw. Calm welcoming expression. Clean flat-vector storybook style on a completely flat solid pure white (#FFFFFF) background. Aspect ratio 1:1.`

- **About / Guide Hero (`4:3`)**:
  > `[Style Lock] Match the reference quokka in light-theme style. Pip sitting calmly on a clean cushion, curiously admiring a tiny unbranded red-and-blue miniature die-cast toy car held in one paw while a white chamfered price tag (eucalyptus-green #437560 downward arrow) rests neatly beside Pip. Warm Australian hobbyist-collector charm, super clean and minimal. Flat-vector storybook style on a completely flat solid pure white (#FFFFFF) background. Aspect ratio 4:3.`

- **PWA Install Hero (`1:1`)**:
  > `[Style Lock] Match the reference quokka in light-theme style. Pip standing cheerfully beside a clean, minimal rounded smartphone silhouette angled slightly; the phone screen shows only a single simple white chamfered price tag with a eucalyptus-green (#437560) downward arrow (no UI text or icons). Clean flat-vector storybook style on a completely flat solid pure white (#FFFFFF) background. Aspect ratio 1:1.`

### 5. Empty State & 404 Prompts

- **Empty Tracked / Watchlist (`1:1`)**:
  > `[Style Lock] Match the reference quokka in light-theme style. Pip sitting calmly beside a small empty woven-minimalist shopping basket, holding up a crisp white chamfered price tag with a soft pale-slate (#566797) downward arrow, patient and ready expression. Clean flat-vector storybook style on a completely flat solid pure white (#FFFFFF) background. Aspect ratio 1:1.`

- **Empty Compare (`1:1`)**:
  > `[Style Lock] Match the reference quokka in light-theme style. Pip standing in front-3/4 view holding two small white chamfered price tags—one in each paw—slightly tilting head in a gentle thoughtful comparison pose (one tag has a eucalyptus-green #437560 downward arrow, the other a soft slate #566797 line). Clean flat-vector storybook style on a completely flat solid pure white (#FFFFFF) background. Aspect ratio 1:1.`

- **404 Not Found (`1:1`)**:
  > `[Style Lock] Match the reference quokka in light-theme style. Pip looking gently puzzled with a slight head tilt, holding a white chamfered price tag accidentally upside-down by its string while a tiny curved question-like loop floats cleanly in the loose twine (strictly no text or punctuation marks). Calm whimsical mood. Clean flat-vector storybook style on a completely flat solid pure white (#FFFFFF) background. Aspect ratio 1:1.`

### 6. Theme Picker Small Sticker Prompt

- **Theme Picker Badge Headshot (`1:1`)**:
  > `[Style Lock] Match the [THEME] reference quokka exactly. Tight shoulders-up portrait sticker of Pip centered cleanly in frame, showing round face, wide-set 10-and-2 ears, gentle smile, the top of Pip's [THEME] outfit/hat, and the corner of the signature chamfered price tag peeking up near the chin. Generous even margin around silhouette so it crops cleanly inside a circle or rounded square badge. Isolated on a completely flat solid [WHITE #FFFFFF / BLACK #000000] background. Aspect ratio 1:1.`

### 7. Icon Concept Exploration Prompt *(Raster Ideation Only — Hand-Coded SVG Is Final)*

- **3-Direction Icon Exploration Sheet (`16:9`)**:
  > `Minimalist flat app icon exploration sheet showing 3 distinct rounded-square app icon concepts side by side on a neutral light grey (#F3F5F8) background. Concept 1 (left): calm slate-blue (#566797) rounded square containing a bold upright white chamfered retail price tag with a top punch-hole and a chunky eucalyptus-green (#437560) downward arrow inside. Concept 2 (center): deep slate (#3F4F78) rounded square with a 45-degree tilted warm butter-yellow (#FFF2BF) price tag swooping downward with two clean motion notches. Concept 3 (right): slate-blue (#566797) rounded square with a crisp white magnifying glass framing a small amber (#E3A45D) price tag with a dark downward chevron. Ultra-bold geometric vector aesthetic, designed for extreme legibility at 16x16 pixels, zero gradients, zero 3D bevels, strictly no text or numbers. Aspect ratio 16:9.`

---

## F. Production Pipeline & Acceptance Checks

### 1. PNG-to-WebP / SVG Asset Workflow

1. **Lock Character Seed First**: Generate the `light` **Master 3/4 Reference** and **Turnaround Sheet** first. Approve proportions and face before generating any other theme or scene.
2. **Generate All Variants via Image-to-Image**: Supply the approved Master 3/4 Reference alongside each Theme/Scene prompt so Pip's ear placement, eye spacing, and smile never drift.
3. **Background Removal & Halo Cleanup**:
   - **Light-background themes (`light`, `pop`, `paper`, `bento`)**: Run `rembg` (`birefnet-general` model) or vector flood-fill on `#FFFFFF`/`#F1ECE0`, followed by a `1px` edge-defringe / alpha matte tighten so zero bright fringe appears on slightly tinted surfaces.
   - **Dark-background themes (`dark`, `console`)**: Strip `#000000` background with luminance/alpha matting (never hard-threshold without anti-aliasing) and verify zero black/grey box edges against `#111713` and `#000000`.
   - **SVG Trace Option (`console`, optionally `pop`)**: Trace clean 2–3 colour `console` artwork with `vtracer` / `potrace` -> optimize via `svgo` (often `< 6 KB`, razor-sharp at every DPI).
4. **Trim & Standardize Padding**: Auto-trim transparent pixels, then add a uniform **4% transparent margin** and fit inside exact `@2x` target canvases so theme switching never causes layout jumps.
5. **Resize & Compress to WebP (`@2x` Retina)**:

| Asset Key | Export Dimensions (`@2x`) | WebP Settings | Target Size |
| :--- | :--- | :--- | :--- |
| `hero-landing` | `560×440` | Lossy `q=84`, `alpha_q=92`, `-m 6` | `≤ 35 KB` |
| `hero-about` | `480×360` | Lossy `q=84`, `alpha_q=92`, `-m 6` | `≤ 30 KB` |
| `state-404` | `400×400` | Lossy `q=84`, `alpha_q=92`, `-m 6` | `≤ 22 KB` |
| `hero-auth`, `hero-pwa` | `320×320` | Lossy `q=84`, `alpha_q=92`, `-m 6` | `≤ 18 KB` |
| `empty-tracked`, `empty-compare` | `240×240` | Lossy `q=82`, `alpha_q=90`, `-m 6` | `≤ 14 KB` |
| `sticker-head` | `80×80` | Lossy `q=82`, `alpha_q=90`, `-m 6` | `≤ 5 KB` |

*(Reference CLI pattern: `sharp` / ImageMagick resize with Lanczos3 -> `cwebp -q 84 -alpha_q 92 -m 6 input.png -o output.webp`; for icons, rasterize `icon.svg` at `16/32/48/128/180/192/512` and `icon-maskable-512` with `rx="0"`.)*

### 2. Directory & Naming Convention (`public/mascot/`)

```text
public/
  favicon.svg                  # Primary Drop Tag SVG (rx="7")
  icon-192.png                 # Rendered from favicon.svg
  icon-512.png                 # Rendered from favicon.svg
  icon-maskable-512.png        # Rendered from Drop Tag SVG (rx="0", 80% safe zone)
  apple-touch-icon.png         # 180x180 rendered with rx="0" (iOS masks automatically)
  mascot/
    light/
      hero-landing.webp
      hero-auth.webp
      hero-about.webp
      hero-pwa.webp
      state-404.webp
      empty-tracked.webp
      empty-compare.webp
      sticker-head.webp
    dark/                      # Identical filenames
    pop/                       # Identical filenames
    paper/                     # Identical filenames
    console/                   # Identical filenames (.svg or .webp)
    bento/                     # Identical filenames
```

- **Theme Resolution**: Map `system` to the resolved OS theme (`light` or `dark`) — never create a `public/mascot/system/` folder.
- **Phased Rollout Friendly**: Phase 1 can ship `sticker-head` + `hero-landing` across all 6 visual themes while secondary states (`empty-*`, `hero-pwa`, `hero-about`) fall back cleanly to `light` or `dark` by base polarity until themed variants are added.

### 3. Acceptance Checklist (Definition of Done)
- [ ] **Icon Legibility**: Drop Tag is unmistakable as a price tag + downward arrow at `16×16` in Chrome/Firefox/Safari tabs and extension toolbar; no clipping under circular/squircle/teardrop Android maskable tests.
- [ ] **Brand Mark Swap**: `ChartNoAxesCombined` is replaced with the inline `currentColor` Drop Tag SVG; inherits every theme cleanly without breaking top-bar alignment.
- [ ] **Zero Halo / Seam Check**: Every mascot WebP inspected directly on its theme's actual background token (`#f3f5f8`, `#111713`, `#fffdf5`, `#f1ece0`, `#000000`, `#fbf8f3`) — zero white/grey fringe, zero clipped shadows.
- [ ] **Anatomy & Cleanliness QA**: Zero AI-generated text, numbers, watermarks, extra toes/paws, or mismatched ear geometry across all 6 themes.
- [ ] **Strict Card Invariance**: Mobile (`375px`) product card height, density, and tap targets are byte-for-byte unaffected by visual/mascot additions; top-right header controls remain uncluttered.
- [ ] **Performance & Motion**: First mobile load decorative/mascot weight `≤ 40 KB`; every `<img>` has explicit `width`/`height` (`CLS = 0`); below-fold assets use `loading="lazy"`; toggling `prefers-reduced-motion: reduce` stops all animations cleanly.
