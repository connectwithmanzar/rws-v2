import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { QueryableDb } from '../../src/db/clients';
import { callLogClick, listJobs } from '../../src/db/public';
import {
  formatLocationRule,
  formatPayDisplay,
  hasActiveJobFilters,
  parseJobSearchParams,
  serializeJobSearchParams,
} from '../../src/lib/jobs/filters';
import { filterPreviewJobs, getPreviewClickCount } from '../../src/lib/jobs/preview-jobs';
import { GET as apiJobsGet } from '../../src/pages/api/jobs';
import { GET as goIdGet } from '../../src/pages/go/[id]';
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

describe('Job filter parsing, serialization, and formatting', () => {
  it('parses valid multi-type, country, pay_min+period, posted, sort, and page parameters', () => {
    const sp = new URLSearchParams(
      'q=TypeScript&type=full_time&type=ai_training,part_time&category=software-engineering&country=in&pay_min=45&period=hour&posted=14&sort=pay&page=2',
    );
    const parsed = parseJobSearchParams(sp);
    expect(parsed.q).toBe('TypeScript');
    expect(parsed.workTypes).toEqual(['full_time', 'ai_training', 'part_time']);
    expect(parsed.category).toBe('software-engineering');
    expect(parsed.country).toBe('IN');
    expect(parsed.payMin).toBe(45);
    expect(parsed.payPeriod).toBe('hour');
    expect(parsed.postedDays).toBe(14);
    expect(parsed.sort).toBe('pay_desc');
    expect(parsed.page).toBe(2);
    expect(parsed.pageSize).toBe(20);
    expect(hasActiveJobFilters(parsed)).toBe(true);

    const roundTrip = serializeJobSearchParams(parsed);
    expect(roundTrip.getAll('type')).toEqual(['full_time', 'ai_training', 'part_time']);
    expect(roundTrip.get('country')).toBe('IN');
    expect(roundTrip.get('pay_min')).toBe('45');
    expect(roundTrip.get('period')).toBe('hour');
    expect(roundTrip.get('posted')).toBe('14');
    expect(roundTrip.get('sort')).toBe('pay_desc');
    expect(roundTrip.get('page')).toBe('2');
  });

  it('drops invalid query params safely without throwing', () => {
    const bad = new URLSearchParams(
      'type=scam_type&category=INVALID!!&country=INDIA&pay_min=-100&period=century&posted=999&hours_max=999&sort=drop_table&page=notanumber',
    );
    const parsed = parseJobSearchParams(bad);
    expect(parsed.workTypes).toBeUndefined();
    expect(parsed.category).toBeUndefined();
    expect(parsed.country).toBeUndefined();
    expect(parsed.payMin).toBeUndefined();
    expect(parsed.postedDays).toBeUndefined();
    expect(parsed.hoursMax).toBeUndefined();
    expect(parsed.sort).toBe('newest');
    expect(parsed.page).toBe(1);
    expect(hasActiveJobFilters(parsed)).toBe(false);
  });

  it('formats pay figures and location rules cleanly', () => {
    expect(
      formatPayDisplay({ payMin: 165000, payMax: 205000, currency: 'USD', payPeriod: 'year' }),
    ).toEqual({ text: '$165k – $205k / year', isMissing: false });

    expect(
      formatPayDisplay({ payMin: null, payMax: null, currency: null, payPeriod: null }),
    ).toEqual({ text: 'Pay not stated', isMissing: true });

    expect(
      formatLocationRule({
        locationPolicy: 'countries',
        allowedCountries: ['US', 'CA', 'GB', 'DE', 'IN'],
        allowedRegions: [],
      }),
    ).toBe('US, CA, GB, DE +1');
  });
});

describe('/api/jobs & /go/[id] preview route handlers', () => {
  it('returns cached JSON from /api/jobs and filters server-side', async () => {
    const prevEnv = process.env.WORKER_ENV;
    process.env.WORKER_ENV = 'preview';
    try {
      const res = await apiJobsGet({
        url: new URL('https://example.invalid/api/jobs?type=ai_training&country=US'),
      } as unknown as Parameters<typeof apiJobsGet>[0]);

      expect(res.status).toBe(200);
      expect(res.headers.get('Cache-Control')).toContain('max-age=60');
      expect(res.headers.get('CDN-Cache-Control')).toContain('max-age=60');
      const body = (await res.json()) as {
        ok: boolean;
        items: Array<{ workType: string; locationPolicy: string; allowedCountries: string[] }>;
        total: number;
      };
      expect(body.ok).toBe(true);
      expect(body.total).toBeGreaterThan(0);
      for (const item of body.items) {
        expect(item.workType).toBe('ai_training');
        expect(item.locationPolicy === 'anywhere' || item.allowedCountries.includes('US')).toBe(
          true,
        );
      }
    } finally {
      process.env.WORKER_ENV = prevEnv;
    }
  });

  it('redirects /go/{uuid} and returns 404 on /go/not-a-uuid', async () => {
    const prevEnv = process.env.WORKER_ENV;
    process.env.WORKER_ENV = 'preview';
    try {
      const badRes = await goIdGet({
        params: { id: 'not-a-uuid' },
        url: new URL('https://example.invalid/go/not-a-uuid?url=https://evil.example'),
        request: new Request('https://example.invalid/go/not-a-uuid'),
      } as unknown as Parameters<typeof goIdGet>[0]);
      expect(badRes.status).toBe(404);

      const previewFirst = filterPreviewJobs({ sort: 'newest', page: 1, pageSize: 20 }).items[0]!;
      const beforeClicks = getPreviewClickCount();
      const okRes = await goIdGet({
        params: { id: previewFirst.id },
        url: new URL(`https://example.invalid/go/${previewFirst.id}?url=https://evil.example`),
        request: new Request(`https://example.invalid/go/${previewFirst.id}`, {
          headers: { 'cf-ipcountry': 'IN' },
        }),
      } as unknown as Parameters<typeof goIdGet>[0]);
      expect(okRes.status).toBe(302);
      expect(okRes.headers.get('Location')).toBe(previewFirst.applyUrl);
      expect(getPreviewClickCount()).toBe(beforeClicks + 1);
    } finally {
      process.env.WORKER_ENV = prevEnv;
    }
  });
});

