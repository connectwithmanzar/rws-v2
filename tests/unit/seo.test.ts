import type { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs/promises';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { QueryableDb } from '../../src/db/clients';
import { callGetJobSlugDisposition, listPublicCompanies } from '../../src/db/public';
import {
  computeMedianAnnualPayUsd,
  extractTopCompanies,
  isProgrammaticPageIndexable,
  resolveCountrySeo,
  resolveWorkTypeSeo,
} from '../../src/lib/seo/programmatic';
import { getProgrammaticIntro, parseIntroMarkdown } from '../../src/lib/seo/intros';
import { SITEMAP_JOB_PAGE_SIZE } from '../../src/lib/seo/sitemap';
import { JobFiltersSchema } from '../../src/schemas/jobs';
import {
  buildBreadcrumbSchema,
  buildItemListSchema,
  buildOrganizationSchema,
  buildWebSiteSchema,
  serializeJsonLd,
} from '../../src/lib/seo/schema';
import { POST as reportPost } from '../../src/pages/api/report';
import { GET as robotsTxtGet } from '../../src/pages/robots.txt';
import { GET as sitemapCollectionsGet } from '../../src/pages/sitemap-collections.xml';
import { GET as sitemapCompaniesGet } from '../../src/pages/sitemap-companies.xml';
import { GET as sitemapJobsGet } from '../../src/pages/sitemap-jobs.xml';
import { GET as sitemapIndexGet } from '../../src/pages/sitemap.xml';
import { createMigratedTestDb } from '../db/pglite-helper';

function asQueryable(pg: PGlite): QueryableDb {
  return {
    async execute(query) {
      const { sql, params } =
        typeof query === 'object' && query !== null && 'toQuery' in query
          ? (query as { toQuery: (cfg: unknown) => { sql: string; params: unknown[] } }).toQuery({
              escapeName: (n: string) => `"${n}"`,
              escapeParam: (idx: number) => `$${idx + 1}`,
              escapeString: (s: string) => `'${s.replace(/'/g, "''")}'`,
            })
          : { sql: String(query), params: [] };
      const res = await pg.query<Record<string, unknown>>(sql, params);
      return { rows: res.rows };
    },
  };
}

const BANNED_SCHEMA_WORD = 'Job' + 'Posting';

async function collectFilesRecursive(dir: string): Promise<string[]> {
  const out: string[] = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...(await collectFilesRecursive(full)));
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

describe('Chunk 9 SEO guards & structured data', () => {
  it('never contains JobPosting schema anywhere in src/ or content/', async () => {
    const srcFiles = await collectFilesRecursive(path.resolve(process.cwd(), 'src'));
    const contentFiles = await collectFilesRecursive(path.resolve(process.cwd(), 'content'));
    for (const file of [...srcFiles, ...contentFiles]) {
      const text = await fs.readFile(file, 'utf8');
      expect(text, `Found banned schema type in ${file}`).not.toContain(BANNED_SCHEMA_WORD);
    }
  });

  it('builds valid Organization, WebSite, BreadcrumbList, and ItemList JSON-LD safely', () => {
    const org = buildOrganizationSchema('https://rws.example/');
    const site = buildWebSiteSchema('https://rws.example');
    const crumbs = buildBreadcrumbSchema('https://rws.example', [
      { name: 'Home', url: '/' },
      { name: 'Role <Script>', url: '/jobs/sample' },
    ]);
    const list = buildItemListSchema({
      siteUrl: 'https://rws.example',
      name: 'Remote full-time roles',
      url: '/remote-full-time-jobs',
      items: [{ position: 1, name: 'Engineer', url: '/jobs/sample' }],
    });

    const serialized = [org, site, crumbs, list].map((s) => serializeJsonLd(s)).join('\n');
    expect(serialized).not.toContain(BANNED_SCHEMA_WORD);
    expect(serialized).not.toContain('<Script>');
    expect(serialized).toContain('\\u003cScript\\u003e');
    expect(org['@type']).toBe('Organization');
    expect(site['@type']).toBe('WebSite');
    expect(crumbs['@type']).toBe('BreadcrumbList');
    expect(list['@type']).toBe('ItemList');
  });

  it('enforces >= 3 live roles AND approved intro for programmatic indexability', () => {
    expect(isProgrammaticPageIndexable({ liveCount: 0, introApproved: true })).toBe(false);
    expect(isProgrammaticPageIndexable({ liveCount: 2, introApproved: true })).toBe(false);
    expect(isProgrammaticPageIndexable({ liveCount: 3, introApproved: false })).toBe(false);
    expect(isProgrammaticPageIndexable({ liveCount: 3, introApproved: true })).toBe(true);
    expect(isProgrammaticPageIndexable({ liveCount: 12, introApproved: true })).toBe(true);
  });

  it('parses DRAFT vs APPROVED intro markdown files and computes real summary stats', () => {
    const draftParsed = parseIntroMarkdown(
      '---\nstatus: DRAFT\napproved: false\n---\nHello world.',
    );
    expect(draftParsed.approved).toBe(false);
    expect(draftParsed.status).toBe('DRAFT');

    const approvedParsed = parseIntroMarkdown(
      '---\nstatus: APPROVED\napproved: true\n---\nReady copy.',
    );
    expect(approvedParsed.approved).toBe(true);
    expect(approvedParsed.status).toBe('APPROVED');
    expect(approvedParsed.body).toBe('Ready copy.');

    const catIntro = getProgrammaticIntro('category', 'software-engineering');
    expect(catIntro.status).toBe('DRAFT');
    expect(catIntro.approved).toBe(false);
    expect(catIntro.paragraph.length).toBeGreaterThan(20);

    expect(resolveWorkTypeSeo('full-time')?.workType).toBe('full_time');
    expect(resolveWorkTypeSeo('ai-training')?.workType).toBe('ai_training');
    expect(resolveWorkTypeSeo('bogus')).toBeNull();

    const indiaByCode = resolveCountrySeo('in');
    expect(indiaByCode?.def.slug).toBe('india');
    expect(indiaByCode?.isCanonicalSlug).toBe(false);
    expect(resolveCountrySeo('india')?.isCanonicalSlug).toBe(true);

    const median = computeMedianAnnualPayUsd([
      {
        id: '1',
        slug: 'a',
        title: 'A',
        summary: null,
        workType: 'full_time',
        seniority: null,
        skills: [],
        hoursMin: null,
        hoursMax: null,
        locationPolicy: 'anywhere',
        allowedCountries: [],
        allowedRegions: [],
        tzMinOffset: null,
        tzMaxOffset: null,
        payMin: 50,
        payMax: 50,
        currency: 'USD',
        payPeriod: 'hour',
        paySource: null,
        applyUrl: 'https://a.example',
        sourceUrl: 'https://a.example',
        postedAt: null,
        validThrough: null,
        approvedAt: null,
        updatedAt: '2026-12-10T00:00:00Z',
        riskBand: 'low',
        linkCheckedAt: null,
        companyId: 'c1',
        companySlug: 'alpha',
        companyName: 'Alpha',
        companyDomain: 'alpha.example',
        companyTier: 'A',
        categorySlug: 'software-engineering',
        categoryName: 'Software Engineering',
        sourceName: 'Greenhouse',
        sourceKind: 'greenhouse_board',
        sourceAttribution: null,
      },
      {
        id: '2',
        slug: 'b',
        title: 'B',
        summary: null,
        workType: 'full_time',
        seniority: null,
        skills: [],
        hoursMin: null,
        hoursMax: null,
        locationPolicy: 'anywhere',
        allowedCountries: [],
        allowedRegions: [],
        tzMinOffset: null,
        tzMaxOffset: null,
        payMin: 140000,
        payMax: 160000,
        currency: 'USD',
        payPeriod: 'year',
        paySource: null,
        applyUrl: 'https://b.example',
        sourceUrl: 'https://b.example',
        postedAt: null,
        validThrough: null,
        approvedAt: null,
        updatedAt: '2026-12-11T00:00:00Z',
        riskBand: 'low',
        linkCheckedAt: null,
        companyId: 'c1',
        companySlug: 'alpha',
        companyName: 'Alpha',
        companyDomain: 'alpha.example',
        companyTier: 'A',
        categorySlug: 'software-engineering',
        categoryName: 'Software Engineering',
        sourceName: 'Greenhouse',
        sourceKind: 'greenhouse_board',
        sourceAttribution: null,
      },
    ]);
    // 50/h = 104k, 150k midpoint -> avg 127k
    expect(median).toBe(127000);
    const top = extractTopCompanies([]);
    expect(top).toEqual([]);
  });

  it('builds sitemap.xml, chunks, and robots.txt excluding non-indexable URLs', async () => {
    const prevEnv = process.env.WORKER_ENV;
    const prevSiteUrl = process.env.PUBLIC_SITE_URL;
    process.env.WORKER_ENV = 'preview';
    delete process.env.PUBLIC_SITE_URL;
    try {
      const indexRes = await sitemapIndexGet({
        url: new URL('https://rws.example/sitemap.xml'),
      } as Parameters<typeof sitemapIndexGet>[0]);
      expect(indexRes.status).toBe(200);
      const indexXml = await indexRes.text();
      expect(indexXml).toContain('<sitemapindex');
      expect(indexXml).toContain('/sitemap-pages.xml');
      expect(indexXml).toContain('/sitemap-jobs.xml');
      expect(indexXml).toContain('/sitemap-companies.xml');
      // All programmatic intros start DRAFT -> collections chunk omitted from sitemapindex
      expect(indexXml).not.toContain('/sitemap-collections.xml');

      const jobsXml = await (
        await sitemapJobsGet({
          url: new URL('https://rws.example/sitemap-jobs.xml'),
        } as Parameters<typeof sitemapJobsGet>[0])
      ).text();
      expect(JobFiltersSchema.safeParse({ sort: 'newest', page: 1, pageSize: 100 }).success).toBe(
        false,
      );
      expect(
        JobFiltersSchema.safeParse({ sort: 'newest', page: 1, pageSize: SITEMAP_JOB_PAGE_SIZE })
          .success,
      ).toBe(true);
      expect(jobsXml).toContain('/jobs/staff-distributed-systems-engineer-sample');
      expect(jobsXml).toContain('<lastmod>');
      expect(jobsXml).not.toContain('expired-frontend-platform-engineer-sample');

      const companiesXml = await (
        await sitemapCompaniesGet({
          url: new URL('https://rws.example/sitemap-companies.xml'),
        } as Parameters<typeof sitemapCompaniesGet>[0])
      ).text();
      expect(companiesXml).toContain('/companies/sample-co-1');
      expect(companiesXml).not.toContain('sample-co-archived');

      const collectionsXml = await (
        await sitemapCollectionsGet({
          url: new URL('https://rws.example/sitemap-collections.xml'),
        } as Parameters<typeof sitemapCollectionsGet>[0])
      ).text();
      expect(collectionsXml).not.toContain('operations-admin');
      expect(collectionsXml).not.toContain('/referral-programs');

      const robotsRes = await robotsTxtGet({
        url: new URL('https://rws.example/robots.txt'),
      } as Parameters<typeof robotsTxtGet>[0]);
      const robotsTxt = await robotsRes.text();
      expect(robotsTxt).toContain('Disallow: /admin');
      expect(robotsTxt).toContain('Disallow: /go/');
      expect(robotsTxt).toContain('Disallow: /api/');
      expect(robotsTxt).toContain('Sitemap: https://rws.example/sitemap.xml');
    } finally {
      process.env.WORKER_ENV = prevEnv;
      if (prevSiteUrl === undefined) {
        delete process.env.PUBLIC_SITE_URL;
      } else {
        process.env.PUBLIC_SITE_URL = prevSiteUrl;
      }
    }
  });

  it('handles POST /api/report validation, origin checks, and preview submit', async () => {
    const prevEnv = process.env.WORKER_ENV;
    const prevTest = process.env.TURNSTILE_KEYS_ARE_TEST;
    process.env.WORKER_ENV = 'preview';
    process.env.TURNSTILE_KEYS_ARE_TEST = 'true';
    try {
      const crossOriginRes = await reportPost({
        request: new Request('https://rws.example/api/report', {
          method: 'POST',
          headers: {
            Origin: 'https://evil.example',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({}),
        }),
      } as Parameters<typeof reportPost>[0]);
      expect(crossOriginRes.status).toBe(403);

      const okRes = await reportPost({
        request: new Request('https://rws.example/api/report', {
          method: 'POST',
          headers: {
            Origin: 'https://rws.example',
            'Content-Type': 'application/json',
            'cf-connecting-ip': '203.0.113.9',
          },
          body: JSON.stringify({
            jobId: '70000000-0000-4000-8000-000000000001',
            reason: 'expired',
            details: 'Role closed on Greenhouse.',
            turnstileToken: 'preview-test-turnstile-ok',
          }),
        }),
      } as Parameters<typeof reportPost>[0]);
      expect(okRes.status).toBe(200);
      const body = (await okRes.json()) as { ok: boolean };
      expect(body.ok).toBe(true);
    } finally {
      process.env.WORKER_ENV = prevEnv;
      process.env.TURNSTILE_KEYS_ARE_TEST = prevTest;
    }
  });
});

describe('Role disposition 200/410/404 & public_companies under rws_web (PGlite)', () => {
  let pg: PGlite;

  beforeAll(async () => {
    const setup = await createMigratedTestDb();
    pg = setup.pg;

    const co = await pg.query<{ id: string }>(
      `INSERT INTO public.companies (name, slug, domain, verification_tier)
       VALUES ('SeoTest Co', 'seotest-co', 'seotest.example', 'A') RETURNING id`,
    );
    const src = await pg.query<{ id: string }>(
      `INSERT INTO public.sources (name, kind, license_mode, trust, allow_listed, enabled)
       VALUES ('SeoTest Source', 'manual', 'manual', 5, true, true) RETURNING id`,
    );
    const cat = await pg.query<{ id: string }>(
      `SELECT id FROM public.categories WHERE slug = 'software-engineering' LIMIT 1`,
    );

    const companyId = co.rows[0]!.id;
    const sourceId = src.rows[0]!.id;
    const categoryId = cat.rows[0]!.id;

    await pg.query(
      `INSERT INTO public.jobs (
         company_id, source_id, category_id, title, slug, summary, work_type,
         apply_url, source_url, link_status, status, posted_at, approved_at, approved_by
       ) VALUES
       ($1, $2, $3, 'Live Role', 'seo-live-role', 'Approved live engineering role summary.', 'full_time',
        'https://seotest.example/apply/live', 'https://seotest.example/jobs/live', 'live', 'approved', now(), now(), 'manzar'),
       ($1, $2, $3, 'Expired Role', 'seo-expired-role', 'Expired role summary.', 'full_time',
        'https://seotest.example/apply/exp', 'https://seotest.example/jobs/exp', 'dead', 'expired', now() - interval '30 days', now() - interval '29 days', 'manzar'),
       ($1, $2, $3, 'Pending Review Role', 'seo-pending-role', 'Should stay hidden from public disposition.', 'full_time',
        'https://seotest.example/apply/rev', 'https://seotest.example/jobs/rev', 'live', 'review', now(), null, null)`,
      [companyId, sourceId, categoryId],
    );
  });

  afterAll(async () => {
    await pg.close();
  });

  it('distinguishes live, gone (410), and hidden/missing (404) slugs as rws_web', async () => {
    await pg.exec('SET ROLE rws_web');
    try {
      const db = asQueryable(pg);
      const live = await callGetJobSlugDisposition(db, 'seo-live-role');
      expect(live.outcome).toBe('live');

      const expired = await callGetJobSlugDisposition(db, 'seo-expired-role');
      expect(expired.outcome).toBe('gone');
      expect(expired.title).toBe('Expired Role');

      const pending = await callGetJobSlugDisposition(db, 'seo-pending-role');
      expect(pending.outcome).toBe('missing');

      const unknown = await callGetJobSlugDisposition(db, 'unknown-slug-999');
      expect(unknown.outcome).toBe('missing');

      const companies = await listPublicCompanies(db, 50);
      expect(companies.some((c) => c.slug === 'seotest-co' && c.liveRoles === 1)).toBe(true);
    } finally {
      await pg.exec('RESET ROLE');
    }
  });
});
