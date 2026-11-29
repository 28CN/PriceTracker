# Picked for you

**Picked for you** suggests untracked products from the curated starter-pack catalogue (`src/data/catalogue.json`) based on what a shopper already tracks. It works without any AI credentials by default and can optionally re-rank and explain suggestions with a small model through the Vercel AI Gateway.

## How it works

1. `GET /api/catalogue/picks` authenticates the signed-in viewer via `getApiAuth` (the read-only sample list can view picks, with add buttons disabled in the UI).
2. It reads the viewer's tracked product names and shop URLs (scoped by `owner_id` with RLS) and asks `rulePicks()` (`src/lib/picks.ts`) for up to 20 deterministic candidates.
3. If `AI_PICKS_ENABLED=1` is set and the viewer is within the per-user AI limit (10 calls/hour via `consumeAuthRateLimit` on bucket `write`, key `<userId>:picks`, fail-closed), `aiRerank()` (`src/lib/aiPicks.ts`) re-ranks the 20 candidates and returns up to 8 picks with short reasons.
4. On any error, timeout (8 s), rate limit, or empty/invalid response, the route falls back silently to the top 8 rule-based picks.
5. Responses are private and cached for 5 minutes (`Cache-Control: private, max-age=300`).
6. Tapping **+** on a card posts `{ itemIds: [id], category: null }` to `POST /api/catalogue/track`, shows **Added**, and refreshes page data.

## Rule-based scoring (`src/lib/picks.ts`)

Items already on the user's list (matched by normalised URL via `cleanHttpUrl` or near-identical title) are skipped. Remaining catalogue items are scored deterministically in three tiers:

1. **Shared brand** (highest): leading brand words from tracked titles (e.g. `Makita`, `Hot Wheels`, `Arnott's`, ignoring generic words and shop house brands). Reason: `You track <Brand>`.
2. **Same pack** (high): packs the user already tracks items from, matched by tracked URL or name similarity using `src/lib/searchMatch.ts`. Reason: `More from <Pack>`.
3. **Popular everyday staples** (fallback for empty or small lists): round-robin across `dairy`, `paper`, `pantry`, and `household`. Reason: `Popular staple`.

All reasons are plain English and capped at 40 characters.

## Configuration

| Environment variable | Default | Purpose |
| --- | --- | --- |
| `AI_PICKS_ENABLED` | unset (off) | Set to `1` to enable AI re-ranking via Vercel AI Gateway. Any other value uses rules only. |
| `AI_PICKS_MODEL` | `google/gemini-2.5-flash-lite` | Plain `provider/model` Gateway model ID passed to `generateText` with `Output.object`. |

Gateway authentication uses Vercel OIDC in production or `AI_GATEWAY_API_KEY` locally. The application code never reads or logs either credential.

## Privacy and safety

- **Product names only:** when AI re-ranking is enabled, only the user's tracked product names (capped at 40 titles, 80 chars each) and the 20 candidate catalogue entries (`itemId`, `name`, `pack`) are sent to the model. No user IDs, emails, tracked URLs, or prices are ever sent.
- **Strict allow-list:** every `itemId` returned by the model is checked against the 20 rule candidates; unknown or duplicate IDs are discarded before responding.
- **No extra writes on read:** `GET /api/catalogue/picks` never mutates user products. Tracking a suggestion goes through `POST /api/catalogue/track`, which validates IDs strictly against `catalogue.json` and enforces `getWritableApiAuth`.
