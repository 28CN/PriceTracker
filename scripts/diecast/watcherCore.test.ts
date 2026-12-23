import { describe, expect, it } from 'vitest';

import {
  applyComingPromotions,
  buildAntigravityPrompt,
  buildGeminiPrompt,
  buildWatchlist,
  classifySignal,
  estimateGeminiCostUsd,
  extractInteractionResult,
  filterAlertableSightings,
  filterNewItems,
  normalizeWaveKey,
  parseGeminiResponse,
  parseRssFeed,
  pruneSeenState,
  recordAlertedWaves,
  renderAlertEmail,
  validateBoardJson
} from './watcherCore.mjs';

const sampleBoard = {
  version: 2,
  updatedAt: '2026-12-22',
  items: [
    {
      id: 'hw-2027-e-sth',
      brand: 'Hot Wheels',
      line: 'Mainline',
      year: 2027,
      caseOrMix: 'Case E',
      caseOrder: 5,
      castingName: "'88 Mitsubishi Starion",
      auStatus: 'coming'
    },
    {
      id: 'hw-2027-f-sth',
      brand: 'Hot Wheels',
      line: 'Mainline',
      year: 2027,
      caseOrMix: 'Case F',
      caseOrder: 6,
      castingName: 'Ferrari 12Cilindri',
      auStatus: 'coming'
    },
    {
      id: 'hw-2027-c-sth',
      brand: 'Hot Wheels',
      line: 'Mainline',
      year: 2027,
      caseOrMix: 'Case C',
      caseOrder: 3,
      castingName: 'Aston Martin DB5 Safari Edition',
      auStatus: 'out'
    },
    {
      id: 'hw-2027-b-sth',
      brand: 'Hot Wheels',
      line: 'Mainline',
      year: 2027,
      caseOrMix: 'Case B',
      caseOrder: 2,
      castingName: 'BMW M4 GT3',
      auStatus: 'out'
    },
    {
      id: 'hw-2027-a-sth',
      brand: 'Hot Wheels',
      line: 'Mainline',
      year: 2027,
      caseOrMix: 'Case A',
      caseOrder: 1,
      castingName: "'64 Lincoln Continental",
      auStatus: 'out'
    }
  ]
};

