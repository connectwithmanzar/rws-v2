import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  formatHoursLabel,
  formatLocationRule,
  formatPayDisplay,
  getCompanyInitials,
  hasActiveJobFilters,
  parseJobSearchParams,
  serializeJobSearchParams,
} from '../../src/lib/jobs/filters';
import {
  getAllPreviewJobs,
  getPreviewReportCount,
  getPreviewClickCount,
  listPreviewCategories,
  listPreviewCompanies,
} from '../../src/lib/jobs/preview-jobs';
import {
  loadCompanyPageData,
  loadPublicCategories,
  loadPublicCompanies,
  loadPublicJobById,
  loadPublicJobs,
  loadRolePageData,
} from '../../src/lib/jobs/service';
import { loadLandingSnapshot } from '../../src/lib/landing/snapshot';
import {
  currencyToUsdRate,
  normalizePayToUsdHourly,
  periodHoursEquivalent,
} from '../../src/lib/match/pay';
import { buildProfileFromQuestions, extractProfileFromText } from '../../src/lib/match/profile';
import { rankRolesForProfile, toJobPublicFromMatchIndex } from '../../src/lib/match/score';
import {
  detectPayoutCaution,
  formatMembershipLabel,
  formatReferralCheckedDate,
  groupReferralProgramsByKind,
  isNavigableExternalUrl,
  normalizeReferralDateIso,
  parseReferralFiltersFromSearchParams,
  validateReferralProgramList,
} from '../../src/lib/referrals/sort';
import { getPreviewSampleReferrals } from '../../src/lib/referrals/preview-sample';
import {
  computeMedianAnnualPayUsd,
  extractTopCompanies,
  formatVerificationTierLabel,
  getLastUpdatedIso,
  isProgrammaticPageIndexable,
  resolveCountrySeo,
  resolveWorkTypeSeo,
} from '../../src/lib/seo/programmatic';
import {
  collectCollectionSitemapUrls,
  collectCompanySitemapUrls,
  collectJobSitemapUrls,
  getCoreStaticUrls,
  renderSitemapIndex,
  renderUrlSet,
  resolveSiteOrigin,
} from '../../src/lib/seo/sitemap';

