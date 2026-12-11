# Follow a series

Follow a series or keyword (for example `Hot Wheels Premium`, `Car Culture`, `Matchbox Moving Parts`, or `Makita 18V`) to surface new matching products in Australian shops automatically.

## How it works

1. Follows reuse `public.deal_brand_prefs` (`state = 'follow'`), so following a series also keeps matching OzBargain deals as before.
2. Each day, `scripts/finds/run.mjs` loads up to 40 distinct followed keys, searches supported shops, keeps products whose title contains all words of the key (case-insensitive, treating `hotwheels` as `hot wheels`), and stores matches in `public.series_finds`.
3. Existing rows keep their original `first_seen_at` and only refresh `last_seen_at`, `price`, and `image_url`.
4. New finds appear under **Follow a series** on `/add` and (when there are untracked finds from the last 14 days) in a compact **New in shops** card on the signed-in home page. Tapping **Track** adds the product to the user's **Followed** category and queues its first price check.

## Groups

Finds under **Follow a series** are grouped by derived product line (`src/lib/seriesGroups.ts`) using each title and followed key — for example **Car Culture**, **Fast & Furious**, **Boulevard**, **Team Transport**, **Silver Series**, **Pop Culture**, **Moving Parts**, **Collectors**, **Mainline**, or **Other** for unknown titles. Year, case letter, and wave/mix labels reuse `src/lib/caseWave.ts`.

- Within each group, finds are sorted newest first with counts for new (untracked) and already-tracked items (matched by normalised URL or exact title).
- On `/add`, groups render as collapsible sections with the first group that has new finds open by default and a bottom-left **Track all** button (two-tap inline confirm, capped at 10 per tap, running the single Track action sequentially with per-row progress and errors).
- On the home page, **New in shops** stays compact: up to 3 group summary headers with counts, the top 3 newest finds, and the **See all** link.

## Shops searched

- Woolworths
- Toyworld
- Target
- Bunnings
- Supercheap Auto
- Coles (searched last, paced between 6–12 seconds per request, and stopped for the rest of the run if an anti-bot challenge is returned)

Bunnings blocks GitHub's servers, so the daily check skips it; Bunnings prices still come from the price crawler run on the PC.

## Schedule

`.github/workflows/find-series.yml` runs once a day at **21:17 UTC** (07:17 Sydney AEST / 08:17 AEDT) and can also be started manually with `workflow_dispatch`.

## Auto-add limits

When a user turns on **Auto-add** for a followed series:

- Only finds first seen in the last **3 days** are considered.
- Already-tracked URLs (compared after URL normalisation) are skipped.
- At most **5 products per user per followed key per run** are added under the user's **Followed** category (created automatically if missing).
- Read-only demo accounts (`profiles.is_demo = true`) are always skipped.

## Running manually

Dry run without a database (prints matches and summary without writing):

```bash
FINDS_KEYS="hot wheels premium,matchbox moving parts" node scripts/finds/run.mjs --dry-run
```

Full run against Supabase:

```bash
SUPABASE_URL="https://your-project.supabase.co" \
SUPABASE_SERVICE_ROLE_KEY="..." \
node scripts/finds/run.mjs
```
