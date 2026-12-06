# Coles price source investigation

Date: 2026-12-06  
Result: **No workable, unblocked public source exists.** No crawler changes were made.

## Goal

Check whether Coles exposes a legitimate, unblocked, public endpoint to read a product's current price from a `coles.com.au` URL or SKU — the same pattern that restored Kmart in PR #82 (where Kmart's front-end calls Constructor.io at `ac.cnstrc.com` directly using a public client key, outside Akamai).

## Why Kmart's pattern does not transfer to Coles

- Kmart's browser code queries a third-party search CDN (`ac.cnstrc.com`) directly; each SKU lookup returns ~2 KB of JSON with no WAF or bot challenge.
- Coles does not publish an official public product/price API, and proxies its search and product layers (Coveo search, Azure APIM BFF, and GraphQL) behind its own domains (`www.coles.com.au`, `apigw.coles.com.au`, `shop.coles.com.au`), all fronted by **Imperva (Incapsula)** bot mitigation.

## What was probed

All probes were run politely from this Linux box on 2026-12-06 with plain HTTPS `GET` requests (`urllib.request` / `curl`), desktop Chrome `User-Agent`, no login, and no attempt to solve or wait out anti-bot challenges.

| Candidate | Endpoint tested | Observed result | Usable? |
| --- | --- | --- | --- |
| Coles web PDP | `https://www.coles.com.au/product/vegemite-spread-380g-5998852` | HTTP 200, 212 B HTML `/_Incapsula_Resource` JS challenge (`X-Iinfo: ... B10(11,3405730,0) U5`) | No — blocked on request #1 |
| Coles `robots.txt` | `https://www.coles.com.au/robots.txt` | HTTP 200, same 212 B `/_Incapsula_Resource` challenge | No — whole host is Imperva-walled |
| Coles web BFF | `https://www.coles.com.au/api/bff/products/5998852?storeId=0584` and `/api/bff/products/search?storeId=0584&searchTerm=5998852` | HTTP 200, same 212 B `/_Incapsula_Resource` challenge; also requires an Azure APIM `subscription-key` from the gated page's runtime config | No — Imperva-walled + requires runtime subscription key |
| Coles GraphQL | `https://www.coles.com.au/api/graphql` | HTTP 200, same 212 B `/_Incapsula_Resource` challenge | No — Imperva-walled |
| Coles mobile app BFF | `https://apigw.coles.com.au/digital/colesappbff/v2/products/search/suggestions?term=vegemite` and `/v3/products/5998852?storeId=0584` | HTTP 403 HTML Imperva bot block (`X-Iinfo: ... B15(12,...) U24`); also requires a mobile `Ocp-Apim-Subscription-Key` | No — Imperva 403 + app key required |
| Legacy customer API host | `https://api.coles.com.au/` and `/customer/v1/coles/products/5998852` | TLS handshake closed by peer (`SSL: UNEXPECTED_EOF_WHILE_READING`, `curl` exit 35) | No — unreachable |
| Catalogues subdomain | `https://catalogues.coles.com.au/` | TLS handshake closed by peer (`SSL: UNEXPECTED_EOF_WHILE_READING`, `curl` exit 35) | No — unreachable |
| Legacy WebSphere Search REST | `https://shop.coles.com.au/search/resources/store/20601/productview/{sku}P` | Returns live JSON for 5 requests, then Imperva `Pardon Our Interruption` on request #6 (details below) | No — Imperva-gated + unreliable legacy endpoint |
| SaleFinder | `https://webapi.salefinder.com.au/api/retailer/coles` | HTTP 404 (empty body). Even where SaleFinder powers Coles catalogue widgets, it only lists weekly catalogue specials, not everyday shelf prices for arbitrary SKUs | No — specials only, no full SKU lookup |
| Open Food Facts Open Prices | `https://prices.openfoodfacts.org/api/v1/prices?product_code=9300650018945&size=5` | HTTP 200 JSON (`{"items": [], "total": 0}`) | No — crowdsourced, keyed by EAN barcode (not Coles SKU), sparse AU coverage |
| Third-party search / UGC vendors | Coveo, Bazaarvoice, Constructor.io, Algolia | Coles routes Coveo server-side through `www.coles.com.au`; Bazaarvoice serves reviews only (no prices); no public Constructor.io or Algolia catalogue endpoint exists for Coles | No |

## Closer look at `shop.coles.com.au` (legacy WebSphere endpoint)

`https://shop.coles.com.au/search/resources/store/20601/productview/{sku}P` was the only Coles-hosted endpoint that returned live product JSON without authentication:

- Sample live responses on 2026-12-06:
  - `5998852P` (Vegemite Spread 380g): `p1={"l4": "7.7", "o": "7.7"}` ($7.70)
  - `329607P` (Arnott's Tim Tam 200g): `p1={"l4": "6.0", "o": "6.0"}` ($6.00)
  - `2229716P` (Hot Wheels Super Rig): `p1={"l4": "14.0", "o": "11.2"}`, `oed="Fri Dec 25 10:59:59 AEDT 2026"`, `t1="S_0"` ($11.20 on special, was $14.00)
- Companion endpoints on `shop.coles.com.au` did not work for SKU lookup: `productview/bySearchTerm/5998852` returned 0 results, `productview/byPartNumber/5998852P` returned HTTP 404, and `online/COLESAUS/ProductDisplay?productId=5998852` returned HTTP 400 (`Generic Application Error Test JSP`).

Despite returning live prices on the first few calls, this endpoint is **not a workable crawler source**:

1. **Imperva still blocks it after 5 requests.** Responses carry `X-CDN: Imperva`. In two separate sequential runs spaced 3 seconds apart — first without cookies, then with a standard `http.cookiejar.CookieJar` sending back the 3 Imperva cookies (`visid_incap_*` / `incap_ses_*`) — requests #1–#5 succeeded and **request #6** (plus every request after it) returned HTTP 200 HTML `Pardon Our Interruption` (5,996 bytes, `X-Iinfo: ... B10(14,0,0) U5`). Even the demo account tracks 9 Coles links, so a normal crawl reliably trips the anti-bot challenge.
2. **Oversized, unreliable legacy payloads.** Single-product responses ranged from 44 KB to 1.34 MB uncompressed (dominated by a large `m3` array — e.g. `5998852P` was 871 KB, `9393015P` was 1.13 MB, `2858336P` was 1.34 MB), and `329414P` (Arnott's Lemon Crisp 250g) aborted mid-transfer with `IncompleteRead(491520 bytes read)`.
3. **Deprecated platform.** `shop.coles.com.au` is Coles's legacy IBM WebSphere Commerce backend (`wcsstore`), already superseded by the Next.js storefront at `www.coles.com.au`.

## Current state and operational notes

- `crawler/main.py` and `.github/workflows/crawl-prices.yml` are unchanged.
- Coles links remain covered by the scheduled local desktop crawl (`scripts/crawl-background.ps1` / `crawl-local.bat`, real Chrome over CDP on a residential IP), or by GitHub Actions only when `CRAWL_PROXY` is configured by the owner.
- Do not add private or extracted mobile/APIM keys to the repository, and do not add Imperva challenge workarounds. Revisit only if Coles publishes an official product feed or exposes an unblocked public search endpoint.
