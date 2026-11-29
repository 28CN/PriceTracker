import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const generateText = vi.fn();

vi.mock('ai', async (importOriginal) => {
  const actual = await importOriginal<typeof import('ai')>();
  return {
    ...actual,
    generateText: (options: unknown) => generateText(options)
  };
});

import {
  aiRerank,
  DEFAULT_AI_PICKS_MODEL,
  filterAiPicks,
  type AiPickCandidate
} from './aiPicks';

const sampleCandidates: AiPickCandidate[] = [
  { itemId: 'a2-full-cream-milk-2l', name: 'a2 Full Cream Milk 2L', pack: 'Milk & dairy' },
  { itemId: 'bega-tasty-cheese-500g', name: 'Bega Tasty Cheese Block 500g', pack: 'Milk & dairy' },
  { itemId: 'makita-18v-5ah-battery', name: 'Makita 18V 5.0Ah Battery', pack: 'Makita tools' },
  { itemId: 'arnotts-shapes-bbq', name: "Arnott's Shapes Barbecue", pack: 'Snacks' }
];

describe('filterAiPicks', () => {
  it('keeps only known candidate ids, deduplicates, trims reasons, and caps at 8', () => {
    const manyCandidates: AiPickCandidate[] = Array.from({ length: 12 }, (_, idx) => ({
      itemId: `item-${idx}`,
      name: `Item ${idx}`,
      pack: 'Pantry'
    }));
    const raw = [
      { itemId: 'hallucinated-id', reason: 'Made up item' },
      ...manyCandidates.map((c, idx) => ({
        itemId: c.itemId,
        reason: idx === 0 ? '  Pairs well with your morning coffee  ' : `Good pick ${idx}`
      })),
      { itemId: 'item-0', reason: 'Duplicate entry' }
    ];

    const filtered = filterAiPicks(raw, manyCandidates, 12);
    expect(filtered).toHaveLength(8);
    expect(filtered![0]).toEqual({
      itemId: 'item-0',
      reason: 'Pairs well with your morning coffee'
    });
    expect(filtered!.every((p) => p.itemId !== 'hallucinated-id')).toBe(true);
    expect(new Set(filtered!.map((p) => p.itemId)).size).toBe(8);
  });

  it('drops blank reasons and clamps long reasons to 40 chars', () => {
    const filtered = filterAiPicks(
      [
        { itemId: 'a2-full-cream-milk-2l', reason: '   ' },
        {
          itemId: 'bega-tasty-cheese-500g',
          reason: 'This is a way too long explanation that exceeds forty characters easily'
        }
      ],
      sampleCandidates,
      8
    );

    expect(filtered).toHaveLength(1);
    expect(filtered![0].itemId).toBe('bega-tasty-cheese-500g');
    expect(filtered![0].reason.length).toBeLessThanOrEqual(40);
  });

  it('returns null when no valid candidate ids survive', () => {
    expect(
      filterAiPicks([{ itemId: 'unknown', reason: 'Nope' }], sampleCandidates, 8)
    ).toBeNull();
  });
});

describe('aiRerank', () => {
  beforeEach(() => {
    generateText.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('calls generateText with default gateway model, abortSignal, and only product names', async () => {
    vi.stubEnv('AI_PICKS_MODEL', '');
    generateText.mockResolvedValue({
      output: {
        picks: [
          { itemId: 'not-in-list', reason: 'Ignored' },
          { itemId: 'makita-18v-5ah-battery', reason: 'Spare battery for your drill' },
          { itemId: 'bega-tasty-cheese-500g', reason: 'Matches your dairy list' }
        ]
      }
    });

    const result = await aiRerank({
      productNames: ['Makita 18V Drill', 'Dairy Farmers Milk 2L'],
      candidates: sampleCandidates,
      limit: 8
    });

    expect(result).toEqual([
      { itemId: 'makita-18v-5ah-battery', reason: 'Spare battery for your drill' },
      { itemId: 'bega-tasty-cheese-500g', reason: 'Matches your dairy list' }
    ]);

    expect(generateText).toHaveBeenCalledTimes(1);
    const call = generateText.mock.calls[0][0] as {
      model: string;
      prompt: string;
      abortSignal: AbortSignal;
      output: unknown;
    };
    expect(call.model).toBe(DEFAULT_AI_PICKS_MODEL);
    expect(call.abortSignal).toBeInstanceOf(AbortSignal);
    expect(call.output).toBeDefined();
    expect(call.prompt).toContain('Makita 18V Drill');
    expect(call.prompt).toContain('Dairy Farmers Milk 2L');
    expect(call.prompt).not.toContain('http');
    expect(call.prompt).not.toContain('@');
  });

  it('uses AI_PICKS_MODEL env override when set', async () => {
    vi.stubEnv('AI_PICKS_MODEL', 'openai/gpt-4.1-mini');
    generateText.mockResolvedValue({
      output: {
        picks: [{ itemId: 'arnotts-shapes-bbq', reason: 'Matches your snacks' }]
      }
    });

    const result = await aiRerank({
      productNames: ["Arnott's Tim Tam"],
      candidates: sampleCandidates,
      limit: 4
    });

    expect(result).toEqual([{ itemId: 'arnotts-shapes-bbq', reason: 'Matches your snacks' }]);
    const call = generateText.mock.calls[0][0] as { model: string };
    expect(call.model).toBe('openai/gpt-4.1-mini');
  });

  it('returns null when generateText fails or throws', async () => {
    generateText.mockRejectedValue(new Error('Gateway timeout'));

    const result = await aiRerank({
      productNames: ['Makita 18V Drill'],
      candidates: sampleCandidates,
      limit: 8
    });

    expect(result).toBeNull();
  });

  it('returns null when model returns only unknown itemIds', async () => {
    generateText.mockResolvedValue({
      output: {
        picks: [{ itemId: 'invented-item', reason: 'Made up' }]
      }
    });

    const result = await aiRerank({
      productNames: ['Makita 18V Drill'],
      candidates: sampleCandidates,
      limit: 8
    });

    expect(result).toBeNull();
  });

  it('skips model call when candidates list is empty', async () => {
    const result = await aiRerank({
      productNames: ['Milk'],
      candidates: [],
      limit: 8
    });

    expect(result).toBeNull();
    expect(generateText).not.toHaveBeenCalled();
  });
});
