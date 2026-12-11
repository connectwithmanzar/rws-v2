import crypto from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  callConfirmSubscription,
  callLogClick,
  callRateLimitHit,
  callReportJob,
  callSubscribe,
  callUnsubscribe,
  getCompanyBySlug,
  getJobBySlug,
  getReferralProgramBySlug,
  listCategories,
  listJobs,
  listReferralPrograms,
} from '../../src/db/public';
import { getCalibrationStatus } from '../../src/db/staff';
import { mapDbError } from '../../src/lib/errors';
import { createMigratedTestDb, type TestPgliteDb } from './pglite-helper';

function requireRowId(rows: Array<{ id: string }>): string {
  const row = rows[0];
  if (!row) throw new Error('Expected RETURNING/SELECT id row');
  return row.id;
}

describe('src/db/public.ts queries and SECURITY DEFINER callers', () => {
  let pg: PGlite;
  let db: TestPgliteDb;
  let jobIdA: string;
  let refId: string;

  beforeAll(async () => {
    const setup = await createMigratedTestDb();
    pg = setup.pg;
    db = setup.db;

    const compA = requireRowId(
      (
        await pg.query<{ id: string }>(
          `INSERT INTO public.companies (name, slug, domain, website_url, hq_country, verification_tier)
           VALUES ('Northstar Systems', 'northstar-systems', 'northstar.example', 'https://northstar.example', 'CA', 'A')
           RETURNING id`,
        )
      ).rows,
    );

    const compB = requireRowId(
      (
        await pg.query<{ id: string }>(
          `INSERT INTO public.companies (name, slug, domain, website_url, hq_country, verification_tier)
           VALUES ('Beacon Labs', 'beacon-labs', 'beacon.example', 'https://beacon.example', 'GB', 'B')
           RETURNING id`,
        )
      ).rows,
    );

    const catEng = requireRowId(
      (
        await pg.query<{ id: string }>(
          `SELECT id FROM public.categories WHERE slug = 'software-engineering' LIMIT 1`,
        )
      ).rows,
    );
    const catAi = requireRowId(
      (
        await pg.query<{ id: string }>(
          `SELECT id FROM public.categories WHERE slug = 'ai-training-data' LIMIT 1`,
        )
      ).rows,
    );
    const srcManual = requireRowId(
      (await pg.query<{ id: string }>(`SELECT id FROM public.sources WHERE kind = 'manual' LIMIT 1`))
        .rows,
    );

    jobIdA = requireRowId(
      (
        await pg.query<{ id: string }>(
          `INSERT INTO public.jobs (
             company_id, source_id, category_id, title, slug, summary, work_type, seniority,
             skills, hours_min, hours_max, location_policy, allowed_countries, tz_min_offset, tz_max_offset,
             pay_min, pay_max, currency, pay_period, pay_source, apply_url, source_url,
             posted_at, status, risk_score, risk_band, approved_at, approved_by
           ) VALUES (
             $1, $2, $3, 'Senior TypeScript Engineer', 'senior-ts-eng',
             'Own remote search APIs and edge caching across distributed teams.',
             'full_time', 'senior', ARRAY['TypeScript','Postgres'], 35, 40,
             'anywhere', '{}', -300, 120,
             140000, 165000, 'USD', 'year', 'posting',
             'https://northstar.example/jobs/ts-eng', 'https://northstar.example/jobs/ts-eng',
             now() - interval '1 hour', 'approved', 10, 'low', now(), 'admin@example.invalid'
           ) RETURNING id`,
          [compA, srcManual, catEng],
        )
      ).rows,
    );

    await pg.query(
      `INSERT INTO public.jobs (
         company_id, source_id, category_id, title, slug, summary, work_type, seniority,
         skills, hours_min, hours_max, location_policy, allowed_countries,
         pay_min, pay_max, currency, pay_period, pay_source, apply_url, source_url,
         posted_at, status, risk_score, risk_band, approved_at, approved_by
       ) VALUES (
         $1, $2, $3, 'Part-Time Python Code Reviewer', 'part-time-py-reviewer',
         'Evaluate model reasoning traces and code quality asynchronously.',
         'ai_training', 'mid', ARRAY['Python','Evaluation'], 10, 20,
         'countries', ARRAY['IN','GB'],
         45, 65, 'USD', 'hour', 'employer',
         'https://beacon.example/jobs/py-rev', 'https://beacon.example/jobs/py-rev',
         now() - interval '2 hours', 'approved', 15, 'low', now(), 'admin@example.invalid'
       )`,
      [compB, srcManual, catAi],
    );

    refId = requireRowId(
      (
        await pg.query<{ id: string }>(
          `INSERT INTO public.referral_programs (
             company_id, slug, name, program_kind, hires_for, payout_text, who_can_refer,
             geography, program_url, terms_url, membership_required, public_posting_allowed,
             affiliate_url, verified_on, verified_source, needs_recheck, terms_checked_at, status
           ) VALUES (
             $1, 'northstar-refer', 'Northstar Talent Referral', 'worker', 'Engineering roles',
             '$1,500 after 90 days', 'Anyone', 'Global',
             'https://northstar.example/refer', 'https://northstar.example/refer-terms',
             false, true, 'https://northstar.example/refer?ref=rws',
             DATE '2026-12-10', 'Verified terms page', false, DATE '2026-12-10', 'published'
           ) RETURNING id`,
          [compA],
        )
      ).rows,
    );
  });

  afterAll(async () => {
    await pg.close();
  });

  it('filters jobs in SQL by keyword, workType, category, country, hoursMax, and sort', async () => {
    // Run queries specifically under rws_web role to verify permission
    await pg.exec('BEGIN; SET LOCAL ROLE rws_web;');
    try {
      const all = await listJobs(db, {});
      expect(all.total).toBe(2);

      const kw = await listJobs(db, { q: 'TypeScript' });
      expect(kw.items.map((j) => j.slug)).toEqual(['senior-ts-eng']);

      const india = await listJobs(db, { country: 'IN' });
      expect(india.total).toBe(2); // 1 anywhere + 1 IN-allowed

      const us = await listJobs(db, { country: 'US' });
      expect(us.items.map((j) => j.slug)).toEqual(['senior-ts-eng']); // anywhere only

      const aiOnly = await listJobs(db, { workType: 'ai_training', hoursMax: 25 });
      expect(aiOnly.items.map((j) => j.slug)).toEqual(['part-time-py-reviewer']);

      const byHours = await listJobs(db, { sort: 'hours_asc' });
      expect(byHours.items[0]?.slug).toBe('part-time-py-reviewer');

      const single = await getJobBySlug(db, 'senior-ts-eng');
      expect(single?.companyName).toBe('Northstar Systems');

      const missing = await getJobBySlug(db, 'does-not-exist');
      expect(missing).toBeNull();

      const company = await getCompanyBySlug(db, 'northstar-systems');
      expect(company?.company.liveRoles).toBe(1);
      expect(company?.roles).toHaveLength(1);

      const cats = await listCategories(db);
      expect(cats.length).toBeGreaterThanOrEqual(13);

      const refs = await listReferralPrograms(db);
      expect(refs).toHaveLength(1);
      expect(refs[0]?.slug).toBe('northstar-refer');

      const refDetail = await getReferralProgramBySlug(db, 'northstar-refer');
      expect(refDetail?.payoutText).toBe('$1,500 after 90 days');
    } finally {
      await pg.exec('ROLLBACK;');
    }
  });

  it('calls SECURITY DEFINER functions as rws_web', async () => {
    const tokenHash = crypto.createHash('sha256').update('sub-token-1').digest('hex');
    const rateKey = crypto.createHash('sha256').update('127.0.0.1|subscribe').digest('hex');
    const repHash = crypto.createHash('sha256').update('127.0.0.1|report').digest('hex');

    await pg.exec('BEGIN; SET LOCAL ROLE rws_web;');
    try {
      expect(
        await callRateLimitHit(db, { bucket: 'subscribe', keyHash: rateKey, windowSeconds: 3600, maxHits: 2 }),
      ).toBe(true);
      expect(
        await callRateLimitHit(db, { bucket: 'subscribe', keyHash: rateKey, windowSeconds: 3600, maxHits: 2 }),
      ).toBe(true);
      expect(
        await callRateLimitHit(db, { bucket: 'subscribe', keyHash: rateKey, windowSeconds: 3600, maxHits: 2 }),
      ).toBe(false);

      const subRes = await callSubscribe(db, {
        email: 'reader@example.com',
        interests: ['ai_training', 'software-engineering'],
        consentVersion: '2026-12-v1',
        tokenHash,
      });
      expect(subRes).toBe('ok');

      const emptySubHash = crypto.createHash('sha256').update('sub-token-empty').digest('hex');
      expect(
        await callSubscribe(db, {
          email: 'empty-interests@example.com',
          interests: [],
          consentVersion: '2026-12-v1',
          tokenHash: emptySubHash,
        }),
      ).toBe('ok');

      expect(await callConfirmSubscription(db, { tokenHash })).toBe(true);
      expect(await callConfirmSubscription(db, { tokenHash })).toBe(false);
      expect(await callUnsubscribe(db, { tokenHash })).toBe(true);

      const applyTarget = await callLogClick(db, {
        kind: 'apply_out',
        targetId: jobIdA,
        channel: 'web',
        country: 'IN',
      });
      expect(applyTarget).toBe('https://northstar.example/jobs/ts-eng');

      const refTarget = await callLogClick(db, {
        kind: 'referral_out',
        targetId: refId,
        channel: 'web',
      });
      expect(refTarget).toBe('https://northstar.example/refer?ref=rws');

      const reportRes = await callReportJob(db, {
        jobId: jobIdA,
        reason: 'wrong_pay',
        details: 'Check currency',
        reporterHash: repHash,
      });
      expect(reportRes).toBe('ok');
    } finally {
      await pg.exec('ROLLBACK;');
    }
  });

  it('reads calibration_status as rws_admin_login and maps DB errors safely', async () => {
    await pg.exec('BEGIN; SET LOCAL ROLE rws_admin_login;');
    try {
      const cal = await getCalibrationStatus(db);
      expect(cal.decisions).toBe(0);
      expect(cal.humanApprovals).toBe(0);
    } finally {
      await pg.exec('ROLLBACK;');
    }

    const mapped = mapDbError(Object.assign(new Error('SELECT secret FROM users'), { code: '42501' }));
    expect(mapped.statusCode).toBe(403);
    expect(mapped.message).not.toContain('SELECT');
    expect(mapped.message).not.toContain('users');
  });
});
