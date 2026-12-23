import { describe, expect, it } from 'vitest';

import {
  buildNicheWeeklyPrompt,
  buildRecentSeenList,
  companyTitleKey,
  dedupeJobs,
  estimateGeminiCostUsd,
  extractInteractionResult,
  extractJobId,
  getAwstDateInfo,
  isValidDetailJobUrl,
  normalizeUrl,
  parseNicheWeeklyResponse,
  pruneSeenState,
  recordNichePush,
  renderNicheWeeklyEmail,
  renderStepSummary
} from './digestCore.mjs';
import {
  isExcludedTradeOrClinicalTitle,
  parseClinchListHtml,
  parseLgAssistListHtml,
  parsePostedDaysAgo,
  parseSmartRecruitersResponse,
  parseSuccessFactorsHtml,
  parseWorkdayResponse,
  selectCandidatePool
} from './fetchNichePortals.mjs';

describe('WA Weekly Niche Job Deep Scan', () => {
  it('formats AWST (UTC+8) Saturday dates cleanly', () => {
    // Friday 2026-12-25 16:30 UTC === Saturday 2026-12-26 00:30 AWST
    const sat = getAwstDateInfo(new Date('2026-12-25T16:30:00Z'));
    expect(sat.dateIso).toBe('2026-12-26');
    expect(sat.dateZh).toBe('2026年12月26日');
    expect(sat.weekdayIndex).toBe(6);
    expect(sat.weekdayZh).toBe('周六');
  });

  it('strictly accepts only individual job-detail URLs and rejects all search/list pages', () => {
    // Valid detail URLs across WA niche portals
    expect(isValidDetailJobUrl('https://search.jobs.wa.gov.au/jobs/records-officer-perth-metropolitan-western-australia-australia')).toBe(true);
    expect(isValidDetailJobUrl('https://search.jobs.wa.gov.au/page.php?pageID=160&AdvertID=371234')).toBe(true);
    expect(isValidDetailJobUrl('https://austal.wd105.myworkdayjobs.com/en-US/ASA/job/Henderson-Perth-WA/Project-Controller_JR100894')).toBe(true);
    expect(isValidDetailJobUrl('https://alsglobal.wd103.myworkdayjobs.com/en-US/External/job/Maintenance-Officer_R11341')).toBe(true);
    expect(isValidDetailJobUrl('https://jobs.smartrecruiters.com/SGS/744000168329639-sample-receipt-administrator')).toBe(true);
    expect(isValidDetailJobUrl('https://careeropportunities.asc.com.au/jobs/desktop-support-analyst-wa-henderson-wa-wa-australia-perth-cbd-wa')).toBe(true);
    expect(isValidDetailJobUrl('https://careers.westernpower.com.au/job/Perth-Data-Analyst-WA/123456789/')).toBe(true);
    expect(isValidDetailJobUrl('https://careers.civmec.com.au/job/Perth-Contracts-Administrator-Senior-WA/1371936666/')).toBe(true);
    expect(isValidDetailJobUrl('https://www.lgassist.com.au/career/176268/tourism-business-destination-specialist-wa')).toBe(true);
    expect(isValidDetailJobUrl('https://www.councildirect.com.au/job/records-officer-12345')).toBe(true);
    expect(isValidDetailJobUrl('https://www.livehire.com/careers/watercorporation/job/CJARH/49EB8SIX4/support-officer-quality-assurance-control')).toBe(true);
    expect(isValidDetailJobUrl('https://careers.pageuppeople.com/mob/1166/cw/en/job/493997/senior-project-engineer')).toBe(true);
    expect(isValidDetailJobUrl('https://www.seek.com.au/job/81234567')).toBe(true);
    expect(isValidDetailJobUrl('https://au.indeed.com/viewjob?jk=abc123def456')).toBe(true);
    expect(isValidDetailJobUrl('https://www.linkedin.com/jobs/view/junior-it-support-4099887766/')).toBe(true);

    // Must REJECT all search/list/redirect/homepage URLs
    expect(isValidDetailJobUrl('https://www.seek.com.au/jobs?keywords=IT+Support&where=All+Perth+WA')).toBe(false);
    expect(isValidDetailJobUrl('https://www.seek.com.au/jobs-in-information-communication-technology/in-Perth-WA')).toBe(false);
    expect(isValidDetailJobUrl('https://au.indeed.com/jobs?q=admin&l=Perth')).toBe(false);
    expect(isValidDetailJobUrl('https://www.google.com/search?q=site:search.jobs.wa.gov.au')).toBe(false);
    expect(isValidDetailJobUrl('https://search.jobs.wa.gov.au/jobs/search?query=admin')).toBe(false);
    expect(isValidDetailJobUrl('https://careers.westernpower.com.au/go/View-all-jobs/4688410/')).toBe(false);
    expect(isValidDetailJobUrl('https://careeropportunities.asc.com.au/jobs/search')).toBe(false);
    expect(isValidDetailJobUrl('https://www.seek.com.au/')).toBe(false);
    expect(isValidDetailJobUrl('https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc123')).toBe(false);
    expect(isValidDetailJobUrl('')).toBe(false);
  });

  it('extracts canonical job IDs across WA ATS platforms', () => {
    expect(extractJobId('https://austal.wd105.myworkdayjobs.com/en-US/ASA/job/Henderson-Perth-WA/Project-Controller_JR100894')).toBe('workday:austal:jr100894');
    expect(extractJobId('https://jobs.smartrecruiters.com/SGS/744000168329639-sample-receipt-administrator')).toBe('smartrecruiters:sgs:744000168329639');
    expect(extractJobId('https://search.jobs.wa.gov.au/jobs/records-officer-perth')).toBe('wajobs:records-officer-perth');
    expect(extractJobId('https://careeropportunities.asc.com.au/jobs/desktop-support-analyst-wa')).toBe('asc:desktop-support-analyst-wa');
    expect(extractJobId('https://careers.civmec.com.au/job/Perth-Contracts-Administrator-Senior-WA/1371936666/')).toBe('rmk:careers.civmec.com.au:1371936666');
    expect(extractJobId('https://www.lgassist.com.au/career/176268/specialist-wa')).toBe('lgassist:176268');
    expect(extractJobId('https://www.livehire.com/careers/watercorporation/job/CJARH/49EB8SIX4/support-officer')).toBe('livehire:watercorporation:cjarh');
    expect(normalizeUrl('https://www.seek.com.au/job/81234567/?utm_source=x&src=y#top')).toBe('https://www.seek.com.au/job/81234567');
  });

  it('parses Workday, SmartRecruiters, SuccessFactors, Clinch, and LG Assist payloads cleanly', () => {
    const nowMs = Date.parse('2026-12-23T00:00:00Z');
    const wd = parseWorkdayResponse(
      {
        jobPostings: [
          { title: 'Document Controller', externalPath: '/job/Henderson-Perth-WA/Document-Controller_JR100999', locationsText: 'Henderson, Perth WA', postedOn: 'Posted 4 Days Ago', timeType: 'Full time' },
          { title: 'US Role', externalPath: '/job/Mobile-AL/Engineer_JR100111', locationsText: 'Mobile, AL, USA', postedOn: 'Posted 2 Days Ago' }
        ]
      },
      { siteUrl: 'https://austal.wd105.myworkdayjobs.com/en-US/ASA', companyEn: 'Austal Australia', sourceChannel: 'Austal 官网 (Henderson)', nowMs }
    );
    expect(wd).toHaveLength(1);
    expect(wd[0].daysOpen).toBe(4);
    expect(wd[0].jobId).toBe('workday:austal:jr100999');

    const sr = parseSmartRecruitersResponse(
      {
        content: [
          { id: '744000168329639', name: 'Sample Receipt Administrator', location: { country: 'au', city: 'Perth Airport', region: 'WA' }, releasedDate: '2026-12-16T00:00:00Z', typeOfEmployment: { label: 'Full-time' } },
          { id: '744000999999999', name: 'Sydney Chemist', location: { country: 'au', city: 'Sydney', region: 'NSW' }, releasedDate: '2026-12-20T00:00:00Z' }
        ]
      },
      { companySlug: 'SGS', companyEn: 'SGS Australia', sourceChannel: 'SGS 官网 (SmartRecruiters)', nowMs }
    );
    expect(sr).toHaveLength(1);
    expect(sr[0].daysOpen).toBe(7);

    const sfHtml = `<table><tr><td><a href="/job/Perth-Contracts-Administrator-WA/1371936666/">Contracts Administrator</a></td><td><span class="jobLocation">Perth, WA, AU</span></td><td><span class="jobDate">18 Dec 2026</span></td></tr></table>`;
    const sf = parseSuccessFactorsHtml(sfHtml, { baseUrl: 'https://careers.civmec.com.au', companyEn: 'Civmec', sourceChannel: 'Civmec 官网 (Henderson)', nowMs });
    expect(sf).toHaveLength(1);
    expect(sf[0].daysOpen).toBe(5);

    const clinchHtml = `<a href="/jobs/search">Search</a><a href="/jobs/records-officer-perth-metropolitan">Records Officer</a>`;
    const clinch = parseClinchListHtml(clinchHtml, { baseUrl: 'https://search.jobs.wa.gov.au', defaultCompanyEn: 'WA Gov', sourceChannel: 'WA Gov Jobs' });
    expect(clinch).toHaveLength(1);
    expect(clinch[0].titleEn).toBe('Records Officer');

    const lgHtml = `<a href="/career/176268/records-officer-shire-wa">Records Officer - Shire</a>`;
    const lg = parseLgAssistListHtml(lgHtml);
    expect(lg).toHaveLength(1);
    expect(lg[0].jobId).toBe('lgassist:176268');

    expect(parsePostedDaysAgo('Posted Yesterday', nowMs).daysOpen).toBe(1);
    expect(isExcludedTradeOrClinicalTitle('Registered Nurse - Emergency')).toBe(true);
    expect(isExcludedTradeOrClinicalTitle('Senior Boilermaker')).toBe(true);
    expect(isExcludedTradeOrClinicalTitle('Sample Receipt Administrator')).toBe(false);
  });

  it('filters noise, dedupes persistently, and balances candidate pool diversity', () => {
    const seen = { 'id:workday:austal:jr100999': { seenAt: '2026-12-10T00:00:00Z' } };
    const fetched = [
      { titleEn: 'Document Controller', companyEn: 'Austal', locationEn: 'Henderson, WA', url: 'https://austal.wd105.myworkdayjobs.com/en-US/ASA/job/Henderson/Doc_JR100999', jobId: 'workday:austal:jr100999', sourceChannel: 'Austal', daysOpen: 5 },
      { titleEn: 'Registered Nurse', companyEn: 'WA Health', locationEn: 'Perth, WA', url: 'https://search.jobs.wa.gov.au/jobs/registered-nurse-perth', sourceChannel: 'WA Gov', daysOpen: 4 },
      { titleEn: 'Search Page Bad', companyEn: 'Seek', locationEn: 'Perth, WA', url: 'https://www.seek.com.au/jobs?keywords=IT', sourceChannel: 'Seek', daysOpen: 2 },
      { titleEn: 'IT Support Analyst', companyEn: 'Civmec', locationEn: 'Henderson, WA', url: 'https://careers.civmec.com.au/job/Henderson-IT-Support/1234567/', sourceChannel: 'Civmec', daysOpen: 6 },
      { titleEn: 'IT Support Analyst', companyEn: 'Civmec Pty Ltd', locationEn: 'Henderson, WA', url: 'https://careers.civmec.com.au/job/Henderson-IT-Support/7654321/', sourceChannel: 'Civmec', daysOpen: 6 }
    ];
    const { pool, droppedDupes } = selectCandidatePool(fetched, seen, 10, 5);
    expect(pool).toHaveLength(1);
    expect(pool[0].titleEn).toBe('IT Support Analyst');
    expect(droppedDupes).toBe(2);
  });

  it('persists 60-day dedupe state and drops search-page URLs inside parseNicheWeeklyResponse', () => {
    const state = recordNichePush(
      { version: 2, seenJobs: { 'id:seek:stale': { seenAt: '2026-09-01T00:00:00Z' } }, usedVocabTerms: ['EDRMS'] },
      [{ titleEn: 'Sample Receipt Administrator', companyEn: 'SGS Australia', url: 'https://jobs.smartrecruiters.com/SGS/744000168329639-sample-receipt-administrator' }],
      [{ termEn: 'LIMS' }],
      '2026-12-26',
      '2026-12-26T00:30:00Z'
    );
    expect(state.seenJobs['id:seek:stale']).toBeUndefined();
    expect(state.seenJobs['id:smartrecruiters:sgs:744000168329639']).toBeDefined();
    expect(state.usedVocabTerms).toEqual(['EDRMS', 'LIMS']);
    expect(buildRecentSeenList(state)).toHaveLength(1);
    expect(pruneSeenState(state, 60, Date.parse('2026-12-27T00:00:00Z')).usedVocabTerms).toContain('LIMS');

    const candidatePool = [
      {
        sourceChannel: 'SGS 官网 (SmartRecruiters)',
        titleEn: 'Sample Receipt Administrator',
        companyEn: 'SGS Australia',
        locationEn: 'Perth Airport, WA',
        postedDate: '2026-12-16',
        daysOpen: 7,
        closingDate: '2027-01-10',
        url: 'https://jobs.smartrecruiters.com/SGS/744000168329639-sample-receipt-administrator',
        excerptEn: 'Log incoming geological samples accurately into LIMS.'
      }
    ];

    const raw = JSON.stringify({
      headlineKeywordsZh: ['国防文控', 'SGS实验室录入', '州政府池'],
      overviewBulletsZh: [{ tagZh: '分布', textZh: '本周覆盖官网 ATS 与政府站，共精选冷门直链岗位。' }],
      closingAlertsZh: [{ titleEn: 'Sample Receipt Administrator', companyEn: 'SGS Australia', closingDate: '2027-01-10', group: 'south_backoffice' }],
      jobs: [
        {
          group: 'south_backoffice',
          matchScore: 86,
          titleEn: 'Sample Receipt Administrator',
          companyEn: 'SGS Australia',
          locationEn: 'Perth Airport, WA',
          salaryEn: '$65k-$72k + super',
          workTypeEn: 'Full-time',
          sourceChannel: 'SGS 官网 (SmartRecruiters)',
          postedInfoZh: '2026-12-16 · 已挂出 7 天',
          closingDate: '2027-01-10',
          url: 'https://jobs.smartrecruiters.com/SGS/744000168329639-sample-receipt-administrator',
          originalExcerptEn: 'Log incoming geological samples accurately into LIMS.',
          whyNicheZh: '直接挂在 SmartRecruiters 官网，日常热门搜索不易刷到。',
          analysisEn: 'Data-driven lab intake role with clear SOPs.',
          analysisZh: '核心工作为样品核对与 LIMS 系统录入，节奏清晰且提供岗位培训。',
          applyAngleZh: '突出 LIMS、data accuracy 与 SOP 关键词。'
        },
        {
          group: 'it_systems',
          matchScore: 90,
          titleEn: 'Dropped Search URL Job',
          companyEn: 'FakeCo',
          url: 'https://www.seek.com.au/jobs?keywords=IT+Support&where=All+Perth+WA'
        }
      ],
      vocab: [
        { termEn: 'LIMS', tagZh: '实验室', meaningZh: '实验室信息管理系统', exampleEn: 'Enter sample IDs into LIMS.' },
        { termEn: 'EDRMS', tagZh: '政府', meaningZh: '电子文档与记录管理系统', exampleEn: 'Maintain records in EDRMS.' }
      ]
    });

    const parsed = parseNicheWeeklyResponse(raw, candidatePool, []);
    expect(parsed.jobs).toHaveLength(1);
    expect(parsed.droppedInvalidUrl).toBe(1);
    expect(parsed.jobs[0].sourceVerified).toBe('portal_direct');
    expect(parsed.jobs[0].url).not.toContain('keywords=');

    const dateInfo = { dateIso: '2026-12-26', dateZh: '2026年12月26日', weekdayIndex: 6, weekdayZh: '周六' };
    const email = renderNicheWeeklyEmail({
      dateInfo,
      parsed,
      meta: { portalsScanned: 10, rawFetched: 50, droppedDupes: 3, droppedInvalidUrl: 1, model: 'gemini-3.5-flash', estTokenUsd: 0.04 }
    });

    expect(email.subject).toBe('【西澳冷门岗位每周深挖】2026-12-26：国防文控 · SGS实验室录入 · 州政府池');
    expect(email.html).toContain('🏢 南区后台坐班');
    expect(email.html).toContain('ORIGINAL EXCERPT');
    expect(email.html).toContain('🔍 为什么冷门 / 机会更大');
    expect(email.html).toContain('2027-01-10');
    expect(email.html).toContain('直达岗位详情页 · Apply →');
    expect(email.html).not.toContain('seek.com.au/jobs?keywords=');
    expect(email.html).not.toContain('<private_candidate_context>');
    expect(email.html).not.toContain('PRIVATE_PROFILE_MARKER');

    const summary = renderStepSummary({
      dateInfo,
      parsed,
      stats: { portalsScanned: 10, rawFetched: 50, candidatePoolSize: 1, droppedInvalidUrl: 1, droppedDeadUrl: 0, droppedDupes: 3, model: 'gemini-3.5-flash' },
      emailStatus: 'dry-run'
    });
    expect(summary).toContain('Sample Receipt Administrator');
    expect(summary).not.toContain('PRIVATE_PROFILE_MARKER');
  });

  it('extracts Interactions API steps, cost estimate, and wraps private profile cleanly', () => {
    const extracted = extractInteractionResult({
      status: 'completed',
      steps: [
        { type: 'google_search_call', arguments: { queries: ['site:search.jobs.wa.gov.au records'] } },
        { type: 'google_search_result', result: [{ url: 'https://search.jobs.wa.gov.au/jobs/records-officer-123', title: 'Records' }] },
        { type: 'model_output', content: [{ type: 'text', text: '{"jobs":[]}' }] }
      ],
      usage: { total_input_tokens: 2000, total_output_tokens: 1000, total_thought_tokens: 500 }
    });
    expect(extracted.webSearchQueries).toHaveLength(1);
    expect(extracted.citations).toHaveLength(1);
    expect(estimateGeminiCostUsd('gemini-3.5-flash', extracted.usage).estTokenUsd).toBeCloseTo(0.01425, 5);

    const prompt = buildNicheWeeklyPrompt({
      dateInfo: { dateIso: '2026-12-26', dateZh: '2026年12月26日', weekdayZh: '周六' },
      candidatePool: [],
      recentSeen: [],
      profilePrompt: 'PRIVATE_PROFILE_MARKER'
    });
    expect(prompt).toContain('<private_candidate_context>');
    expect(prompt).toContain('NEVER echo, restate, paraphrase, or hint');
    expect(dedupeJobs([{ titleEn: 'A', companyEn: 'City of Cockburn', url: 'https://www.councildirect.com.au/job/a-role' }], { [`ct:${companyTitleKey('Cockburn', 'A')}`]: { seenAt: new Date().toISOString() } }).droppedCount).toBe(1);
  });
});
