import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { createMigratedTestDb } from './pglite-helper';

const BASE_TABLES = [
  'categories',
  'companies',
  'sources',
  'blocklist',
  'raw_postings',
  'jobs',
  'vetting_runs',
  'review_actions',
  'referral_programs',
  'subscribers',
  'digest_issues',
  'channel_posts',
  'click_events',
  'job_reports',
  'rate_limits',
  'ai_usage',
  'job_queue',
  'admin_audit',
  'schema_migrations',
] as const;

describe('database roles, RLS, and constraints', () => {
  let pg: PGlite;

  beforeAll(async () => {
    const setup = await createMigratedTestDb();
    pg = setup.pg;
  });

  afterAll(async () => {
    await pg.close();
  });

  it('denies rws_web (rws_public) direct SELECT on every single base table', async () => {
    await pg.exec('BEGIN; SET LOCAL ROLE rws_web;');
    try {
      for (const table of BASE_TABLES) {
        await pg.exec('SAVEPOINT sp_tbl;');
        let denied = false;
        try {
          await pg.query(`SELECT * FROM public.${table} LIMIT 1`);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          expect(msg).toMatch(/permission denied/i);
          denied = true;
        } finally {
          await pg.exec('ROLLBACK TO SAVEPOINT sp_tbl; RELEASE SAVEPOINT sp_tbl;');
        }
        expect(denied, `Expected permission denied on public.${table} for rws_web`).toBe(true);
      }
    } finally {
      await pg.exec('ROLLBACK;');
    }
  });

  it('enforces views, pay rule, summary rule, referral publish gate, two-report unpublish, and role boundaries', async () => {
    // Seed company + source for job tests
    const companyRes = await pg.query<{ id: string }>(
      `INSERT INTO public.companies (name, slug, domain, verification_tier)
       VALUES ('Constraint Co', 'constraint-co', 'constraint.example', 'A')
       RETURNING id`,
    );
    const companyId = companyRes.rows[0]?.id;
    const srcRes = await pg.query<{ id: string }>(
      `SELECT id FROM public.sources WHERE kind = 'manual' LIMIT 1`,
    );
    const sourceId = srcRes.rows[0]?.id;
    if (!companyId || !sourceId) throw new Error('Seed setup failed');

    // 1. Pay rule CHECK blocks approved freelance/part_time/ai_training without pay
    for (const workType of ['freelance', 'part_time', 'ai_training']) {
      await expect(
        pg.query(
          `INSERT INTO public.jobs (company_id, source_id, title, slug, summary, work_type, apply_url, source_url, status)
           VALUES ($1, $2, 'Missing pay role', $3, 'Summary written by us.', $4, 'https://constraint.example/apply', 'https://constraint.example/jobs/1', 'approved')`,
          [companyId, sourceId, `missing-pay-${workType}`, workType],
        ),
      ).rejects.toThrow(/check constraint/i);
    }

    // 2. Summary CHECK blocks approved job with NULL summary
    await expect(
      pg.query(
        `INSERT INTO public.jobs (company_id, source_id, title, slug, summary, work_type, apply_url, source_url, status)
         VALUES ($1, $2, 'No summary FT role', 'no-summary-ft', NULL, 'full_time', 'https://constraint.example/apply', 'https://constraint.example/jobs/2', 'approved')`,
        [companyId, sourceId],
      ),
    ).rejects.toThrow(/check constraint/i);

    // 3. Approved full-time role without pay succeeds when summary is set
    const approvedFtRes = await pg.query<{ id: string }>(
      `INSERT INTO public.jobs (company_id, source_id, title, slug, summary, work_type, apply_url, source_url, status, approved_at, approved_by)
       VALUES ($1, $2, 'Staff Platform Engineer', 'staff-platform-eng', 'Build reliable remote worker tooling.', 'full_time', 'https://constraint.example/apply/ft', 'https://constraint.example/jobs/ft', 'approved', now(), 'admin@example.invalid')
       RETURNING id`,
      [companyId, sourceId],
    );
    const jobId = approvedFtRes.rows[0]?.id;
    if (!jobId) throw new Error('Job insert failed');

    // 4. Non-approved, expired, deleted, and dead-link jobs stay hidden from public_jobs
    await pg.query(
      `INSERT INTO public.jobs (company_id, source_id, title, slug, summary, work_type, apply_url, source_url, status, valid_through)
       VALUES
         ($1, $2, 'Review role', 'hidden-review', 'Pending review.', 'full_time', 'https://constraint.example/r', 'https://constraint.example/jr', 'review', NULL),
         ($1, $2, 'Expired date role', 'hidden-expired-date', 'Expired listing.', 'full_time', 'https://constraint.example/e', 'https://constraint.example/je', 'approved', now() - interval '1 day')`,
      [companyId, sourceId],
    );
    await pg.query(
      `INSERT INTO public.jobs (company_id, source_id, title, slug, summary, work_type, apply_url, source_url, status, link_status)
       VALUES ($1, $2, 'Dead link role', 'hidden-dead', 'Dead listing.', 'full_time', 'https://constraint.example/d', 'https://constraint.example/jd', 'approved', 'dead')`,
      [companyId, sourceId],
    );

    const viewRows = await pg.query<{ slug: string }>(
      `SELECT slug FROM public.public_jobs ORDER BY slug`,
    );
    expect(viewRows.rows.map((r) => r.slug)).toEqual(['staff-platform-eng']);

    // 5. Referral program cannot be published while needs_recheck = true
    await expect(
      pg.query(
        `UPDATE public.referral_programs SET status = 'published' WHERE needs_recheck = true AND id = (SELECT id FROM public.referral_programs LIMIT 1)`,
      ),
    ).rejects.toThrow(/check constraint/i);

    // 6. Two distinct reports auto-unpublish an approved role
    const hash1 = crypto.createHash('sha256').update('reporter-1').digest('hex');
    const hash2 = crypto.createHash('sha256').update('reporter-2').digest('hex');

    await pg.exec('BEGIN; SET LOCAL ROLE rws_web;');
    await pg.query(
      `SELECT public.report_job($1::uuid, 'expired', 'Posting says closed', $2)`,
      [jobId, hash1],
    );
    let during = await pg.query<{ slug: string }>(`SELECT slug FROM public.public_jobs WHERE id = $1`, [
      jobId,
    ]);
    expect(during.rows).toHaveLength(1);

    await pg.query(
      `SELECT public.report_job($1::uuid, 'scam', 'Suspicious follow-up', $2)`,
      [jobId, hash2],
    );
    during = await pg.query<{ slug: string }>(`SELECT slug FROM public.public_jobs WHERE id = $1`, [
      jobId,
    ]);
    expect(during.rows).toHaveLength(0);
    await pg.exec('COMMIT;');

    const statusCheck = await pg.query<{ status: string; report_count: number }>(
      `SELECT status, report_count FROM public.jobs WHERE id = $1`,
      [jobId],
    );
    expect(statusCheck.rows[0]).toEqual({ status: 'under_review', report_count: 2 });

    // 7. Admin cannot hard-delete jobs, companies, referral_programs, or subscribers
    await pg.exec('BEGIN; SET LOCAL ROLE rws_admin_login;');
    for (const tbl of ['jobs', 'companies', 'referral_programs', 'subscribers']) {
      await pg.exec('SAVEPOINT sp_del;');
      let blocked = false;
      try {
        await pg.query(`DELETE FROM public.${tbl}`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        expect(msg).toMatch(/permission denied/i);
        blocked = true;
      } finally {
        await pg.exec('ROLLBACK TO SAVEPOINT sp_del; RELEASE SAVEPOINT sp_del;');
      }
      expect(blocked, `Expected admin DELETE blocked on ${tbl}`).toBe(true);
    }
    await pg.exec('ROLLBACK;');

    // 8. Worker cannot update referral_programs or delete jobs
    await pg.exec('BEGIN; SET LOCAL ROLE rws_worker_login;');
    await expect(
      pg.query(`UPDATE public.referral_programs SET payout_text = 'tampered'`),
    ).rejects.toThrow(/permission denied/i);
    await pg.exec('ROLLBACK;');

    await pg.exec('BEGIN; SET LOCAL ROLE rws_worker_login;');
    await expect(pg.query(`DELETE FROM public.jobs`)).rejects.toThrow(/permission denied/i);
    await pg.exec('ROLLBACK;');
  });
});
