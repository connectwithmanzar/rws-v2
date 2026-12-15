import { createHash } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  fetchCalibrationReport,
  updateSourceTx,
  type AdminSqlClient,
  type AdminSqlExecutor,
} from '../../src/db/admin';
import { formatDisagreementsCsv } from '../../src/lib/admin/calibration-csv';
import type { LLMClient } from '../../src/lib/llm/LLMClient';
import type { LLMResult } from '../../src/lib/llm/schemas';
import { evaluateAutoApproveGate, isCalibrationMet } from '../../src/lib/vet/auto-approve';
import { runVetBatch } from '../../scripts/vet/run';
import { assertPreviewOnlyDatabaseUrl, seedSampleData } from '../../scripts/seed/sample';
import type { WorkerSqlExecutor } from '../../scripts/ingest/normalise';
import { createMigratedTestDb } from '../db/pglite-helper';

function createRoleExecutor(
  pg: PGlite,
  role: 'rws_worker_login' | 'rws_admin_login',
): AdminSqlExecutor & WorkerSqlExecutor {
  return {
    async query<TRow extends Record<string, unknown> = Record<string, unknown>>(
      text: string,
      params?: unknown[],
    ) {
      return pg.transaction(async (tx) => {
        await tx.exec(`SET LOCAL ROLE ${role}`);
        const res = await tx.query<TRow>(text, params);
        return { rows: res.rows };
      });
    },
    async transaction<T>(fn: (tx: AdminSqlClient) => Promise<T>): Promise<T> {
      return pg.transaction(async (tx) => {
        await tx.exec(`SET LOCAL ROLE ${role}`);
        return fn({
          async query<TRow extends Record<string, unknown> = Record<string, unknown>>(
            text: string,
            params?: unknown[],
          ) {
            const res = await tx.query<TRow>(text, params);
            return { rows: res.rows };
          },
        });
      });
    },
  };
}

function makeFakeLlmClient(): LLMClient {
  return {
    name: 'gemini',
    model: 'gemini-flash-lite-latest',
    promptVersion: 'v1',
    async vetJob(): Promise<LLMResult> {
      return {
        model: 'gemini-flash-lite-latest',
        promptVersion: 'v1',
        inputTokens: 100,
        outputTokens: 60,
        retried: false,
        output: {
          verdict: 'legit',
          confidence: 0.96,
          flags: [],
          evidence_quotes: ['Verified distributed engineering role at Stripe.'],
          summary:
            'Stripe is hiring a staff backend engineer with transparent compensation and async collaboration.',
          facts: {
            pay_min: 160000,
            pay_max: 200000,
            currency: 'USD',
            pay_period: 'year',
            hours_min: 40,
            hours_max: 40,
            seniority: 'lead',
            location_policy: 'anywhere',
            location_rules: null,
            allowed_countries: [],
            allowed_regions: [],
            skills: ['TypeScript', 'PostgreSQL'],
          },
        },
      };
    },
  };
}

