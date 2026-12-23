import { describe, expect, it } from 'vitest';

import {
  buildGeminiPrompt,
  buildWatchlist,
  classifySignal,
  filterNewItems,
  parseGeminiResponse,
  parseRssFeed,
  pruneSeenState,
  renderAlertEmail
} from './watcherCore.mjs';

const sampleBoard = {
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
      castingName: 'BMW M3',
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

describe('diecast AU watcher core', () => {
  it('builds watchlist from coming waves and newest released waves', () => {
    const wl = buildWatchlist(sampleBoard);
    expect(wl.comingWaves.map((w) => w.caseOrMix)).toEqual(['Case E', 'Case F']);
    expect(wl.recentOutWaves.map((w) => w.caseOrMix)).toEqual(['Case C', 'Case B']);
  });

  it('parses RSS 2.0 with CDATA and HTML entities', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0"><channel>
        <item>
          <title><![CDATA[Hot Wheels 2027 Pantone &amp; Mix 2]]></title>
          <link>https://hwheadline.com/pantone-mix-2/?utm_source=rss</link>
          <pubDate>Sat, 19 Dec 2026 10:00:00 GMT</pubDate>
          <description><![CDATA[<p>Closer look at the &#39;88 Starion &amp; chase!</p>]]></description>
        </item>
      </channel></rss>`;
    const items = parseRssFeed(xml, 'HWheadline');
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe('Hot Wheels 2027 Pantone & Mix 2');
    expect(items[0].url).toBe('https://hwheadline.com/pantone-mix-2');
    expect(items[0].snippet).toBe("Closer look at the '88 Starion & chase!");
    expect(items[0].publishedAt).toBe('2026-12-19T10:00:00.000Z');
  });

  it('parses Atom feeds', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <feed xmlns="http://www.w3.org/2005/Atom">
        <entry>
          <title>2027 Case E preview</title>
          <link rel="alternate" href="https://example.com/2027-e" />
          <published>2026-12-20T01:00:00Z</published>
          <summary>New STH revealed.</summary>
        </entry>
      </feed>`;
    const items = parseRssFeed(xml, 'Example');
    expect(items).toHaveLength(1);
    expect(items[0].url).toBe('https://example.com/2027-e');
    expect(items[0].title).toBe('2027 Case E preview');
  });

  it('classifies Perth vs East Coast AU sightings and rejects US false alarms', () => {
    const wl = buildWatchlist(sampleBoard);

    const perth = classifySignal(
      { source: 'r/HotWheels', title: 'Found 2027 Case E at Kmart Cannington Perth!', snippet: '' },
      wl
    );
    expect(perth.keep).toBe(true);
    expect(perth.kind).toBe('au_sighting');
    expect(perth.region).toBe('perth');
    expect(perth.stores).toContain('Kmart');
    expect(perth.matchedWaves.some((m) => m.includes('Case E'))).toBe(true);

    const melb = classifySignal(
      { source: 'r/HotWheels', title: 'Big W Melbourne just put out 2027 C case bins', snippet: '' },
      wl
    );
    expect(melb.keep).toBe(true);
    expect(melb.kind).toBe('au_sighting');
    expect(melb.region).toBe('east_coast');
    expect(melb.stores).toContain('Big W');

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

  it('dedupes seen items, drops stale posts, and prunes old state', () => {
    const nowMs = Date.parse('2026-12-23T00:00:00Z');
    const seen = {
      'url:https://example.com/old-seen': '2026-12-20T00:00:00.000Z',
      'url:https://example.com/ancient': '2026-09-01T00:00:00.000Z'
    };
    const items = [
      { title: 'Already seen', url: 'https://example.com/old-seen', publishedAt: '2026-12-21T00:00:00Z' },
      { title: 'Too old', url: 'https://example.com/stale', publishedAt: '2026-11-01T00:00:00Z' },
      { title: 'Fresh', url: 'https://example.com/fresh', publishedAt: '2026-12-22T00:00:00Z' },
      { title: 'Fresh dup', url: 'https://example.com/fresh?utm_campaign=x', publishedAt: '2026-12-22T00:00:00Z' }
    ];
    const fresh = filterNewItems(items, seen, 14, nowMs);
    expect(fresh.map((i) => i.title)).toEqual(['Fresh']);

    const pruned = pruneSeenState(seen, 60, nowMs);
    expect(Object.keys(pruned)).toEqual(['url:https://example.com/old-seen']);
  });

  it('builds a compact Gemini prompt and parses fenced or bare JSON safely', () => {
    const wl = buildWatchlist(sampleBoard);
    const prompt = buildGeminiPrompt(wl, [{ source: 'HWheadline', title: '2027 Case E', url: 'https://a.test/e', classification: { kind: 'new_leak' } }], '2026-12-23');
    expect(prompt).toContain('Case E');
    expect(prompt).toContain('Perth/WA');

    const fenced = '```json\n{"auSightings":[{"region":"perth","wave":"2027 Case E","stores":["Kmart"],"summaryZh":"珀斯已看到","sourceTitle":"Post","sourceUrl":"https://reddit.com/r/HotWheels/1","publishedDate":"2026-12-22","confidence":"high"}],"newLeaks":[]}\n```';
    const parsed = parseGeminiResponse(fenced, [{ web: { uri: 'https://reddit.com/r/HotWheels/1' } }]);
    expect(parsed.auSightings).toHaveLength(1);
    expect(parsed.auSightings[0].grounded).toBe(true);
    expect(parsed.auSightings[0].region).toBe('perth');

    expect(parseGeminiResponse('not json at all')).toEqual({ auSightings: [], newLeaks: [] });
  });

  it('renders HTML-escaped alert email for both sightings and test mode', () => {
    const mail = renderAlertEmail({
      dateIso: '2026-12-23',
      auSightings: [
        {
          region: 'east_coast',
          wave: '2027 Case D',
          stores: ['Kmart'],
          summaryZh: 'Melbourne <script>alert(1)</script> 出现',
          sourceTitle: 'Found <D>',
          sourceUrl: 'https://reddit.com/r/HotWheels/abc',
          publishedDate: '2026-12-22'
        }
      ],
      newLeaks: [],
      sourcesUsed: ['HWheadline', 'Reddit'],
      isTest: false
    });
    expect(mail.subject).toContain('2027 Case D');
    expect(mail.html).not.toContain('<script>');
    expect(mail.html).toContain('&lt;script&gt;');
    expect(mail.text).toContain('【东岸已上架·珀斯预警】');

    const testMail = renderAlertEmail({
      dateIso: '2026-12-23',
      auSightings: [],
      newLeaks: [],
      sourcesUsed: ['HWheadline'],
      isTest: true
    });
    expect(testMail.subject).toContain('测试');
    expect(testMail.text).toContain('测试/状态邮件');
  });
});
