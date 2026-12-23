import { describe, expect, it } from 'vitest';

import {
  buildDailyPrompt,
  buildPortalSearchUrl,
  buildWeeklyPrompt,
  companyTitleKey,
  computeWeeklyStats,
  dedupeJobs,
  estimateGeminiCostUsd,
  extractInteractionResult,
  extractJobId,
  getAwstDateInfo,
  isGenericSearchUrl,
  normalizeUrl,
  parseDailyResponse,
  parseWeeklyResponse,
  pruneSeenState,
  recordDailyPush,
  recordWeeklyPush,
  renderDailyEmail,
  renderStepSummary,
  renderWeeklyEmail
} from './digestCore.mjs';

describe('WA Job Digest core', () => {
  it('converts UTC timestamps to AWST (UTC+8) weekday and daily/weekly mode', () => {
    // Saturday 2026-12-26 16:30 UTC === Sunday 2026-12-27 00:30 AWST
    const sunAwst = getAwstDateInfo(new Date('2026-12-26T16:30:00Z'));
    expect(sunAwst.dateIso).toBe('2026-12-27');
    expect(sunAwst.dateZh).toBe('2026年12月27日');
    expect(sunAwst.weekdayIndex).toBe(0);
    expect(sunAwst.weekdayZh).toBe('周日');
    expect(sunAwst.mode).toBe('weekly');

    // Sunday 2026-12-27 16:30 UTC === Monday 2026-12-28 00:30 AWST
    const monAwst = getAwstDateInfo(new Date('2026-12-27T16:30:00Z'));
    expect(monAwst.dateIso).toBe('2026-12-28');
    expect(monAwst.weekdayIndex).toBe(1);
    expect(monAwst.weekdayZh).toBe('周一');
    expect(monAwst.mode).toBe('daily');
  });

  it('extracts canonical job IDs and detects generic search URLs', () => {
    expect(extractJobId('https://www.seek.com.au/job/81234567?utm_source=test')).toBe('seek:81234567');
    expect(extractJobId('https://search.jobs.wa.gov.au/page.php?pageID=160&windowUID=0&AdvertID=371234')).toBe('wajobs:371234');
    expect(extractJobId('https://search.jobs.wa.gov.au/jobs/records-officer-perth-12345')).toBe('wajobs:records-officer-perth-12345');
    expect(extractJobId('https://au.indeed.com/viewjob?jk=abc123def456')).toBe('indeed:abc123def456');
    expect(extractJobId('https://www.linkedin.com/jobs/view/junior-it-support-4099887766/')).toBe('linkedin:4099887766');
    expect(extractJobId('https://au.jora.com/job/Admin-Officer-Perth-99a88b')).toBe('jora:admin-officer-perth-99a88b');

    expect(isGenericSearchUrl('https://www.seek.com.au/')).toBe(true);
    expect(isGenericSearchUrl('https://www.seek.com.au/jobs-in-information-communication-technology/in-Perth-WA')).toBe(true);
    expect(isGenericSearchUrl('https://www.seek.com.au/job/81234567')).toBe(false);
    expect(isGenericSearchUrl('https://au.indeed.com/jobs?q=admin&l=Perth')).toBe(true);
    expect(isGenericSearchUrl('https://au.indeed.com/viewjob?jk=abc123def456')).toBe(false);
    expect(isGenericSearchUrl('https://www.linkedin.com/jobs/search/?keywords=qa')).toBe(true);
    expect(isGenericSearchUrl('https://www.linkedin.com/jobs/view/4099887766')).toBe(false);
    expect(normalizeUrl('https://www.seek.com.au/job/81234567/?utm_source=x&ref=y#top')).toBe('https://www.seek.com.au/job/81234567');
  });

  it('deduplicates jobs by URL, extracted job ID, and company+title', () => {
    const nowMs = Date.parse('2026-12-23T00:00:00Z');
    const seen = {
      'url:https://www.seek.com.au/job/111111': { seenAt: '2026-12-20T00:00:00Z' },
      'id:seek:222222': { seenAt: '2026-12-20T00:00:00Z' },
      [`ct:${companyTitleKey('Acme Pty Ltd', 'Document Controller')}`]: { seenAt: '2026-12-20T00:00:00Z' }
    };

    const batch = [
      { titleEn: 'Role A', companyEn: 'Alpha', url: 'https://www.seek.com.au/job/111111?utm_campaign=a' },
      { titleEn: 'Role B', companyEn: 'Beta', url: 'https://au.seek.com/job/222222' },
      { titleEn: 'Document Controller', companyEn: 'Acme Australia', url: 'https://au.indeed.com/viewjob?jk=new999' },
      { titleEn: 'Fresh Role', companyEn: 'Gamma', url: 'https://www.seek.com.au/job/333333' },
      { titleEn: 'Fresh Role', companyEn: 'Gamma', url: 'https://www.seek.com.au/job/444444' }
    ];

    const res = dedupeJobs(batch, seen, 30, nowMs);
    expect(res.droppedCount).toBe(4);
    expect(res.freshJobs).toHaveLength(1);
    expect(res.freshJobs[0].titleEn).toBe('Fresh Role');
  });

  it('records daily/weekly pushes and prunes stale entries', () => {
    const oldState = {
      version: 1,
      updatedAt: '2026-10-01',
      seenJobs: {
        'id:seek:old': { seenAt: '2026-10-01T00:00:00Z', label: 'Old Job' },
        'id:seek:recent': { seenAt: '2026-12-20T00:00:00Z', label: 'Recent Job' }
      },
      weeklyLedger: [
        { dateIso: '2026-12-01', pushedAt: '2026-12-01T00:00:00Z', titleEn: 'Expired', companyEn: 'X' }
      ],
      usedIndustryTopics: ['topic-1'],
      usedTipTopics: ['tip-1']
    };

    const afterDaily = recordDailyPush(
      oldState,
      [{ priority: 1, matchScore: 86, commuteTagZh: '南区通勤', titleEn: 'Junior QA Tester', companyEn: 'WestTech', locationEn: 'Jandakot, WA', salaryEn: '$70k', url: 'https://www.seek.com.au/job/987654' }],
      '2026-12-23',
      'wa-gov-selection-criteria',
      '2026-12-23T00:15:00Z'
    );

    expect(afterDaily.seenJobs['id:seek:old']).toBeUndefined();
    expect(afterDaily.seenJobs['id:seek:recent']).toBeDefined();
    expect(afterDaily.seenJobs['id:seek:987654']).toBeDefined();
    expect(afterDaily.weeklyLedger).toHaveLength(1);
    expect(afterDaily.weeklyLedger[0].titleEn).toBe('Junior QA Tester');
    expect(afterDaily.usedTipTopics).toContain('wa-gov-selection-criteria');

    const afterWeekly = recordWeeklyPush(
      afterDaily,
      'henderson-marine-chain',
      [{ titleEn: 'Sunday Bonus', companyEn: 'PortCo', url: 'https://www.seek.com.au/job/555555' }],
      '2026-12-27',
      '2026-12-27T00:15:00Z'
    );
    expect(afterWeekly.usedIndustryTopics).toEqual(['topic-1', 'henderson-marine-chain']);
    expect(afterWeekly.seenJobs['id:seek:555555']).toBeDefined();

    const pruned = pruneSeenState(afterWeekly, 45, Date.parse('2026-12-28T00:00:00Z'));
    expect(pruned.weeklyLedger).toHaveLength(1);
  });

  it('extracts search queries, google_search_result URLs, url_citations, and snake_case usage', () => {
    const extracted = extractInteractionResult({
      status: 'completed',
      steps: [
        { type: 'google_search_call', arguments: { queries: ['seek perth junior qa', 'jobs wa records officer', 'seek perth junior qa'] } },
        {
          type: 'google_search_result',
          result: [
            { url: 'https://www.seek.com.au/job/777777?utm_source=g', title: 'Junior QA - Seek' }
          ]
        },
        {
          type: 'model_output',
          content: [
            {
              type: 'text',
              text: '{"jobs":[]}',
              annotations: [
                { type: 'url_citation', url: 'https://search.jobs.wa.gov.au/jobs/records-999', title: 'WA Gov Records' }
              ]
            }
          ]
        }
      ],
      usage: { total_input_tokens: 2000, total_output_tokens: 1000, total_thought_tokens: 200 }
    });

    expect(extracted.status).toBe('completed');
    expect(extracted.webSearchQueries).toEqual(['seek perth junior qa', 'jobs wa records officer']);
    expect(extracted.citations).toHaveLength(2);
    expect(extracted.citations[0].url).toBe('https://www.seek.com.au/job/777777');
    expect(extracted.citations[1].url).toBe('https://search.jobs.wa.gov.au/jobs/records-999');

    const usage = estimateGeminiCostUsd('gemini-3.5-flash', extracted.usage);
    expect(usage.inputTokens).toBe(2000);
    expect(usage.outputTokens).toBe(1000);
    expect(usage.thoughtTokens).toBe(200);
    expect(usage.totalTokens).toBe(3200);
    expect(usage.estTokenUsd).toBeCloseTo(0.012, 6);
  });

  it('parses fenced daily JSON, sorts by priority/score, and flags citations/search URLs', () => {
    const raw = `\`\`\`json
    {
      "headlineKeywordsZh": ["南区IT切入", "偏远包住档案", "远程QA"],
      "marketRadarZh": [{ "tagZh": "IT切入", "textZh": "Jandakot 与 Canning Vale 本周新增 ERP 支持岗。" }],
      "jobs": [
        {
          "priority": 2,
          "prioritySubtagZh": "后台坐班",
          "matchScore": 88,
          "commuteTagZh": "南区通勤",
          "titleEn": "Records Officer",
          "companyEn": "City of Cockburn",
          "locationEn": "Spearwood, WA",
          "salaryEn": "$72k + super",
          "workTypeEn": "Full-time",
          "postedDate": "2026-12-22",
          "sourceName": "Seek",
          "url": "https://www.seek.com.au/job/800001",
          "dutiesEn": ["Maintain digital records", "Audit metadata"],
          "analysisEn": "Stable local government records role with structured procedures.",
          "analysisZh": "市政厅后台档案岗，工作节奏稳定，无需面对大量顾客。",
          "applyAngleZh": "突出 EDRMS、metadata 与准确度关键词。"
        },
        {
          "priority": 1,
          "prioritySubtagZh": "IT切入",
          "matchScore": 80,
          "commuteTagZh": "南区通勤",
          "titleEn": "Junior ERP Support Officer",
          "companyEn": "SouthLogistics",
          "locationEn": "Canning Vale, WA",
          "salaryEn": "$68k-$75k + super",
          "sourceName": "Seek",
          "url": "https://www.seek.com.au/job/800002",
          "dutiesEn": ["Support WMS/ERP tickets"],
          "analysisEn": "Entry-level internal systems support.",
          "analysisZh": "仓储系统后台支持，提供带薪入职培训。",
          "applyAngleZh": "强调 SQL、ticketing 与库存数据核对。"
        },
        {
          "priority": 1,
          "titleEn": "Unverified Seek Guess",
          "companyEn": "ExampleTech",
          "locationEn": "Jandakot, WA",
          "sourceName": "Seek",
          "url": "https://www.seek.com.au/job/81615820"
        },
        {
          "priority": 3,
          "titleEn": "Empty URL Role",
          "companyEn": "LabCorp",
          "locationEn": "Canning Vale, WA",
          "sourceName": "Indeed",
          "url": ""
        }
      ],
      "waCareerTip": { "topicKey": "police-clearance", "titleZh": "无犯罪证明办理", "bodyZh": "WA 政企岗通常要求 National Police Certificate。" },
      "vocab": [{ "termEn": "EDRMS", "tagZh": "政府", "meaningZh": "电子文档与记录管理系统", "exampleEn": "Experience with EDRMS is desirable." }]
    }
    \`\`\``;

    const parsed = parseDailyResponse(raw, [{ url: 'https://www.seek.com.au/job/800002', title: 'ERP' }]);
    expect(parsed.jobs).toHaveLength(4);
    expect(parsed.jobs[0].titleEn).toBe('Junior ERP Support Officer');
    expect(parsed.jobs[0].linkMode).toBe('direct');
    expect(parsed.jobs[0].linkVerified).toBe(true);

    const guessedSeek = parsed.jobs.find((j) => j.titleEn === 'Unverified Seek Guess');
    expect(guessedSeek?.linkMode).toBe('portal_search');
    expect(guessedSeek?.linkVerified).toBe(false);
    expect(guessedSeek?.url).toBe(buildPortalSearchUrl({ titleEn: 'Unverified Seek Guess', companyEn: 'ExampleTech', locationEn: 'Jandakot, WA', sourceName: 'Seek' }));

    const records = parsed.jobs.find((j) => j.titleEn === 'Records Officer');
    expect(records?.linkMode).toBe('portal_search');

    const emptyUrl = parsed.jobs.find((j) => j.titleEn === 'Empty URL Role');
    expect(emptyUrl?.linkMode).toBe('portal_search');
    expect(emptyUrl?.url).toContain('au.indeed.com/jobs?q=');

    // Company+title dedupe catches repeat roles even when linkMode is portal_search
    const dedupeCheck = dedupeJobs(
      [{ titleEn: 'Empty URL Role', companyEn: 'LabCorp', url: 'https://au.indeed.com/jobs?q=other', linkMode: 'portal_search' }],
      { [`ct:${companyTitleKey('LabCorp', 'Empty URL Role')}`]: { seenAt: new Date().toISOString() } }
    );
    expect(dedupeCheck.droppedCount).toBe(1);
    expect(dedupeCheck.freshJobs).toHaveLength(0);
  });

  it('renders mobile-first daily email with exact Chinese subject/title, honest link badges, and no PII', () => {
    const dateInfo = { dateIso: '2026-12-23', dateZh: '2026年12月23日', weekdayIndex: 3, weekdayZh: '周三', mode: 'daily' };
    const parsed = {
      headlineKeywordsZh: ['南区IT', '偏远包住'],
      marketRadarZh: [{ tagZh: '发现', textZh: '南区本周有 2 个入门 ERP/WMS 支持机会。' }],
      jobs: [
        {
          priority: 1,
          prioritySubtagZh: 'IT切入',
          matchScore: 84,
          commuteTagZh: '南区通勤',
          titleEn: 'Junior Systems Support',
          companyEn: 'Henderson Marine',
          locationEn: 'Henderson, WA',
          salaryEn: '$70k + super',
          workTypeEn: 'Full-time',
          postedDate: '1d ago',
          sourceName: 'Seek',
          url: 'https://www.seek.com.au/job/900001',
          linkMode: 'direct',
          isSearchPageLink: false,
          dutiesEn: ['Maintain internal inventory database'],
          analysisEn: 'Strong fit for database and system troubleshooting.',
          analysisZh: '造船供应链公司后台岗位，氛围稳健。',
          applyAngleZh: '突出 SQL、SOP 与跨部门工单处理。'
        },
        {
          priority: 2,
          prioritySubtagZh: '后台坐班',
          matchScore: 80,
          commuteTagZh: '南区通勤',
          titleEn: 'Records Officer',
          companyEn: 'City Council',
          locationEn: 'Cockburn, WA',
          salaryEn: '$72k + super',
          sourceName: 'Seek',
          url: 'https://www.seek.com.au/jobs?keywords=Records+Officer',
          linkMode: 'portal_search',
          isSearchPageLink: true,
          dutiesEn: ['Maintain EDRMS records'],
          analysisEn: 'Steady local council admin.',
          analysisZh: '市政厅档案岗。',
          applyAngleZh: '强调准确度与记录规范。'
        }
      ],
      waCareerTip: { topicKey: 'selection-criteria', titleZh: 'STAR 写法', bodyZh: '用简短例子对应每条要求。' },
      vocab: [{ termEn: 'Roster', tagZh: '行政', meaningZh: '排班表', exampleEn: 'Coordinate weekly shift rosters.' }]
    };

    const email = renderDailyEmail({
      dateInfo,
      parsed,
      meta: { model: 'gemini-3.5-flash', searchQueries: 5, droppedDupes: 2, estTokenUsd: 0.0123 }
    });

    expect(email.subject).toBe('【西澳每日新职位双语简报】2026-12-23：南区IT · 偏远包住');
    expect(email.html).toContain('🇦🇺 西澳/珀斯每日新职位双语简报 (WA Daily Job Digest) — 2026年12月23日');
    expect(email.html).toContain('💡 今日视野拓展与核心发现（手机端逐条换行速览）：');
    expect(email.html).toContain('✓ 实链已验');
    expect(email.html).toContain('直达原帖 · Apply →');
    expect(email.html).toContain('直搜定位');
    expect(email.html).toContain('在 Seek 定位该岗位 →');
    expect(email.html).toContain('查雇主口碑');
    expect(email.html).toContain('Henderson%20Marine');
    expect(email.html).toContain('📘 今日高频求职英语卡');
    expect(email.html).toContain('🎯 投递切入点');
    expect(email.html).not.toContain('<private_candidate_context>');
    expect(email.html).not.toContain('PRIVATE_PROFILE_MARKER');

    const summary = renderStepSummary({
      dateInfo,
      mode: 'daily',
      parsed,
      stats: { model: 'gemini-3.5-flash', searchQueries: 5, citationsCount: 4, droppedDupes: 2 },
      emailStatus: 'dry-run'
    });
    expect(summary).toContain('Junior Systems Support');
    expect(summary).not.toContain('PRIVATE_PROFILE_MARKER');
  });

  it('parses weekly response preserving ledger URLs and renders weekly review email', () => {
    const ledger = [
      {
        dateIso: '2026-12-22',
        priority: 2,
        matchScore: 87,
        commuteTagZh: '偏远包住',
        titleEn: 'Administration Officer',
        companyEn: 'Shire of Merredin',
        locationEn: 'Merredin, WA',
        salaryEn: '$76k + subsidised housing',
        url: 'https://www.seek.com.au/job/12345678'
      }
    ];
    const weeklyStats = computeWeeklyStats(ledger);
    expect(weeklyStats.total).toBe(1);
    expect(weeklyStats.regional).toBe(1);

    const rawWeekly = JSON.stringify({
      marketTrendsZh: [{ tagZh: '偏远', textZh: '圣诞前仍有地方郡政府释放包住文职岗。' }],
      top5: [
        {
          rank: 1,
          titleEn: 'Administration Officer',
          companyEn: 'Shire of Merredin',
          locationEn: 'Merredin, WA',
          salaryEn: '$76k + subsidised housing',
          matchScore: 87,
          url: 'https://www.seek.com.au/',
          whyApplyZh: '带住房补贴且节奏稳定。'
        }
      ],
      sundayBonus: [],
      industryDeepDive: {
        topicKey: 'wa-regional-shires',
        titleZh: '西澳偏远郡政府包住文职体系',
        ecosystemZh: '偏远 Shire 依赖稳定的市政文职维持社区运转。',
        employersEn: ['Shire of Merredin', 'WALGA'],
        entryRolesEn: ['Records Officer', 'Rates Officer'],
        ticketsPathZh: '常见门槛为 C 牌驾照与无犯罪证明。'
      },
      nextWeekActionsZh: [{ titleZh: '优先投递', detailZh: '先投 Top 2 稳健文职岗。' }]
    });

    const parsed = parseWeeklyResponse(rawWeekly, [], ledger);
    expect(parsed.top5[0].url).toBe('https://www.seek.com.au/job/12345678');

    const dateInfo = { dateIso: '2026-12-27', dateZh: '2026年12月27日', weekdayIndex: 0, weekdayZh: '周日', mode: 'weekly' };
    const email = renderWeeklyEmail({
      dateInfo,
      parsed,
      weeklyStats,
      meta: { model: 'gemini-3.5-flash', searchQueries: 2, estTokenUsd: 0.008 }
    });

    expect(email.subject).toBe('【西澳每周求职策略复盘周报】2026-12-27：本周 Top 5 必投机会与西澳行业认知');
    expect(email.html).toContain('🇦🇺 西澳/珀斯每周求职策略复盘周报 (WA Weekly Job Review) — 2026年12月27日');
    expect(email.html).toContain('西澳偏远郡政府包住文职体系');
    expect(email.html).toContain('https://www.seek.com.au/job/12345678');
    expect(email.html).not.toContain('<private_candidate_context>');
    expect(email.html).not.toContain('PRIVATE_PROFILE_MARKER');
  });

  it('wraps private profile prompt with anti-echo rule and omits it cleanly when blank', () => {
    const dateInfo = { dateIso: '2026-12-23', dateZh: '2026年12月23日', weekdayIndex: 3, weekdayZh: '周三', mode: 'daily' };
    const withProfile = buildDailyPrompt({ dateInfo, recentSeen: [], usedTipTopics: [], profilePrompt: 'SECRET_TOKEN_MARKER' });
    expect(withProfile).toContain('<private_candidate_context>');
    expect(withProfile).toContain('NEVER echo, restate, paraphrase, or hint');
    expect(withProfile).toContain('SECRET_TOKEN_MARKER');

    const withoutProfile = buildDailyPrompt({ dateInfo, recentSeen: [], usedTipTopics: [], profilePrompt: '' });
    expect(withoutProfile).not.toContain('<private_candidate_context>');

    const weeklyPrompt = buildWeeklyPrompt({ dateInfo, weeklyLedger: [], usedIndustryTopics: ['old-topic'], profilePrompt: '' });
    expect(weeklyPrompt).toContain('old-topic');
  });
});