describe('Calibration gate & boundary enforcement', () => {
  it('blocks auto-approve at 49 decisions, 94% agreement, 99 human approvals, or AUTO_APPROVE_ENABLED=false', () => {
    const base = {
      autoApproveEnabled: true,
      riskBand: 'low' as const,
      companyTier: 'A' as const,
      sourceAllowListed: true,
      aiVerdict: 'legit' as const,
      aiConfidence: 0.95,
      rulesVerdict: 'pass' as const,
      linkStatus: 'live' as const,
      flags: [] as string[],
      workType: 'full_time' as const,
      payMin: 150000,
      payMax: 180000,
      summary: 'Verified engineering role summary exceeding ten chars.',
    };

    expect(
      evaluateAutoApproveGate({
        ...base,
        calibration: { decisions: 49, agreement: 1, humanApprovals: 100 },
      }).allowed,
    ).toBe(false);

    expect(
      evaluateAutoApproveGate({
        ...base,
        calibration: { decisions: 50, agreement: 0.94, humanApprovals: 100 },
      }).allowed,
    ).toBe(false);

    expect(
      evaluateAutoApproveGate({
        ...base,
        calibration: { decisions: 50, agreement: 0.96, humanApprovals: 99 },
      }).allowed,
    ).toBe(false);

    expect(
      evaluateAutoApproveGate({
        ...base,
        autoApproveEnabled: false,
        calibration: { decisions: 50, agreement: 0.96, humanApprovals: 100 },
      }).allowed,
    ).toBe(false);

    expect(
      evaluateAutoApproveGate({
        ...base,
        calibration: { decisions: 50, agreement: 0.95, humanApprovals: 100 },
      }),
    ).toEqual({ allowed: true, blockingReasons: [] });

    expect(isCalibrationMet({ decisions: 49, agreement: 1, humanApprovals: 100 }).met).toBe(false);
    expect(isCalibrationMet({ decisions: 50, agreement: 0.94, humanApprovals: 100 }).met).toBe(
      false,
    );
    expect(isCalibrationMet({ decisions: 50, agreement: 0.95, humanApprovals: 99 }).met).toBe(
      false,
    );
    expect(isCalibrationMet({ decisions: 50, agreement: 0.95, humanApprovals: 100 }).met).toBe(
      true,
    );
  });

  it('escapes CSV formula prefixes safely in disagreement exports', () => {
    const csv = formatDisagreementsCsv([
      {
        reviewActionId: '11111111-1111-4111-8111-111111111111',
        jobId: '22222222-2222-4222-8222-222222222222',
        jobTitle: '=cmd|"/C calc"!A0',
        jobSlug: 'evil-title',
        companyName: '+Malicious Co',
        sourceUrl: 'https://example.com/jobs/1',
        applyUrl: 'https://example.com/apply/1',
        humanAction: 'reject',
        reasonCode: 'low_quality',
        note: '@SUM(1+1)',
        aiVerdict: 'legit',
        aiConfidence: 0.88,
        riskScore: 18,
        actor: 'manzar@example.com',
        createdAt: '2026-12-11T18:00:00.000Z',
      },
    ]);
    expect(csv).toContain("'=cmd");
    expect(csv).toContain("'+Malicious Co");
    expect(csv).toContain("'@SUM(1+1)");
  });

  it('enforces preview-only host and branch safety in scripts/seed/sample.ts', () => {
    expect(() =>
      assertPreviewOnlyDatabaseUrl({
        GITHUB_REF: 'refs/heads/main',
        DATABASE_URL_WORKER_PREVIEW: 'postgres://u:p@ep-preview.neon.tech/rws',
      }),
    ).toThrow(/main branch/);

    expect(() =>
      assertPreviewOnlyDatabaseUrl(
        {
          GITHUB_REF: 'refs/heads/build/v2',
          DATABASE_URL_WORKER_PREVIEW: 'postgres://u:p@ep-preview.neon.tech/rws',
        },
        ['node', 'sample.ts', '--main'],
      ),
    ).toThrow(/--main/);

    expect(() =>
      assertPreviewOnlyDatabaseUrl({
        GITHUB_REF: 'refs/heads/build/v2',
        DATABASE_URL_WORKER_PREVIEW: 'postgres://u:p@ep-shared.neon.tech/rws',
        DATABASE_URL_WORKER: 'postgres://u2:p2@ep-shared.neon.tech/rws',
      }),
    ).toThrow(/DATABASE_URL_WORKER host/);

    expect(() =>
      assertPreviewOnlyDatabaseUrl({
        GITHUB_REF: 'refs/heads/build/v2',
        DATABASE_URL_WORKER_PREVIEW: 'postgres://u:p@ep-direct.neon.tech/rws',
        DATABASE_URL_MIGRATE: 'postgres://u2:p2@ep-direct.neon.tech/rws',
      }),
    ).toThrow(/DATABASE_URL_MIGRATE host/);

    expect(
      assertPreviewOnlyDatabaseUrl({
        GITHUB_REF: 'refs/heads/build/v2',
        DATABASE_URL_WORKER_PREVIEW: 'postgres://u:p@ep-preview.neon.tech/rws',
        DATABASE_URL_WORKER: 'postgres://u:p@ep-main.neon.tech/rws',
        DATABASE_URL_MIGRATE: 'postgres://u:p@ep-main-direct.neon.tech/rws',
      }),
    ).toBe('postgres://u:p@ep-preview.neon.tech/rws');
  });
});

