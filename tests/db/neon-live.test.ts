import { Pool, neon, neonConfig } from '@neondatabase/serverless';
import { describe, expect, it } from 'vitest';
import { listCategories, listJobs, listReferralPrograms } from '../../src/db/public';
import { publicDb } from '../../src/db/clients';

const RUN_LIVE = process.env.RUN_NEON_DB_TESTS === 'true';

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

describe.skipIf(!RUN_LIVE)('Neon preview branch live role & RLS verification', () => {
  it('has 0001-0004 recorded with non-null sha256 hashes', async () => {
    if (typeof WebSocket !== 'undefined') neonConfig.webSocketConstructor = WebSocket;
    const pool = new Pool({ connectionString: process.env.DATABASE_URL_MIGRATE_PREVIEW });
    try {
      const res = await pool.query<{ version: string; sha256: string | null }>(
        'SELECT version, sha256 FROM public.schema_migrations ORDER BY version',
      );
      const versions = res.rows.map((r: { version: string; sha256: string | null }) => r.version);
      expect(versions).toEqual(
        expect.arrayContaining([
          '0001_init',
          '0002_seed_reference',
          '0003_seed_referral_programs',
          '0004_migration_hashes',
        ]),
      );
      for (const row of res.rows) {
        expect(row.sha256).toMatch(/^[a-f0-9]{64}$/);
      }
    } finally {
      await pool.end();
    }
  });

  it('denies rws_web on every base table and allows public views', async () => {
    const publicSql = neon(process.env.DATABASE_URL_PUBLIC_PREVIEW!);
    await Promise.all(
      BASE_TABLES.map((tbl) =>
        expect(publicSql.query(`SELECT 1 FROM public.${tbl} LIMIT 1`)).rejects.toThrow(
          /permission denied/i,
        ),
      ),
    );

    const db = publicDb({
      WORKER_ENV: 'preview',
      ACCESS_MODE: 'preview-mock',
      DATABASE_URL_PUBLIC: process.env.DATABASE_URL_PUBLIC_PREVIEW,
    });
    const [cats, jobs, refs] = await Promise.all([
      listCategories(db),
      listJobs(db, {}),
      listReferralPrograms(db),
    ]);
    expect(cats.length).toBeGreaterThanOrEqual(13);
    expect(jobs.page).toBe(1);
    expect(Array.isArray(refs)).toBe(true);
  }, 30_000);

  it('enforces worker and admin constraints inside rolled-back transactions', async () => {
    if (typeof WebSocket !== 'undefined') neonConfig.webSocketConstructor = WebSocket;

    const workerPool = new Pool({ connectionString: process.env.DATABASE_URL_WORKER_PREVIEW });
    const worker = await workerPool.connect();
    try {
      await worker.query('BEGIN');
      await expect(
        worker.query(`UPDATE public.referral_programs SET payout_text = 'x'`),
      ).rejects.toThrow(/permission denied/i);
      await worker.query('ROLLBACK');
    } finally {
      worker.release();
      await workerPool.end();
    }

    const adminPool = new Pool({ connectionString: process.env.DATABASE_URL_ADMIN_PREVIEW });
    const admin = await adminPool.connect();
    try {
      await admin.query('BEGIN');
      await expect(admin.query(`DELETE FROM public.jobs`)).rejects.toThrow(/permission denied/i);
      await admin.query('ROLLBACK');
    } finally {
      admin.release();
      await adminPool.end();
    }
  });
});
