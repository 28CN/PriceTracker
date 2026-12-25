# Visual Asset Staging Pack

## 给 Ruoilin 的简短总结（18 Dec 2026）

Antigravity 定时任务生成的 23 张素材，我逐张看过并整理如下：

- **已用上 5 张**（去掉白底、裁紧、透明背景）：
  - Pip 喝茶 → Activity 页「最近 30 天没有新动态」的空状态
  - Pip 拿小车 → Collection 页空状态
  - Pip 拿油枪和地图 → Perth fuel 页「暂无油价」空状态
  - Bob 蜥蜴配沙漏和日历 → Price watch 页「本周没有需要处理的」空状态
  - Kip 鹦鹉拿望远镜 → Deals 页某个商店「暂无特价」的空状态（只在空状态出现，不影响平时的 Deals 列表）
- **保留 7 张作参考，不放进网站**：Kip 和 Bob 的角色标准图（以后生成新场景时当参考）、三个朋友合照、Pip 拿 Rottnest 雏菊、Pip 庆祝达标、Pip 靠着购物袋休息、一套小徽章图标。
- **删除 11 张**：4 张 Guide 重画版（看起来比线上版本更正面，第 2、3 步的靶子和图表在 Pip 右边，没有朝向标题，所以线上 Guide 图保持不变）；5 张主题背景图、1 张条纹边框、1 张图表小插画（会让页面变乱，或者和已用上的素材重复）。
- **摆放改版（v2）**：不再统一「图在上、字在下」居中堆叠。桌面上每处构图不同：Activity 的 Pip 站在卡片右下角（164px）；Collection 的 Pip 在左下角（184px）；Price watch 的 Bob 趴在左下边缘（150px）；Perth fuel 的 Pip 在文字右侧、略微倾斜（172px）；Deals 空状态的 Kip 从右下角探出来（112px）。手机上改为左右并排，图缩小到 68–112px，卡片不会明显变高，360px 宽也能正常阅读。所有图都朝向文字，没有镜像。
- 建议 20 日图片额度恢复后，定时任务**不要**再按原计划生成 Cycle 3 / Cycle 4 的素材，除非有一个明确的页面位置需要它。

---

Generated 15 Dec 2026 from `public/mascot/light.webp`, `docs/media/pip-pose-sheet-left.webp` and the Kip / Bob masters, following `ai-handoff/DESIGN-HANDBOOK.md` §9. Reviewed and sorted on 18 Dec 2026 (owner request t74u).

Applied copies live in `public/mascot/` as transparent, tightly cropped `@2x` WebP and are rendered through `src/components/PipArt.tsx`.

## Decisions (23 staged assets)

| File | Decision | Where / why |
| --- | --- | --- |
| `pip-activity-caught-up.webp` | **Applied** | Activity (`/activity`) empty state "Nothing new in the last 30 days." → `public/mascot/pip-activity-caught-up.webp` (295×360), 112 px desktop / 92 px phone |
| `pip-collector-car.webp` | **Applied** | Collection (`/collection`) empty states (nothing marked yet, demo list) → `public/mascot/pip-collector-car.webp` (296×360), 120 / 92 px |
| `pip-fuel-watch.webp` | **Applied** | Perth fuel (`/fuel`) empty state "No prices yet" → `public/mascot/pip-fuel-watch.webp` (335×360), 124 / 92 px |
| `bob-wait-for-sale.webp` | **Applied** | Price watch (`/watch`) empty state "Nothing to act on this week." → `public/mascot/bob-wait-for-sale.webp` (476×360), 104 / 92 px |
| `kip-deals-scout.webp` | **Applied** | Deals (`/deals`) empty state "No current deals …" only, beside the text → `public/mascot/kip-deals-scout.webp` (341×360), 84 / 68 px. Never in deal cards or the normal list |
| `friend-kip-parrot.webp` | Keep (reference) | Kip character master for future sidekick scenes; never shipped |
| `friend-bob-bobtail.webp` | Keep (reference) | Bob character master; similar pose to `bob-wait-for-sale` but without props, so kept as the plain hub |
| `trio-perth-friends.webp` | **Applied** | Guide / About (`/about`) quiet closing story card below the Guide grid → `public/mascot/trio-perth-friends.webp` (553×360), 116 px desktop / 92 px phone. Introduces Pip, Kip and Bob without altering the approved Guide layout |
| `pip-rottnest-daisy.webp` | **Applied** | How PriceTracker is built (`/about/built`) closing footer, left of `Made in Perth, WA · Guide · Privacy` (Pip faces 3/4 right toward the text) → `public/mascot/pip-rottnest-daisy.webp` (274×360), 84 px desktop / 68 px phone |
| `pip-goal-celebrate.webp` | Keep (spare) | Goal reached shows inside product cards / Activity rows, where decoration is not allowed |
| `pip-shop-resting.webp` | Keep (spare) | Paused-shop notes are small inline hints on cards and Deals; art there would add height to frequent pages |
| `ui-icon-badge-set.webp` | Keep (reference) | Style reference for icons; the UI already uses lucide icons, so no spot |
| `pip-guide-left-clear.webp` | **Deleted** | Guide Step 1 redraw is more front-facing than live `guide-step-1-left.webp` |
| `pip-guide-step2-left-clear.webp` | **Deleted** | More front-facing; bullseye moved to Pip's right, away from the heading |
| `pip-guide-step3-left-clear.webp` | **Deleted** | More front-facing; chart moved to Pip's right |
| `pip-guide-step4-left-clear.webp` | **Deleted** | No clearer left gaze than live `guide-step-4-left.webp` |
| `ui-deco-bg-light.webp` | **Deleted** | Patterned page backgrounds add clutter and fight the dense, readable layout |
| `ui-deco-bg-dark.webp` | **Deleted** | Same |
| `ui-deco-bg-bento.webp` | **Deleted** | Same |
| `ui-deco-bg-paper.webp` | **Deleted** | Same |
| `ui-deco-bg-pop.webp` | **Deleted** | Same |
| `ui-striped-borders.webp` | **Deleted** | Trim strips add decoration rows without helping reading |
| `ui-chart-spot-pack.webp` | **Deleted** | Object spots duplicate the character scenes now used in empty states; Compare is approved |

## Placement rules used

- Empty states of low-frequency pages only. Nothing inside product, deal or Picked for you cards; Tracking list, Deals list and Picked for you are unchanged.
- Cut the flat white background to transparency (checked on Dark and Console), crop tight to the drawing so each asset keeps its natural aspect ratio, no square tiles.
- Vary the rendered size by spot; smaller on phones (≤480 px). Explicit `width`/`height` keep layout stable.
- Pip and sidekicks face the content; no mirror flips.