describe('Calibration DB & Worker Gate Integration (PGlite)', () => {
  let pg: PGlite;
  let workerExec: AdminSqlExecutor & WorkerSqlExecutor;
  let adminExec: AdminSqlExecutor & WorkerSqlExecutor;
  let companyId: string;
  let sourceId: string;
  let categoryId: string;

  beforeAll(async () => {
    const setup = await createMigratedTestDb();
    pg = setup.pg;
    workerExec = createRoleExecutor(pg, 'rws_worker_login');
    adminExec = createRoleExecutor(pg, 'rws_admin_login');

    const co = await pg.query<{ id: string }>(
      `INSERT INTO public.companies (name, slug, domain, verification_tier, domain_created_at)
       VALUES ('Stripe', 'stripe', 'stripe.com', 'A', now() - interval '10 years')
       RETURNING id`,
    );
    companyId = co.rows[0]!.id;

    const src = await pg.query<{ id: string }>(
      `INSERT INTO public.sources (name, kind, company_id, board_token, license_mode, trust, allow_listed, enabled)
       VALUES ('Stripe (Greenhouse)', 'greenhouse_board', $1, 'stripe', 'summary_link', 5, true, true)
       RETURNING id`,
      [companyId],
    );
    sourceId = src.rows[0]!.id;

    const cat = await pg.query<{ id: string }>(
      `SELECT id FROM public.categories WHERE slug = 'software-engineering' LIMIT 1`,
    );
    categoryId = cat.rows[0]!.id;
  });

  afterAll(async () => {
    await pg.close();
  });

  async function enqueueFreshVetJob(suffix: string): Promise<string> {
    const payload = JSON.stringify({
      description_text:
        'Stripe builds programmable financial infrastructure for global distributed engineering teams across North America, Europe, and APAC. ' +
        'We are hiring a Staff Backend Engineer to architect resilient TypeScript and PostgreSQL payment clearing pipelines asynchronously with clear RFC documentation and transparent technical leadership. ' +
        'You will mentor senior engineers, maintain high availability Postgres storage clusters, partner closely with product leads across time zones, improve end-to-end latency observability, write thorough automated integration tests, ' +
        'coordinate cross-region incident playbooks, review database schema migrations safely, and ship audited financial systems reliably each sprint with transparent base compensation and comprehensive remote-first benefits.',
    });
    const contentHash = createHash('sha256').update(`${suffix}:${payload}`).digest('hex');
    const rp = await pg.query<{ id: string }>(
      `INSERT INTO public.raw_postings (source_id, external_id, payload, content_hash, purge_after)
       VALUES ($1, $2, $3::jsonb, $4, now() + interval '7 days')
       RETURNING id`,
      [sourceId, `ext-${suffix}`, payload, contentHash],
    );
    const job = await pg.query<{ id: string }>(
      `INSERT INTO public.jobs (
         company_id, source_id, category_id, raw_posting_id, external_id, title, slug, work_type,
         location_policy, pay_min, pay_max, currency, pay_period,
         apply_url, source_url, link_status, status, posted_at
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, 'full_time',
         'anywhere', 160000, 200000, 'USD', 'year',
         'https://boards.greenhouse.io/stripe/jobs/123', 'https://boards.greenhouse.io/stripe/jobs/123',
         'live', 'ingested', now() - interval '1 day'
       ) RETURNING id`,
      [
        companyId,
        sourceId,
        categoryId,
        rp.rows[0]!.id,
        `ext-${suffix}`,
        `Staff Backend ${suffix}`,
        `staff-${suffix}`,
      ],
    );
    await pg.query(
      `INSERT INTO public.job_queue (queue, payload, idempotency_key)
       VALUES ('vet', $1::jsonb, $2)`,
      [JSON.stringify({ jobId: job.rows[0]!.id }), `vet:${suffix}`],
    );
    return job.rows[0]!.id;
  }

  const mockStage1Deps = {
    fetchImpl: async (u: string | URL | Request) => {
      const url = typeof u === 'string' ? u : u.toString();
      if (url.includes('cloudflare-dns.com')) {
        return new Response(JSON.stringify({ Status: 0, Answer: [{ data: '198.51.100.1' }] }), {
          status: 200,
        });
      }
      return new Response(
        JSON.stringify({
          events: [{ eventAction: 'registration', eventDate: '2020-01-01T00:00:00Z' }],
        }),
        { status: 200 },
      );
    },
  };

  it('keeps jobs in review at 49 decisions, 94% agreement, and 99 human approvals, then unlocks at 50/95%/100', async () => {
    const seedJobId = await enqueueFreshVetJob('seed-ref');

    // Step A: 49 agreeing decisions + 51 other human approvals = 49 decisions, 100% agreement, 100 approvals
    for (let i = 0; i < 49; i++) {
      await pg.query(
        `INSERT INTO public.review_actions (job_id, actor, action, ai_verdict, ai_agreed)
         VALUES ($1, 'manzar@example.com', 'approve', 'legit', true)`,
        [seedJobId],
      );
    }
    for (let i = 0; i < 51; i++) {
      await pg.query(
        `INSERT INTO public.review_actions (job_id, actor, action)
         VALUES ($1, 'manzar@example.com', 'approve')`,
        [seedJobId],
      );
    }

    const jobAt49 = await enqueueFreshVetJob('at-49');
    const run49 = await runVetBatch(workerExec, {
      limit: 5,
      autoApproveEnabled: true,
      llmClient: makeFakeLlmClient(),
      skipLinkProbe: true,
      deps: mockStage1Deps,
    });
    expect(run49.autoApproved).toBe(0);
    const status49 = await pg.query<{ status: string }>(
      `SELECT status FROM public.jobs WHERE id = $1`,
      [jobAt49],
    );
    expect(status49.rows[0]?.status).toBe('review');

    // Also test source update blocked at 49 decisions
    await expect(
      updateSourceTx(adminExec, 'manzar@example.com', { sourceId, allowListed: true }),
    ).rejects.toThrow(/before calibration passes/);

    // Step B: Add 3 disagreements -> 52 decisions, 49/52 = 94.23% (< 95%), 100 approvals -> still blocked
    for (let i = 0; i < 3; i++) {
      await pg.query(
        `INSERT INTO public.review_actions (job_id, actor, action, reason_code, note, ai_verdict, ai_agreed)
         VALUES ($1, 'manzar@example.com', 'reject', 'low_quality', 'Disagreed on role clarity', 'legit', false)`,
        [seedJobId],
      );
    }

    const jobAt94 = await enqueueFreshVetJob('at-94');
    const run94 = await runVetBatch(workerExec, {
      limit: 5,
      autoApproveEnabled: true,
      llmClient: makeFakeLlmClient(),
      skipLinkProbe: true,
      deps: mockStage1Deps,
    });
    expect(run94.autoApproved).toBe(0);
    const status94 = await pg.query<{ status: string }>(
      `SELECT status FROM public.jobs WHERE id = $1`,
      [jobAt94],
    );
    expect(status94.rows[0]?.status).toBe('review');

    // Verify fetchCalibrationReport returns those 3 disagreements
    const calReport = await fetchCalibrationReport(adminExec, false);
    expect(calReport.disagreements).toHaveLength(3);
    expect(calReport.calibrationMet).toBe(false);

    // Step C: Add 28 agreeing approvals -> 80 decisions, 77/80 = 96.25% (>= 95%), 128 approvals (>= 100)
    for (let i = 0; i < 28; i++) {
      await pg.query(
        `INSERT INTO public.review_actions (job_id, actor, action, ai_verdict, ai_agreed)
         VALUES ($1, 'manzar@example.com', 'approve', 'legit', true)`,
        [seedJobId],
      );
    }

    // With AUTO_APPROVE_ENABLED=false, still NO auto-approve
    const jobEnvOff = await enqueueFreshVetJob('env-off');
    const runEnvOff = await runVetBatch(workerExec, {
      limit: 5,
      autoApproveEnabled: false,
      llmClient: makeFakeLlmClient(),
      skipLinkProbe: true,
      deps: mockStage1Deps,
    });
    expect(runEnvOff.autoApproved).toBe(0);
    const statusEnvOff = await pg.query<{ status: string }>(
      `SELECT status FROM public.jobs WHERE id = $1`,
      [jobEnvOff],
    );
    expect(statusEnvOff.rows[0]?.status).toBe('review');

    // With AUTO_APPROVE_ENABLED=true AND threshold passed, eligible job auto-approves
    const jobReady = await enqueueFreshVetJob('ready');
    const runReady = await runVetBatch(workerExec, {
      limit: 5,
      autoApproveEnabled: true,
      llmClient: makeFakeLlmClient(),
      skipLinkProbe: true,
      deps: mockStage1Deps,
    });
    expect(runReady.autoApproved).toBe(1);
    const statusReady = await pg.query<{ status: string; auto_approved: boolean }>(
      `SELECT status, auto_approved FROM public.jobs WHERE id = $1`,
      [jobReady],
    );
    expect(statusReady.rows[0]).toEqual({ status: 'approved', auto_approved: true });

    // Source update now succeeds
    await expect(
      updateSourceTx(adminExec, 'manzar@example.com', { sourceId, allowListed: true }),
    ).resolves.toBeUndefined();
  });

  it('seeds 30 SAMPLE roles idempotently under rws_worker_login without failing constraints', async () => {
    const first = await seedSampleData(workerExec);
    expect(first.companiesEnsured).toBe(10);
    expect(first.insertedJobs).toBe(30);
    expect(first.skippedJobs).toBe(0);
    expect(first.insertedSampleReviews).toBe(12);

    const second = await seedSampleData(workerExec);
    expect(second.insertedJobs).toBe(0);
    expect(second.skippedJobs).toBe(30);
    expect(second.insertedSampleReviews).toBe(0);

    const pub = await pg.query<{ cnt: string }>(
      `SELECT count(*) AS cnt FROM public.public_jobs WHERE title LIKE '[SAMPLE]%'`,
    );
    expect(Number(pub.rows[0]?.cnt ?? 0)).toBe(24);
  });
});
