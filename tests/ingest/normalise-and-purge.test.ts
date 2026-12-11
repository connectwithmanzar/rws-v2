import fs from 'node:fs/promises';
import path from 'node:path';
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runIngest } from '../../scripts/ingest/run';
import { addAtsSource, AddBoardInputSchema } from '../../scripts/ingest/source-add';
import { runPurge } from '../../scripts/purge';
import { createMigratedTestDb } from '../db/pglite-helper';

describe('ingestion pipeline, deduplication, 24h Remotive delay, permissions, and purge', () => {
  let pg: PGlite;

  beforeAll(async () => {
    const setup = await createMigratedTestDb();
    pg = setup.pg;
  });

  afterAll(async () => {
    await pg.close();
  });

  it('ingests 200+ postings across 10 boards + Remotive + Remote OK, deduplicates ATS over aggregator, and adds 0 on rerun', async () => {
    const starterRaw = JSON.parse(
      await fs.readFile(path.resolve(process.cwd(), 'scripts/ingest/starter-boards.json'), 'utf8'),
    ) as unknown[];
    const boards = starterRaw.map((item) => AddBoardInputSchema.parse(item));

    const remotiveFixture = JSON.parse(
      await fs.readFile(path.resolve(process.cwd(), 'tests/ingest/fixtures/remotive.json'), 'utf8'),
    ) as { jobs: Array<Record<string, unknown>> };
    const remoteOkFixture = JSON.parse(
      await fs.readFile(path.resolve(process.cwd(), 'tests/ingest/fixtures/remoteok.json'), 'utf8'),
    ) as Array<Record<string, unknown>>;
    const ashbyFixture = JSON.parse(
      await fs.readFile(path.resolve(process.cwd(), 'tests/ingest/fixtures/ashby.json'), 'utf8'),
    ) as { jobs: Array<Record<string, unknown>> };

    // Expand Remotive & board responses synthetically in-memory so total > 200 postings
    const expandedRemotiveJobs = [
      ...remotiveFixture.jobs,
      ...Array.from({ length: 60 }, (_, idx) => ({
        id: 910000 + idx,
        url: `https://remotive.com/remote-jobs/dev/remote-role-${idx}`,
        title: `Remote Backend Engineer ${idx}`,
        company_name: `Remotive Guild ${idx}`,
        category: 'Software Development',
        tags: ['Go', 'Postgres'],
        job_type: 'full_time',
        publication_date: '2026-12-10T12:00:00',
        candidate_required_location: 'Anywhere',
        salary: '$110,000 - $140,000',
        description: '<p>Confidential raw body never shown in public jobs table.</p>',
      })),
    ];

    const expandedRemoteOk = [
      remoteOkFixture[0],
      remoteOkFixture[1],
      ...Array.from({ length: 40 }, (_, idx) => ({
        id: `rok-${idx}`,
        position: `Remote Product Analyst ${idx}`,
        company: `RemoteOK Labs ${idx}`,
        location: 'Worldwide',
        tags: ['Analytics', 'SQL'],
        url: `https://remoteok.com/remote-jobs/rok-${idx}`,
        apply_url: `https://remoteoklabs${idx}.example/jobs/${idx}`,
        date: '2026-12-10T12:00:00+00:00',
        salary_min: 90000,
        salary_max: 115000,
        description: '<p>Full text only inside raw_postings.</p>',
      })),
    ];

    const mockFetch = (async (urlInput: string | URL | Request) => {
      const url =
        typeof urlInput === 'string'
          ? urlInput
          : urlInput instanceof URL
            ? urlInput.toString()
            : urlInput.url;

      if (url.includes('remotive.com')) {
        return new Response(JSON.stringify({ jobs: expandedRemotiveJobs }), { status: 200 });
      }
      if (url.includes('remoteok.com')) {
        return new Response(JSON.stringify(expandedRemoteOk), { status: 200 });
      }
      if (url.includes('boards-api.greenhouse.io/v1/boards/')) {
        const token = url.split('/boards/')[1]?.split('/')[0] ?? 'board';
        const jobs = Array.from({ length: 20 }, (_, idx) => ({
          id: `${token}-${idx}`,
          title: `Remote Platform Engineer ${idx}`,
          absolute_url: `https://boards.greenhouse.io/${token}/jobs/${idx}`,
          location: { name: 'Remote - Global' },
          updated_at: '2026-12-10T12:00:00Z',
          departments: [{ name: 'Engineering' }],
          content: `<p>Build ${token} systems remotely.</p>`,
        }));
        return new Response(JSON.stringify({ jobs }), { status: 200 });
      }
      if (url.includes('api.lever.co/v0/postings/')) {
        const token = url.split('/postings/')[1]?.split('?')[0] ?? 'lever';
        const jobs = Array.from({ length: 10 }, (_, idx) => ({
          id: `${token}-lev-${idx}`,
          text: `Remote Site Reliability Engineer ${idx}`,
          hostedUrl: `https://jobs.lever.co/${token}/${idx}`,
          createdAt: 1796900000000,
          workplaceType: 'remote',
          categories: { department: 'Engineering', location: 'Remote', commitment: 'Full-time' },
          descriptionPlain: `Operate ${token} infrastructure.`,
        }));
        return new Response(JSON.stringify(jobs), { status: 200 });
      }
      if (url.includes('api.ashbyhq.com/posting-api/job-board/')) {
        const token = url.split('/job-board/')[1]?.split('?')[0] ?? 'ashby';
        if (token === 'supabase') {
          return new Response(JSON.stringify(ashbyFixture), { status: 200 });
        }
        const jobs = Array.from({ length: 10 }, (_, idx) => ({
          id: `${token}-ash-${idx}`,
          title: `Remote Design Systems Engineer ${idx}`,
          jobUrl: `https://jobs.ashbyhq.com/${token}/${idx}`,
          location: 'Remote - Anywhere',
          isRemote: true,
          workplaceType: 'Remote',
          employmentType: 'FullTime',
          department: 'Engineering',
          descriptionPlain: `Build ${token} product workflows.`,
        }));
        return new Response(JSON.stringify({ jobs }), { status: 200 });
      }

      return new Response('Not found', { status: 404 });
    }) as unknown as typeof fetch;

    await pg.exec('BEGIN; SET LOCAL ROLE rws_worker_login;');
    try {
      for (const b of boards) {
        await addAtsSource(pg, b);
      }

      const firstRun = await runIngest(pg, {
        ignoreSchedule: true,
        now: new Date('2026-12-11T10:00:00Z'),
        deps: { fetchImpl: mockFetch, sleep: async () => undefined },
        logger: () => undefined,
      });

      expect(firstRun.sourcesErrored).toBe(0);
      expect(firstRun.totalInserted).toBeGreaterThanOrEqual(200);

      const jobCountRes = await pg.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM public.jobs`,
      );
      const countAfterFirst = jobCountRes.rows[0]?.count ?? 0;
      expect(countAfterFirst).toBeGreaterThanOrEqual(200);

      // Summary is ALWAYS NULL on ingest; no full description copied into jobs
      const summaryCheck = await pg.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM public.jobs WHERE summary IS NOT NULL`,
      );
      expect(summaryCheck.rows[0]?.count).toBe(0);

      // Cross-source deduplication: Supabase "Staff TypeScript Engineer" exists once and points to Ashby (ATS over Remotive)
      const supabaseDupCheck = await pg.query<{ kind: string; count: number }>(
        `SELECT s.kind, count(*)::int AS count
         FROM public.jobs j
         JOIN public.sources s ON s.id = j.source_id
         JOIN public.companies c ON c.id = j.company_id
         WHERE lower(c.name) = 'supabase'
           AND j.title = 'Staff TypeScript Engineer'
         GROUP BY s.kind`,
      );
      expect(supabaseDupCheck.rows).toEqual([{ kind: 'ashby_board', count: 1 }]);

      // Remotive vet tasks wait 24 hours (min_delay_hours = 24)
      const remotiveDelayRes = await pg.query<{ delay_hours: number }>(
        `SELECT round(extract(epoch FROM (q.run_after - q.created_at)) / 3600.0)::int AS delay_hours
         FROM public.job_queue q
         JOIN public.jobs j ON j.id = (q.payload->>'job_id')::uuid
         JOIN public.sources s ON s.id = j.source_id
         WHERE q.queue = 'vet' AND s.kind = 'remotive_api'
         LIMIT 1`,
      );
      expect(remotiveDelayRes.rows[0]?.delay_hours).toBe(24);

      // Rerun adds 0 duplicates
      const secondRun = await runIngest(pg, {
        ignoreSchedule: true,
        now: new Date('2026-12-11T10:05:00Z'),
        deps: { fetchImpl: mockFetch, sleep: async () => undefined },
        logger: () => undefined,
      });
      expect(secondRun.totalInserted).toBe(0);

      const countAfterSecond = (
        await pg.query<{ count: number }>(`SELECT count(*)::int AS count FROM public.jobs`)
      ).rows[0]?.count;
      expect(countAfterSecond).toBe(countAfterFirst);

      // Schedule gating skips sources before poll_hours elapses
      const gatedRun = await runIngest(pg, {
        ignoreSchedule: false,
        now: new Date('2026-12-11T10:15:00Z'),
        deps: { fetchImpl: mockFetch, sleep: async () => undefined },
        logger: () => undefined,
      });
      expect(gatedRun.sourcesProcessed).toBe(0);
      expect(gatedRun.sourcesSkipped).toBeGreaterThanOrEqual(12);

      // Failed adapter writes last_error without crashing the batch
      const errRun = await runIngest(pg, {
        ignoreSchedule: true,
        sourceKind: 'lever_board',
        now: new Date('2026-12-11T11:00:00Z'),
        deps: {
          fetchImpl: (async () =>
            new Response('server error', { status: 500 })) as unknown as typeof fetch,
          sleep: async () => undefined,
        },
        logger: () => undefined,
      });
      expect(errRun.sourcesErrored).toBe(1);
      const srcErr = await pg.query<{ last_error: string | null }>(
        `SELECT last_error FROM public.sources WHERE kind = 'lever_board' LIMIT 1`,
      );
      expect(srcErr.rows[0]?.last_error).toContain('HTTP 500');

      await pg.exec('COMMIT;');
    } catch (err) {
      await pg.exec('ROLLBACK;');
      throw err;
    }

    // Verify rws_web cannot read raw_postings
    await pg.exec('BEGIN; SET LOCAL ROLE rws_web;');
    await expect(pg.query(`SELECT 1 FROM public.raw_postings LIMIT 1`)).rejects.toThrow(
      /permission denied/i,
    );
    await pg.exec('ROLLBACK;');
  });

  it('purges expired raw_postings, old click_events, rate_limits, job_queue, and stale unsubscribed subscribers', async () => {
    const srcId = (
      await pg.query<{ id: string }>(`SELECT id FROM public.sources WHERE kind = 'manual' LIMIT 1`)
    ).rows[0]?.id;
    const anyJobId = (await pg.query<{ id: string }>(`SELECT id FROM public.jobs LIMIT 1`)).rows[0]
      ?.id;
    expect(srcId).toBeDefined();
    expect(anyJobId).toBeDefined();

    await pg.query(
      `INSERT INTO public.raw_postings (source_id, external_id, payload, content_hash, purge_after)
       VALUES ($1, 'expired-raw', '{}'::jsonb, $2, now() - interval '1 day')`,
      [srcId, 'b'.repeat(64)],
    );
    await pg.query(
      `INSERT INTO public.click_events (job_id, kind, channel, created_at)
       VALUES ($1, 'apply_out', 'web', now() - interval '95 days')`,
      [anyJobId],
    );
    await pg.query(
      `INSERT INTO public.rate_limits (bucket, key_hash, window_start, hits)
       VALUES ('subscribe', $1, now() - interval '4 days', 1)`,
      ['c'.repeat(64)],
    );
    await pg.query(
      `INSERT INTO public.job_queue (queue, idempotency_key, status, updated_at)
       VALUES ('ingest', 'purge-test-done-old', 'done', now() - interval '35 days')`,
    );
    await pg.query(
      `INSERT INTO public.subscribers (email, status, token_hash, consent_text_version, unsubscribed_at)
       VALUES ('old-unsub@example.com', 'unsubscribed', $1, '2026-12-v1', now() - interval '35 days')`,
      ['d'.repeat(64)],
    );
    await pg.query(
      `INSERT INTO public.subscribers (email, status, token_hash, consent_text_version, confirmed_at)
       VALUES ('active-sub@example.com', 'confirmed', $1, '2026-12-v1', now())`,
      ['e'.repeat(64)],
    );

    await pg.exec('BEGIN; SET LOCAL ROLE rws_worker_login;');
    const purged = await runPurge(pg);
    await pg.exec('COMMIT;');

    expect(purged.rawPostingsDeleted).toBe(1);
    expect(purged.clickEventsDeleted).toBe(1);
    expect(purged.rateLimitsDeleted).toBe(1);
    expect(purged.jobQueueDeleted).toBeGreaterThanOrEqual(1);
    expect(purged.subscribersDeleted).toBe(1);

    const activeSubLeft = await pg.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM public.subscribers WHERE email = 'active-sub@example.com'`,
    );
    expect(activeSubLeft.rows[0]?.count).toBe(1);
  });
});
