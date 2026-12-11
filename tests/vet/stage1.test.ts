import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { runStage1RulesForJob } from '../../scripts/vet/stage1';
import { createMigratedTestDb } from '../db/pglite-helper';

function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

describe('Stage 1 rules runner with PGlite', () => {
  const closers: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (closers.length > 0) {
      const fn = closers.pop();
      if (fn) await fn();
    }
  });

  function mockDeps(status = 200): { fetchImpl: typeof fetch } {
    return {
      fetchImpl: async (input) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url.includes('cloudflare-dns.com')) {
          return new Response(JSON.stringify({ Status: 0, Answer: [{ data: '198.51.100.77' }] }), {
            status: 200,
          });
        }
        if (url.includes('rdap.org')) {
          return new Response(
            JSON.stringify({
              events: [{ eventAction: 'registration', eventDate: '2020-06-01T00:00:00Z' }],
            }),
            { status: 200 },
          );
        }
        return new Response('OK', { status });
      },
    };
  }

  it('passes legitimate ATS job, appends vetting_runs, and keeps vetting status', async () => {
    const { pg, executor } = await createMigratedTestDb();
    closers.push(() => pg.close());

    const comp = await executor.query<{ id: string }>(
      `INSERT INTO public.companies (name, slug, domain, verification_tier)
       VALUES ('Stage1 Good Co', 'stage1-good-co', 'stage1good.example', 'A')
       RETURNING id`,
    );
    const src = await executor.query<{ id: string }>(
      `INSERT INTO public.sources (name, kind, company_id, board_token, base_url, trust)
       VALUES ('gh-good', 'greenhouse_board', $1, 'stage1good', 'https://boards.greenhouse.io/good', 5)
       RETURNING id`,
      [comp.rows[0]!.id],
    );
    const cat = await executor.query<{ id: string }>(
      `SELECT id FROM public.categories WHERE slug = 'software-engineering'`,
    );
    const goodDesc =
      'Stage1 Good Co is building distributed analytics pipelines across North America and Europe. ' +
      'You will architect Postgres streaming workers, review pull requests asynchronously, ' +
      'write comprehensive unit and integration tests, mentor engineers, maintain clear architecture RFCs, ' +
      'collaborate across global time zones, debug latency bottlenecks thoughtfully, and ship transparent releases weekly.';
    const raw = await executor.query<{ id: string }>(
      `INSERT INTO public.raw_postings (source_id, external_id, content_hash, payload)
       VALUES ($1, 'good-1', $2, $3::jsonb)
       RETURNING id`,
      [
        src.rows[0]!.id,
        sha256Hex(goodDesc),
        JSON.stringify({
          description_text: goodDesc,
          salary: '$150,000 - $180,000',
        }),
      ],
    );
    const job = await executor.query<{ id: string }>(
      `INSERT INTO public.jobs (
         source_id, external_id, raw_posting_id, company_id, category_id,
         title, slug, work_type, apply_url, source_url,
         pay_min, pay_max, currency, pay_period, status, link_status, posted_at
       ) VALUES (
         $1, 'good-1', $2, $3, $4,
         'Senior Backend Engineer', 'senior-backend-engineer-good-1', 'full_time',
         'https://boards.greenhouse.io/good/jobs/1', 'https://boards.greenhouse.io/good/jobs/1',
         150000, 180000, 'USD', 'year', 'vetting', 'unchecked', now() - interval '2 days'
       ) RETURNING id`,
      [src.rows[0]!.id, raw.rows[0]!.id, comp.rows[0]!.id, cat.rows[0]!.id],
    );

    const res = await runStage1RulesForJob(executor, job.rows[0]!.id, {
      deps: mockDeps(200),
      now: new Date(),
    });
    expect(res.verdict).toBe('pass');
    expect(res.riskBand).toBe('low');

    const storedJob = await executor.query<{
      status: string;
      link_status: string;
      risk_band: string;
      risk_score: number;
    }>(`SELECT status, link_status, risk_band, risk_score FROM public.jobs WHERE id = $1`, [
      job.rows[0]!.id,
    ]);
    expect(storedJob.rows[0]!.status).toBe('vetting');
    expect(storedJob.rows[0]!.link_status).toBe('live');
    expect(storedJob.rows[0]!.risk_band).toBe('low');

    // Re-running must append a second vetting_runs row, never update the first
    await runStage1RulesForJob(executor, job.rows[0]!.id, {
      deps: mockDeps(200),
      skipLinkProbe: true,
    });
    const runs = await executor.query<{ stage: string; verdict: string }>(
      `SELECT stage, verdict FROM public.vetting_runs WHERE job_id = $1`,
      [job.rows[0]!.id],
    );
    expect(runs.rows).toHaveLength(2);
    expect(runs.rows.every((r) => r.stage === 'rules' && r.verdict === 'pass')).toBe(true);
  });

  it('rejects blocklisted or scam postings and sets reject_reason & status=rejected', async () => {
    const { pg, executor } = await createMigratedTestDb();
    closers.push(() => pg.close());

    await executor.query(
      `INSERT INTO public.blocklist (kind, value, reason)
       VALUES ('phrase', 'send refundable deposit now', 'Known advance-fee scam')`,
    );

    const comp = await executor.query<{ id: string }>(
      `INSERT INTO public.companies (name, slug, domain, verification_tier)
       VALUES ('Shady Co', 'shady-co', 'shady.example', 'B')
       RETURNING id`,
    );
    const src = await executor.query<{ id: string }>(
      `INSERT INTO public.sources (name, kind, base_url, trust)
       VALUES ('manual-src', 'manual', 'https://shady.example', 3)
       RETURNING id`,
    );
    const sharedHash = sha256Hex('shared-copy-hash');
    const raw = await executor.query<{ id: string }>(
      `INSERT INTO public.raw_postings (source_id, external_id, content_hash, payload)
       VALUES ($1, 'scam-1', $2, $3::jsonb)
       RETURNING id`,
      [
        src.rows[0]!.id,
        sharedHash,
        JSON.stringify({
          description: 'Please send refundable deposit now to claim your remote desk.',
        }),
      ],
    );
    const comp2 = await executor.query<{ id: string }>(
      `INSERT INTO public.companies (name, slug, domain) VALUES ('Clone Co', 'clone-co', 'clone.example') RETURNING id`,
    );
    const raw2 = await executor.query<{ id: string }>(
      `INSERT INTO public.raw_postings (source_id, external_id, content_hash, payload)
       VALUES ($1, 'scam-clone', $2, $3::jsonb)
       RETURNING id`,
      [src.rows[0]!.id, sharedHash, JSON.stringify({ description: 'Clone text' })],
    );
    await executor.query(
      `INSERT INTO public.jobs (
         source_id, external_id, raw_posting_id, company_id,
         title, slug, work_type, apply_url, source_url, status
       ) VALUES ($1, 'scam-clone', $2, $3, 'Clone', 'clone-1', 'full_time', 'https://clone.example/a', 'https://clone.example/a', 'vetting')`,
      [src.rows[0]!.id, raw2.rows[0]!.id, comp2.rows[0]!.id],
    );

    const job = await executor.query<{ id: string }>(
      `INSERT INTO public.jobs (
         source_id, external_id, raw_posting_id, company_id,
         title, slug, work_type, apply_url, source_url, status, link_status
       ) VALUES (
         $1, 'scam-1', $2, $3,
         'Remote Clerk', 'remote-clerk-scam-1', 'full_time',
         'https://shady.example/apply', 'https://shady.example/jobs/1',
         'vetting', 'live'
       ) RETURNING id`,
      [src.rows[0]!.id, raw.rows[0]!.id, comp.rows[0]!.id],
    );

    const res = await runStage1RulesForJob(executor, job.rows[0]!.id, {
      deps: mockDeps(200),
      skipLinkProbe: true,
    });
    expect(res.verdict).toBe('hard_reject');
    expect(res.rejectReason).toBe('blocklisted');
    expect(res.flags).toContain('thin_or_copied_description');

    const stored = await executor.query<{ status: string; reject_reason: string | null }>(
      `SELECT status, reject_reason FROM public.jobs WHERE id = $1`,
      [job.rows[0]!.id],
    );
    expect(stored.rows[0]).toEqual({ status: 'rejected', reject_reason: 'blocklisted' });
  });
});