describe('Public SQL filters and log_click under rws_web (PGlite)', () => {
  let pg: PGlite;
  let fullTimeId: string;

  beforeAll(async () => {
    const setup = await createMigratedTestDb();
    pg = setup.pg;

    const co = await pg.query<{ id: string }>(
      `INSERT INTO public.companies (name, slug, domain, verification_tier)
       VALUES ('FilterTest Co', 'filtertest-co', 'filtertest.example', 'A') RETURNING id`,
    );
    const src = await pg.query<{ id: string }>(
      `INSERT INTO public.sources (name, kind, license_mode, trust, allow_listed, enabled)
       VALUES ('FilterTest Source', 'manual', 'manual', 5, true, true) RETURNING id`,
    );
    const cat = await pg.query<{ id: string }>(
      `SELECT id FROM public.categories WHERE slug = 'software-engineering' LIMIT 1`,
    );

    const j1 = await pg.query<{ id: string }>(
      `INSERT INTO public.jobs (
         company_id, source_id, category_id, title, slug, summary, work_type,
         location_policy, allowed_countries, pay_min, pay_max, currency, pay_period,
         apply_url, source_url, link_status, status, posted_at, approved_at, approved_by
       ) VALUES (
         $1, $2, $3, 'Staff Postgres Engineer', 'staff-pg-eng', 'Architect Postgres clusters cleanly.',
         'full_time', 'anywhere', '{}', 150000, 180000, 'USD', 'year',
         'https://filtertest.example/apply/1', 'https://filtertest.example/jobs/1',
         'live', 'approved', now() - interval '3 days', now(), 'manzar'
       ) RETURNING id`,
      [co.rows[0]!.id, src.rows[0]!.id, cat.rows[0]!.id],
    );
    fullTimeId = j1.rows[0]!.id;

    await pg.query(
      `INSERT INTO public.jobs (
         company_id, source_id, category_id, title, slug, summary, work_type,
         location_policy, allowed_countries, pay_min, pay_max, currency, pay_period,
         apply_url, source_url, link_status, status, posted_at, approved_at, approved_by
       ) VALUES (
         $1, $2, $3, 'Part-Time Rust Reviewer', 'pt-rust-reviewer', 'Review Rust benchmarks weekly.',
         'part_time', 'countries', ARRAY['DE','GB'], 40, 55, 'USD', 'hour',
         'https://filtertest.example/apply/2', 'https://filtertest.example/jobs/2',
         'live', 'approved', now() - interval '20 days', now(), 'manzar'
       )`,
      [co.rows[0]!.id, src.rows[0]!.id, cat.rows[0]!.id],
    );
  });

  afterAll(async () => {
    await pg.close();
  });

  it('filters multi workTypes, postedDays, payMin+payPeriod, and logs exactly one IP-free click', async () => {
    const db = asQueryable(pg);

    await pg.exec('BEGIN; SET LOCAL ROLE rws_web;');
    try {
      const multi = await listJobs(db, { workTypes: ['full_time', 'part_time'] });
      expect(multi.total).toBe(2);

      const recentOnly = await listJobs(db, { postedDays: 7 });
      expect(recentOnly.items.map((j) => j.slug)).toEqual(['staff-pg-eng']);

      const highPay = await listJobs(db, { payMin: 70, payPeriod: 'hour' });
      expect(highPay.items.map((j) => j.slug)).toEqual(['staff-pg-eng']);

      const url = await callLogClick(db, {
        kind: 'apply_out',
        targetId: fullTimeId,
        channel: 'web',
        country: 'IN',
      });
      expect(url).toBe('https://filtertest.example/apply/1');
    } finally {
      await pg.exec('COMMIT;');
    }

    const clicks = await pg.query<{
      job_id: string;
      kind: string;
      channel: string;
      country_code: string;
    }>(`SELECT job_id, kind, channel, country_code FROM public.click_events WHERE job_id = $1`, [
      fullTimeId,
    ]);
    expect(clicks.rows).toHaveLength(1);
    expect(clicks.rows[0]).toEqual({
      job_id: fullTimeId,
      kind: 'apply_out',
      channel: 'web',
      country_code: 'IN',
    });

    const cols = await pg.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'click_events'`,
    );
    const colNames = cols.rows.map((c) => c.column_name);
    expect(colNames).not.toContain('ip');
    expect(colNames).not.toContain('ip_address');
    expect(colNames).not.toContain('user_agent');
  });
});