describe('diecast AU watcher core V2', () => {
  it('builds watchlist with canonical wave keys and outWaveKeys baseline', () => {
    const wl = buildWatchlist(sampleBoard);
    expect(wl.comingWaves.map((w) => w.caseOrMix)).toEqual(['Case E', 'Case F']);
    expect(wl.comingWaves[0].waveKey).toBe('hw-mainline-2027-e');
    expect(wl.comingWaves[0].boardWaveKey).toBe('Hot Wheels|Mainline|2027|Case E');
    expect(wl.recentOutWaves.map((w) => w.caseOrMix)).toEqual(['Case C', 'Case B']);
    expect(wl.outWaveKeys.has('hw-mainline-2027-c')).toBe(true);
    expect(wl.outWaveKeys.has('hw-mainline-2027-e')).toBe(false);
  });

  it('normalizes variant wave labels to canonical keys', () => {
    expect(normalizeWaveKey('2027 Case E')).toBe('hw-mainline-2027-e');
    expect(normalizeWaveKey('2027 Hot Wheels Mainline Case E')).toBe('hw-mainline-2027-e');
    expect(normalizeWaveKey('2027 E case')).toBe('hw-mainline-2027-e');
    expect(normalizeWaveKey('2027 Car Culture Mix A')).toBe('hw-car-culture-2027-mix-a');
    expect(normalizeWaveKey('2027 Pantone Mix 2')).toBe('hw-pantone-2027-mix-2');
  });

  it('parses RSS 2.0 with CDATA and HTML entities and Atom feeds', () => {
    const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0"><channel>
        <item>
          <title><![CDATA[Hot Wheels 2027 Pop Culture &amp; SS Georgie]]></title>
          <link>https://hwheadline.com/pop-culture-c/?utm_source=rss</link>
          <pubDate>Sat, 19 Dec 2026 10:00:00 GMT</pubDate>
          <description><![CDATA[<p>Paper boat &#39;IT&#39; &amp; Cobra Rattler!</p>]]></description>
        </item>
      </channel></rss>`;
    const items = parseRssFeed(rssXml, 'HWheadline');
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe('Hot Wheels 2027 Pop Culture & SS Georgie');
    expect(items[0].url).toBe('https://hwheadline.com/pop-culture-c');
    expect(items[0].snippet).toBe("Paper boat 'IT' & Cobra Rattler!");

    const atomXml = `<?xml version="1.0" encoding="UTF-8"?>
      <feed xmlns="http://www.w3.org/2005/Atom">
        <entry>
          <title>2027 Case E preview</title>
          <link rel="alternate" href="https://example.com/2027-e" />
          <published>2026-12-20T01:00:00Z</published>
          <summary>New STH revealed.</summary>
        </entry>
      </feed>`;
    expect(parseRssFeed(atomXml, 'Example', 'search')[0].kindHint).toBe('search');
  });

  it('detects high-value AU sightings including Superstar Speeders, RacerVerse, and SS Georgie', () => {
    const wl = buildWatchlist(sampleBoard);

    const perth = classifySignal(
      { source: 'r/HotWheels', title: 'Found 2027 Case E at Kmart Cannington Perth!', snippet: '' },
      wl
    );
    expect(perth.keep).toBe(true);
    expect(perth.kind).toBe('au_sighting');
    expect(perth.region).toBe('perth');
    expect(perth.isHighValue).toBe(true);
    expect(perth.matchedBoardKeys).toContain('Hot Wheels|Mainline|2027|Case E');

    const gnewsAu = classifySignal(
      {
        source: 'GoogleNews: r/HotWheels AU',
        kindHint: 'search',
        title: 'Found 2027 Case E at Kmart Melbourne - Reddit',
        snippet: ''
      },
      wl
    );
    expect(gnewsAu.keep).toBe(true);
    expect(gnewsAu.kind).toBe('au_sighting');
    expect(gnewsAu.region).toBe('east_coast');

    const gnewsNonAu = classifySignal(
      {
        source: 'GoogleNews: r/HotWheels 2027 AU',
        kindHint: 'search',
        title: '2027 Car Culture D case revealed - Reddit',
        snippet: ''
      },
      wl
    );
    expect(gnewsNonAu.keep).toBe(false);

    const ytStuntNoise = classifySignal(
      {
        source: 'GoogleNews: YouTube AU Diecast',
        kindHint: 'search',
        title: 'Hot Wheels Stunt Show Australia 2027 - YouTube',
        snippet: ''
      },
      wl
    );
    expect(ytStuntNoise.keep).toBe(false);

    const forzaNoise = classifySignal(
      {
        source: 'GoogleNews: YouTube AU Diecast',
        kindHint: 'search',
        title: 'This is Forza Horizon 3 in Australia - YouTube',
        snippet: ''
      },
      wl
    );
    expect(forzaNoise.keep).toBe(false);

    const speeders = classifySignal(
      { source: 'r/HotWheels', title: 'New Hot Wheels Superstar Speeders SpongeBob spotted at Big W Melbourne', snippet: '' },
      wl
    );
    expect(speeders.keep).toBe(true);
    expect(speeders.kind).toBe('au_sighting');
    expect(speeders.region).toBe('east_coast');
    expect(speeders.isHighValue).toBe(true);

    const georgie = classifySignal(
      { source: 'r/HotWheels', title: 'Toymate Sydney just pegged Pop Culture SS Georgie paper boat!', snippet: '' },
      wl
    );
    expect(georgie.keep).toBe(true);
    expect(georgie.isHighValue).toBe(true);

    const usWalmart = classifySignal(
      { source: 'r/HotWheels', title: 'Fresh 2027 Case E dump bin at Walmart in Seattle WA!', snippet: '' },
      wl
    );
    expect(usWalmart.keep).toBe(false);

    const ambiguousTarget = classifySignal(
      { source: 'r/HotWheels', title: 'Found 2027 C case at Target this morning', snippet: '' },
      wl
    );
    expect(ambiguousTarget.keep).toBe(false);

    // Global RSS leak is marked log-only (kind: 'new_leak'), never 'au_sighting'.
    const rssLeak = classifySignal(
      {
        source: 'HWheadline',
        kindHint: 'rss',
        title: '2027 Hot Wheels Pantone Series - Mix 2 Revealed',
        snippet: ''
      },
      wl
    );
    expect(rssLeak.keep).toBe(true);
    expect(rssLeak.kind).toBe('new_leak');
  });

  it('enforces wave-level zero-spam dedupe and Perth upgrade alerts', () => {
    const wl = buildWatchlist(sampleBoard);
    const alerted = {
      'hw-mainline-2027-e': {
        wave: '2027 Case E',
        firstSeenAt: '2026-12-20T00:00:00Z',
        lastSeenAt: '2026-12-20T00:00:00Z',
        stages: ['east_coast'],
        lastSourceUrl: 'https://reddit.com/r/HotWheels/melb-e'
      }
    };

    const incoming = [
      // Duplicate East Coast report for already-alerted 2027 Case E -> DROP
      {
        waveKey: 'hw-mainline-2027-e',
        wave: '2027 Case E',
        region: 'east_coast',
        confidence: 'high',
        sourceUrl: 'https://reddit.com/r/HotWheels/sydney-e'
      },
      // First Perth sighting of 2027 Case E -> KEEP
      {
        waveKey: 'hw-mainline-2027-e',
        wave: '2027 Case E',
        region: 'perth',
        confidence: 'high',
        sourceUrl: 'https://reddit.com/r/HotWheels/perth-e'
      },
      // Already "out" on board (2027 Case C), East Coast repeat -> DROP
      {
        waveKey: 'hw-mainline-2027-c',
        wave: '2027 Case C',
        region: 'east_coast',
        confidence: 'high',
        sourceUrl: 'https://reddit.com/r/HotWheels/melb-c'
      },
      // Already "out" on board (2027 Case C), first Perth sighting -> KEEP
      {
        waveKey: 'hw-mainline-2027-c',
        wave: '2027 Case C',
        region: 'perth',
        confidence: 'high',
        sourceUrl: 'https://reddit.com/r/HotWheels/perth-c'
      },
      // Low/medium confidence -> DROP
      {
        waveKey: 'hw-mainline-2027-f',
        wave: '2027 Case F',
        region: 'east_coast',
        confidence: 'medium',
        sourceUrl: 'https://reddit.com/r/HotWheels/rumour-f'
      },
      // Missing source URL -> DROP
      {
        waveKey: 'hw-mainline-2027-g',
        wave: '2027 Case G',
        region: 'east_coast',
        confidence: 'high',
        sourceUrl: ''
      }
    ];

    const kept = filterAlertableSightings(incoming, alerted, wl);
    expect(kept.map((x) => `${x.waveKey}:${x.stage}`)).toEqual([
      'hw-mainline-2027-e:perth',
      'hw-mainline-2027-c:perth'
    ]);

    const updated = recordAlertedWaves(alerted, kept, '2026-12-23T00:00:00Z');
    expect(updated['hw-mainline-2027-e'].stages).toEqual(['east_coast', 'perth']);
    expect(updated['hw-mainline-2027-c'].stages).toEqual(['perth']);
  });

  it('auto-promotes matched coming waves to out (Option B) and validates board JSON', () => {
    const res = applyComingPromotions(
      sampleBoard,
      [
        {
          waveKey: 'hw-mainline-2027-e',
          matchedBoardWaveKey: 'Hot Wheels|Mainline|2027|Case E',
          region: 'east_coast',
          confidence: 'high',
          sourceUrl: 'https://reddit.com/r/HotWheels/e'
        },
        {
          waveKey: 'hw-mainline-2027-f',
          matchedBoardWaveKey: 'Hot Wheels|Mainline|2027|Case F',
          region: 'east_coast',
          confidence: 'medium',
          sourceUrl: 'https://reddit.com/r/HotWheels/f'
        },
        {
          waveKey: 'hw-unknown-2027',
          matchedBoardWaveKey: 'NonExistent|Key|2027|X',
          region: 'east_coast',
          confidence: 'high',
          sourceUrl: 'https://reddit.com/r/HotWheels/x'
        }
      ],
      '2026-12-23'
    );

    expect(res.changed).toBe(true);
    expect(res.promotedWaveKeys).toEqual(['Hot Wheels|Mainline|2027|Case E']);
    expect(res.nextBoard.updatedAt).toBe('2026-12-23');
    expect(res.nextBoard.items.find((i: { id: string; auStatus: string }) => i.id === 'hw-2027-e-sth')?.auStatus).toBe('out');
    expect(res.nextBoard.items.find((i: { id: string; auStatus: string }) => i.id === 'hw-2027-f-sth')?.auStatus).toBe('coming');
    expect(sampleBoard.items.find((i) => i.id === 'hw-2027-e-sth')?.auStatus).toBe('coming');
    expect(validateBoardJson(res.nextBoard, sampleBoard.items.length)).toBe(true);
  });

  it('dedupes seen URLs and prunes expired state', () => {
    const nowMs = Date.parse('2026-12-23T00:00:00Z');
    const seen = {
      'url:https://example.com/old-seen': '2026-12-20T00:00:00.000Z',
      'url:https://example.com/ancient': '2026-09-01T00:00:00.000Z'
    };
    const fresh = filterNewItems(
      [
        { title: 'Seen', url: 'https://example.com/old-seen', publishedAt: '2026-12-21T00:00:00Z' },
        { title: 'Stale', url: 'https://example.com/stale', publishedAt: '2026-11-01T00:00:00Z' },
        { title: 'Fresh', url: 'https://example.com/fresh', publishedAt: '2026-12-22T00:00:00Z' }
      ],
      seen,
      14,
      nowMs
    );
    expect(fresh.map((i) => i.title)).toEqual(['Fresh']);
    expect(Object.keys(pruneSeenState(seen, 60, nowMs))).toEqual(['url:https://example.com/old-seen']);
  });

  it('builds Gemini prompt with boardWaveKeys and parses V2 response safely', () => {
    const wl = buildWatchlist(sampleBoard);
    const prompt = buildGeminiPrompt(wl, [], '2026-12-23', {});
    expect(prompt).toContain('key="Hot Wheels|Mainline|2027|Case E"');
    expect(prompt).toContain('Superstar Speeders');
    expect(prompt).toContain('SS Georgie');
    expect(prompt).toContain('NEVER invent URLs');

    const groundedPrompt = buildGeminiPrompt(wl, [], '2026-12-23', {}, true);
    expect(groundedPrompt).toContain('Use Google Search right now');
    expect(groundedPrompt).toContain('checkedSummaryZh');
    expect(groundedPrompt).toContain('recentAuProof');
    expect(groundedPrompt).not.toContain('Candidate items');
    expect(groundedPrompt).not.toContain('Kmart For The Win');

    const fenced =
      '```json\n{"checkedSummaryZh":"本次已检索澳洲 Reddit 与资讯站，暂无新增确认批次。","recentAuProof":[{"title":"Found 2027 Case C at Kmart Melbourne","url":"https://reddit.com/r/HotWheels/proof1","date":"2026-12-20"},{"title":"Bad URL","url":"javascript:alert(1)","date":"2026-12-20"},{"title":"","url":"https://reddit.com/r/HotWheels/empty"}],"auSightings":[{"waveKey":"hw-mainline-2027-e","matchedBoardWaveKey":"Hot Wheels|Mainline|2027|Case E","region":"perth","wave":"2027 Case E","valueReason":"Mainline STH/TH","stores":["Kmart"],"summaryZh":"珀斯已看到","sourceTitle":"Post","sourceUrl":"https://reddit.com/r/HotWheels/1","publishedDate":"2026-12-22","confidence":"high"}]}\n```';
    const parsed = parseGeminiResponse(fenced, [{ web: { uri: 'https://reddit.com/r/HotWheels/1' } }]);
    expect(parsed.auSightings).toHaveLength(1);
    expect(parsed.checkedSummaryZh).toContain('暂无新增确认批次');
    expect(parsed.recentAuProof).toEqual([
      {
        title: 'Found 2027 Case C at Kmart Melbourne',
        url: 'https://reddit.com/r/HotWheels/proof1',
        date: '2026-12-20'
      }
    ]);
    expect(parsed.auSightings[0].matchedBoardWaveKey).toBe('Hot Wheels|Mainline|2027|Case E');
    expect(parsed.auSightings[0].grounded).toBe(true);
    expect(parseGeminiResponse('invalid')).toEqual({
      auSightings: [],
      checkedSummaryZh: '',
      recentAuProof: []
    });
  });

  it('extracts queries, citations, text, and usage from Interactions API responses', () => {
    const res = extractInteractionResult({
      status: 'completed',
      steps: [
        { type: 'thought', summary: [{ type: 'text', text: 'Searching AU shelves...' }] },
        { type: 'google_search_call', arguments: { queries: ['Hot Wheels 2027 Kmart Australia', 'Matchbox Kmart Australia', 'Hot Wheels 2027 Kmart Australia'] } },
        { type: 'google_search_result', call_id: 's1', result: [] },
        {
          type: 'model_output',
          content: [
            {
              type: 'text',
              text: '{"checkedSummaryZh":"ok","recentAuProof":[],"auSightings":[]}',
              annotations: [
                { type: 'url_citation', url: 'https://www.reddit.com/r/HotWheels/comments/abc123/', title: 'reddit.com' },
                { type: 'url_citation', url: 'https://www.reddit.com/r/HotWheels/comments/abc123', title: 'reddit dup' },
                { type: 'url_citation', url: 'javascript:alert(1)', title: 'bad' }
              ]
            }
          ]
        }
      ],
      usage: {
        total_input_tokens: 1200,
        total_output_tokens: 200,
        total_thought_tokens: 100,
        total_tokens: 1500
      }
    });
    expect(res.status).toBe('completed');
    expect(res.stepTypes).toEqual(['thought', 'google_search_call', 'google_search_result', 'model_output']);
    expect(res.webSearchQueries).toEqual(['Hot Wheels 2027 Kmart Australia', 'Matchbox Kmart Australia']);
    expect(res.citations).toEqual([{ url: 'https://www.reddit.com/r/HotWheels/comments/abc123', title: 'reddit.com' }]);
    expect(res.text).toBe('{"checkedSummaryZh":"ok","recentAuProof":[],"auSightings":[]}');
    expect(res.usage?.total_tokens).toBe(1500);
  });

  it('renders V2 email with auto-promoted section, uncurated section, HTML escaping, and copyable Antigravity prompt', () => {
    const promoted = [
      {
        region: 'east_coast',
        wave: '2027 Case E',
        valueReason: 'Mainline STH/TH',
        stores: ['Kmart'],
        summaryZh: 'Melbourne <script>x</script> 出现',
        sourceTitle: 'Found <E>',
        sourceUrl: 'https://reddit.com/r/HotWheels/e',
        publishedDate: '2026-12-22'
      }
    ];
    const uncurated = [
      {
        region: 'perth',
        wave: '2027 Superstar Speeders Mix 1',
        valueReason: 'SpongeBob collab',
        stores: ['Big W'],
        summaryZh: '珀斯已上货',
        sourceTitle: 'Speeders found',
        sourceUrl: 'https://reddit.com/r/HotWheels/sp',
        publishedDate: '2026-12-23'
      }
    ];

    const copyPrompt = buildAntigravityPrompt(uncurated, promoted);
    expect(copyPrompt).toContain('2027 Superstar Speeders Mix 1');
    expect(copyPrompt).toContain('2027 Case E');

    const mail = renderAlertEmail({
      dateIso: '2026-12-23',
      promotedSightings: promoted,
      uncuratedSightings: uncurated,
      sourcesUsed: ['Gemini Google Search'],
      isTest: false,
      comingCount: 12
    });
    expect(mail.subject).toContain('珀斯现身');
    expect(mail.html).not.toContain('<script>');
    expect(mail.html).toContain('&lt;script&gt;');
    expect(mail.html).toContain('已自动更新上线到 /hunt');
    expect(mail.html).toContain('一键复制给 Antigravity');

    const testMail = renderAlertEmail({
      dateIso: '2026-12-23',
      promotedSightings: [],
      uncuratedSightings: [],
      sourcesUsed: ['HWheadline'],
      isTest: true,
      comingCount: 12
    });
    expect(testMail.subject).toContain('零骚扰模式已就绪');
    expect(testMail.text).toContain('12 批');
  });

  it('estimates Gemini token cost accurately including thought tokens (camelCase and snake_case)', () => {
    const est = estimateGeminiCostUsd('gemini-3.5-flash-lite', {
      promptTokenCount: 1500,
      candidatesTokenCount: 300,
      thoughtsTokenCount: 200
    });
    expect(est.inputTokens).toBe(1500);
    expect(est.outputTokens).toBe(300);
    expect(est.thoughtTokens).toBe(200);
    expect(est.totalTokens).toBe(2000);
    // (1500 * 0.30 + 500 * 2.50) / 1e6 = 0.0017
    expect(est.estTokenUsd).toBe(0.0017);

    const estInteractions = estimateGeminiCostUsd('gemini-3.5-flash-lite', {
      total_input_tokens: 1000,
      total_output_tokens: 200,
      total_thought_tokens: 200,
      total_tokens: 1400
    });
    expect(estInteractions.inputTokens).toBe(1000);
    expect(estInteractions.outputTokens).toBe(200);
    expect(estInteractions.thoughtTokens).toBe(200);
    expect(estInteractions.totalTokens).toBe(1400);
    // (1000 * 0.30 + 400 * 2.50) / 1e6 = 0.0013
    expect(estInteractions.estTokenUsd).toBe(0.0013);
  });
});
