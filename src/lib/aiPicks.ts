import { generateText, Output } from 'ai';
import { z } from 'zod';

import { clampReason, MAX_REASON_LENGTH, type RulePick } from '@/lib/picks';

export const DEFAULT_AI_PICKS_MODEL = 'google/gemini-2.5-flash-lite';
export const MAX_AI_PICKS = 8;
export const AI_PICKS_TIMEOUT_MS = 8_000;

export type AiPickCandidate = {
  itemId: string;
  name: string;
  pack: string;
};

export type AiRerankOptions = {
  productNames: readonly string[];
  candidates: readonly AiPickCandidate[];
  limit?: number;
};

export const aiPicksSchema = z.object({
  picks: z.array(
    z.object({
      itemId: z.string(),
      reason: z.string().max(MAX_REASON_LENGTH)
    })
  )
});

export function filterAiPicks(
  rawPicks: readonly { itemId: string; reason: string }[],
  candidates: readonly AiPickCandidate[],
  limit = MAX_AI_PICKS
): RulePick[] | null {
  const cap = Math.min(Math.max(0, Math.floor(limit)), MAX_AI_PICKS);
  if (cap === 0 || candidates.length === 0) return null;

  const allowedIds = new Set(candidates.map((candidate) => candidate.itemId));
  const seen = new Set<string>();
  const valid: RulePick[] = [];

  for (const entry of rawPicks) {
    const itemId = typeof entry?.itemId === 'string' ? entry.itemId.trim() : '';
    if (!itemId || !allowedIds.has(itemId) || seen.has(itemId)) continue;

    const reason = typeof entry?.reason === 'string' ? clampReason(entry.reason) : '';
    if (!reason) continue;

    seen.add(itemId);
    valid.push({ itemId, reason });
    if (valid.length >= cap) break;
  }

  return valid.length > 0 ? valid : null;
}

function buildPrompt(
  productNames: readonly string[],
  candidates: readonly AiPickCandidate[],
  targetCount: number
): string {
  const tracked = productNames
    .map((name) => name.replace(/\s+/g, ' ').trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, 40);

  const trackedLine = tracked.length > 0 ? tracked.join('; ') : 'none yet';
  const candidateLines = candidates
    .map((candidate) => `${candidate.itemId} | ${candidate.name} | ${candidate.pack}`)
    .join('\n');

  return [
    `Choose up to ${targetCount} items from Candidates for this Australian shopper, best first.`,
    'Only use itemIds listed in Candidates. Give each a short plain-English reason (max 40 chars, no emoji).',
    `Tracked: ${trackedLine}`,
    'Candidates (itemId | name | pack):',
    candidateLines
  ].join('\n');
}

/**
 * Re-rank rule-based catalogue candidates with a cheap model via Vercel AI Gateway.
 * Sends only product names and candidate metadata (no user IDs, URLs or emails).
 * Returns null on any error, timeout, or empty valid output so the caller falls back to rules.
 */
export async function aiRerank({
  productNames,
  candidates,
  limit = MAX_AI_PICKS
}: AiRerankOptions): Promise<RulePick[] | null> {
  const cap = Math.min(Math.max(0, Math.floor(limit)), MAX_AI_PICKS);
  if (cap === 0 || candidates.length === 0) return null;

  const model = (process.env.AI_PICKS_MODEL || '').trim() || DEFAULT_AI_PICKS_MODEL;
  const prompt = buildPrompt(productNames, candidates, cap);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AI_PICKS_TIMEOUT_MS);

  try {
    const result = await generateText({
      model,
      output: Output.object({ schema: aiPicksSchema }),
      prompt,
      maxRetries: 0,
      abortSignal: controller.signal
    });

    const rawPicks = result?.output?.picks;
    if (!Array.isArray(rawPicks)) return null;
    return filterAiPicks(rawPicks, candidates, cap);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