describe('Jobs filters, service, referrals sort, match pay/profile/score, and SEO utilities', () => {
  let prevWorkerEnv: string | undefined;
  let prevDbPublic: string | undefined;

  beforeEach(() => {
    prevWorkerEnv = process.env.WORKER_ENV;
    prevDbPublic = process.env.DATABASE_URL_PUBLIC;
    process.env.WORKER_ENV = 'preview';
    delete process.env.DATABASE_URL_PUBLIC;
  });

  afterEach(() => {
    if (prevWorkerEnv === undefined) delete process.env.WORKER_ENV;
    else process.env.WORKER_ENV = prevWorkerEnv;
    if (prevDbPublic === undefined) delete process.env.DATABASE_URL_PUBLIC;
    else process.env.DATABASE_URL_PUBLIC = prevDbPublic;
  });

  it('parses, serializes, and formats job search params and display helpers', () => {
    const parsed = parseJobSearchParams(
      new URLSearchParams(
        'q=TypeScript&type=full_time,part_time&category=software-engineering&company=posthog&country=us&pay_min=90000&period=year&pay_stated=1&hours_max=40&posted=14&sort=pay&page=2&page_size=10',
      ),
    );
    expect(parsed.q).toBe('TypeScript');
    expect(parsed.workTypes).toEqual(['full_time', 'part_time']);
    expect(parsed.country).toBe('US');
    expect(parsed.sort).toBe('pay_desc');
    expect(hasActiveJobFilters(parsed)).toBe(true);

    const qs = serializeJobSearchParams(parsed);
    expect(qs.get('sort')).toBe('pay_desc');
    expect(qs.getAll('type')).toEqual(['full_time', 'part_time']);

    expect(
      formatPayDisplay({ payMin: null, payMax: null, currency: null, payPeriod: null }).isMissing,
    ).toBe(true);
    expect(
      formatPayDisplay({ payMin: 40, payMax: 60, currency: 'EUR', payPeriod: 'hour' }).text,
    ).toContain('€40');
    expect(
      formatPayDisplay({ payMin: 120000, payMax: 120000, currency: 'GBP', payPeriod: 'year' }).text,
    ).toContain('£120k');
    expect(
      formatPayDisplay({ payMin: 5000, payMax: null, currency: 'CAD', payPeriod: 'month' }).text,
    ).toContain('CAD');

    expect(
      formatLocationRule({ locationPolicy: 'anywhere', allowedCountries: [], allowedRegions: [] }),
    ).toContain('Anywhere');
    expect(
      formatLocationRule({
        locationPolicy: 'countries',
        allowedCountries: ['US', 'CA', 'GB', 'DE', 'FR'],
        allowedRegions: [],
      }),
    ).toContain('+1');
    expect(
      formatLocationRule({
        locationPolicy: 'regions',
        allowedCountries: [],
        allowedRegions: ['EU'],
      }),
    ).toContain('EU');
    expect(
      formatLocationRule({ locationPolicy: 'timezones', allowedCountries: [], allowedRegions: [] }),
    ).toContain('Timezone');
    expect(
      formatLocationRule({ locationPolicy: 'unknown', allowedCountries: [], allowedRegions: [] }),
    ).toContain('Remote');

    expect(formatHoursLabel({ hoursMin: 20, hoursMax: 20, workType: 'part_time' })).toBe(
      '20h / week',
    );
    expect(formatHoursLabel({ hoursMin: null, hoursMax: 30, workType: 'part_time' })).toBe(
      'Up to 30h / week',
    );
    expect(formatHoursLabel({ hoursMin: 15, hoursMax: null, workType: 'freelance' })).toBe(
      '15+ h / week',
    );
    expect(formatHoursLabel({ hoursMin: null, hoursMax: null, workType: 'full_time' })).toBe(
      'Full-time hours',
    );
    expect(getCompanyInitials('Acme')).toBe('AC');
    expect(getCompanyInitials('Remote Work Syndicate')).toBe('RW');
  });

  it('queries preview jobs, role pages (live/gone/missing), companies, categories, and landing snapshot', async () => {
    const all = getAllPreviewJobs();
    expect(all.length).toBeGreaterThan(5);
    expect(listPreviewCategories().length).toBeGreaterThan(0);
    expect(listPreviewCompanies().length).toBeGreaterThan(0);
    expect(getPreviewReportCount()).toBeGreaterThanOrEqual(0);
    expect(getPreviewClickCount()).toBeGreaterThanOrEqual(0);

    const byPay = await loadPublicJobs(
      { sort: 'pay_desc', payStated: true, page: 1, pageSize: 10 },
      { WORKER_ENV: 'preview' },
    );
    expect(byPay.isPreviewSampleFallback).toBe(true);
    expect(byPay.data.items.length).toBeGreaterThan(0);

    const byHours = await loadPublicJobs(
      { sort: 'hours_asc', hoursMax: 30, page: 1, pageSize: 10 },
      { WORKER_ENV: 'preview' },
    );
    expect(byHours.data.items.length).toBeGreaterThanOrEqual(0);

    const firstJob = all[0]!;
    const liveRole = await loadRolePageData(firstJob.slug, { WORKER_ENV: 'preview' });
    expect(liveRole.kind).toBe('live');

    const goneRole = await loadRolePageData('former-senior-support-role', {
      WORKER_ENV: 'preview',
    });
    expect(goneRole.kind === 'gone' || goneRole.kind === 'missing').toBe(true);

    const missingRole = await loadRolePageData('definitely-nonexistent-role-xyz', {
      WORKER_ENV: 'preview',
    });
    expect(missingRole.kind).toBe('missing');

    const byId = await loadPublicJobById(firstJob.id, { WORKER_ENV: 'preview' });
    expect(byId.job?.id).toBe(firstJob.id);

    const companies = await loadPublicCompanies(10, { WORKER_ENV: 'preview' });
    expect(companies.companies.length).toBeGreaterThan(0);
    const companyDetail = await loadCompanyPageData(companies.companies[0]!.slug, {
      WORKER_ENV: 'preview',
    });
    expect(companyDetail?.company.slug).toBe(companies.companies[0]!.slug);

    const categories = await loadPublicCategories({ WORKER_ENV: 'preview' });
    expect(categories.length).toBeGreaterThan(0);

    const landing = await loadLandingSnapshot({ WORKER_ENV: 'preview' });
    expect(landing.latestRoles.length).toBeGreaterThan(0);
  });

  it('exercises referral directory grouping, cautions, date normalization, and URL guards', () => {
    const sample = validateReferralProgramList(getPreviewSampleReferrals('long'));
    const grouped = groupReferralProgramsByKind(sample);
    expect(grouped.length).toBeGreaterThanOrEqual(2);

    expect(detectPayoutCaution('Paid in BTRST tokens after placement')).toContain('Token');
    expect(detectPayoutCaution('Reward issued as Tremendous gift card')).toContain('Gift card');
    expect(detectPayoutCaution('$500 cash via direct wire')).toBeNull();

    expect(normalizeReferralDateIso('2026-12-01T10:00:00Z')).toBe('2026-12-01');
    expect(normalizeReferralDateIso('invalid')).toBeNull();
    expect(formatReferralCheckedDate('2026-12-05')).toBe('5 Dec 2026');
    expect(formatReferralCheckedDate(null)).toBe('Date unavailable');

    expect(isNavigableExternalUrl('https://bairesdev.com/referrals')).toBe(true);
    expect(isNavigableExternalUrl('http://insecure.example')).toBe(false);
    expect(formatMembershipLabel(false)).toBe('No account required');
    expect(formatMembershipLabel(true)).toBe('Membership required');
    expect(formatMembershipLabel(null)).toBe('Check program terms');

    const parsedRef = parseReferralFiltersFromSearchParams(
      new URLSearchParams('kind=worker&who=anyone&membership=not_required'),
    );
    expect(parsedRef).toEqual({ kind: 'worker', who: 'anyone', membership: 'not_required' });
  });

  it('normalizes multi-currency match pay, builds profiles, ranks match roles, and builds sitemaps', async () => {
    expect(currencyToUsdRate('EUR')).toBe(1.08);
    expect(periodHoursEquivalent('day')).toBe(8);
    expect(periodHoursEquivalent('week')).toBe(40);
    expect(periodHoursEquivalent('month')).toBe(173.33);
    expect(periodHoursEquivalent('task')).toBeNull();
    expect(normalizePayToUsdHourly(104_000, 'USD', 'year')).toBe(50);

    const cvProfile = extractProfileFromText(
      'Senior TypeScript and PostgreSQL Engineer with 7 years remote React, Cloudflare Workers, and Node.js experience based in India (IN). Looking for 30 hours per week at $55/hr.',
    );
    expect(cvProfile.skills.length).toBeGreaterThan(0);

    const wizardProfile = buildProfileFromQuestions({
      categories: ['software-engineering'],
      workTypes: ['full_time', 'part_time'],
      country: 'US',
      hoursPerWeek: 40,
      minPay: 40,
      payPeriod: 'hour',
      skills: ['TypeScript', 'PostgreSQL'],
    });

    const jobs = getAllPreviewJobs();
    const matchItems = jobs.map((j) => ({
      id: j.id,
      slug: j.slug,
      title: j.title,
      summary: j.summary,
      workType: j.workType,
      seniority: j.seniority,
      skills: j.skills,
      hoursMin: j.hoursMin,
      hoursMax: j.hoursMax,
      locationPolicy: j.locationPolicy,
      allowedCountries: j.allowedCountries,
      allowedRegions: j.allowedRegions,
      tzMinOffset: j.tzMinOffset,
      tzMaxOffset: j.tzMaxOffset,
      payMin: j.payMin,
      payMax: j.payMax,
      currency: j.currency,
      payPeriod: j.payPeriod,
      payUsdHourlyMin: normalizePayToUsdHourly(j.payMin, j.currency, j.payPeriod),
      payUsdHourlyMax: normalizePayToUsdHourly(j.payMax, j.currency, j.payPeriod),
      postedAt: j.postedAt,
      approvedAt: j.approvedAt,
      linkCheckedAt: j.linkCheckedAt,
      companyId: j.companyId,
      companySlug: j.companySlug,
      companyName: j.companyName,
      companyTier: j.companyTier,
      categorySlug: j.categorySlug,
      categoryName: j.categoryName,
      sourceName: j.sourceName,
      sourceKind: j.sourceKind,
      sourceAttribution: j.sourceAttribution,
    }));

    const ranked = rankRolesForProfile(matchItems, wizardProfile);
    expect(ranked.length).toBeGreaterThan(0);
    expect(ranked.length).toBeLessThanOrEqual(matchItems.length);
    const converted = toJobPublicFromMatchIndex(matchItems[0]!);
    expect(converted.id).toBe(matchItems[0]!.id);

    // SEO helpers + Sitemap collectors
    expect(resolveWorkTypeSeo('full-time')?.workType).toBe('full_time');
    expect(resolveCountrySeo('US')?.isCanonicalSlug).toBe(false);
    expect(resolveCountrySeo('united-states')?.isCanonicalSlug).toBe(true);
    expect(isProgrammaticPageIndexable({ liveCount: 3, introApproved: true })).toBe(true);
    expect(computeMedianAnnualPayUsd(jobs)).toBeGreaterThan(0);
    expect(extractTopCompanies(jobs, 3).length).toBeGreaterThan(0);
    expect(getLastUpdatedIso(jobs)).toMatch(/^\d{4}-/);
    expect(formatVerificationTierLabel('A')).toContain('Tier A');
    expect(formatVerificationTierLabel('unverified')).toContain('Pending');

    const origin = resolveSiteOrigin(
      { PUBLIC_SITE_URL: 'https://rws.workers.dev/' },
      new URL('https://x.test'),
    );
    expect(origin).toBe('https://rws.workers.dev');
    expect(
      renderSitemapIndex([{ loc: `${origin}/sitemap-jobs.xml`, lastmod: '2026-12-11T00:00:00Z' }]),
    ).toContain('sitemapindex');
    const pagesXml = renderUrlSet(getCoreStaticUrls(origin));
    expect(pagesXml).toContain('urlset');
    expect(pagesXml).not.toContain('/referral-programs');
    expect((await collectJobSitemapUrls(origin, { WORKER_ENV: 'preview' })).length).toBeGreaterThan(
      0,
    );
    expect(
      (await collectCompanySitemapUrls(origin, { WORKER_ENV: 'preview' })).length,
    ).toBeGreaterThan(0);
    const collectionUrls = await collectCollectionSitemapUrls(origin, { WORKER_ENV: 'preview' });
    expect(Array.isArray(collectionUrls)).toBe(true);
    expect(collectionUrls.some((entry) => entry.loc.includes('/referral-programs'))).toBe(false);
  });
});
