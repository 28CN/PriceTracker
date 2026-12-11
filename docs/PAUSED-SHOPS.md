# Paused shops

Date: 2026-12-11

Woolworths and Big W (along with BWS, Milkrun and Everyday Rewards) have been offline since 8 Dec 2026 following a cyber-attack, with no confirmed return date. Rather than hitting offline sites, filling logs with errors, or deleting saved history, both shops are paused behind one shared flag file at the repository root: `paused-shops.json`.

## What the flag does

`paused-shops.json` holds a single `paused` array using the codebase's canonical shop keys (`woolworths`, `bigw`; matching is case-insensitive and treats `Big W` / `BigW` as `bigw`):

```json
{
  "paused": [
    {
      "shop": "woolworths",
      "since": "2026-12-08",
      "reason": "Site offline after a cyber-attack"
    },
    {
      "shop": "bigw",
      "since": "2026-12-08",
      "reason": "Site offline after a cyber-attack"
    }
  ]
}
```

While a shop is listed:

- **Price crawler (`crawler/main.py`)**: skips all links for paused shops by default (even if `CRAWL_RETAILERS` names them). Zero requests, zero error or warning logs, no failed-check rows, and no `tracked_links` status updates. Prints at most one quiet info line (`Paused shops: ...`). Set `CRAWL_INCLUDE_PAUSED=1` only for a deliberate manual re-test.
- **Series finds and catalogue (`scripts/finds/`, `scripts/catalogue/`)**: skips paused shops with zero network fetches and zero error logs, preserving any stored data.
- **Website UI (`src/lib/pausedShops.ts`)**: keeps showing the last saved price and stale-price styling without hiding or deleting anything. Replaces `Checked <date>` / `Last seen <date>` with a quiet muted label (`Last price before the outage`) and an `InfoTip`, and suppresses `Unavailable` / `Checking soon` / `Not checked here` states for paused shops.

## How to re-enable

Re-enable Woolworths and Big W once their sites have been stable for a while (suggest at least a week with no outage news).

1. Test a single link first without editing the flag, if you want to be sure:
   ```bash
   CRAWL_INCLUDE_PAUSED=1 TEST_URL="https://www.woolworths.com.au/shop/productdetails/..." python crawler/main.py
   ```
2. Remove the shop entry from `paused-shops.json` (or empty the array to `{"paused": []}` to re-enable every paused shop).
3. Run one manual crawl (for example `CRAWL_RETAILERS=woolworths python crawler/main.py` or a full local run) and check a few tracked items to confirm prices and images update cleanly.
4. Merge the `paused-shops.json` change to `develop` and release as usual (`docs/RELEASE.md`).
