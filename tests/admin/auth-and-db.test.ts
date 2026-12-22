import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  applyJobActionTx,
  fetchAdminSnapshot,
  manualAddJobTx,
  resolveReportTx,
  updateReferralTx,
  updateSourceTx,
  type AdminSqlClient,
  type AdminSqlExecutor,
} from '../../src/db/admin';
import { validateWorkerEnv } from '../../src/env';
import { authenticateAdminRequest, PREVIEW_MOCK_ACTOR } from '../../src/lib/access';
import { ADMIN_CSRF_COOKIE, ADMIN_CSRF_HEADER, verifyAdminCsrf } from '../../src/lib/security';
import { onRequest } from '../../src/middleware';
import { createMigratedTestDb } from '../db/pglite-helper';
import type { PGlite } from '@electric-sql/pglite';

function createPgliteAdminRoleExecutor(pg: PGlite): AdminSqlExecutor {
  return {
    async query<TRow extends Record<string, unknown> = Record<string, unknown>>(
      text: string,
      params?: unknown[],
    ) {
      return pg.transaction(async (tx) => {
        await tx.exec('SET LOCAL ROLE rws_admin_login');
        const res = await tx.query<TRow>(text, params);
        return { rows: res.rows };
      });
    },
    async transaction<T>(fn: (tx: AdminSqlClient) => Promise<T>): Promise<T> {
      return pg.transaction(async (tx) => {
        await tx.exec('SET LOCAL ROLE rws_admin_login');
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

describe('Admin authentication, CSRF & middleware', () => {
  it('refuses preview-mock when WORKER_ENV is production', () => {
    expect(() =>
      validateWorkerEnv({
        WORKER_ENV: 'production',
        ACCESS_MODE: 'preview-mock',
      }),
    ).toThrow('Invalid env config: ACCESS_MODE');
  });

  it('allows preview-mock only in preview and sets preview-admin actor', async () => {
    const res = await authenticateAdminRequest(new Request('https://preview.example/admin'), {
      WORKER_ENV: 'preview',
      ACCESS_MODE: 'preview-mock',
      TURNSTILE_KEYS_ARE_TEST: 'true',
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.actor).toBe(PREVIEW_MOCK_ACTOR);
      expect(res.showMockBanner).toBe(true);
      expect(res.turnstileKeysAreTest).toBe(true);
    }
  });

  it('verifies Cf-Access-Jwt-Assertion against JWKS in access mode and rejects bad tokens with 403', async () => {
    const { publicKey, privateKey } = await generateKeyPair('RS256');
    const jwk = await exportJWK(publicKey);
    jwk.kid = 'access-key-1';
    jwk.alg = 'RS256';
    jwk.use = 'sig';
    const localJwks = createLocalJWKSet({ keys: [jwk] });

    const env = {
      WORKER_ENV: 'production',
      ACCESS_MODE: 'access',
      CF_ACCESS_TEAM_DOMAIN: 'rws-team.cloudflareaccess.com',
      CF_ACCESS_AUD: 'aud-rws-admin',
      TURNSTILE_KEYS_ARE_TEST: 'false',
    };

    const missingRes = await authenticateAdminRequest(
      new Request('https://rws.example/admin'),
      env,
      { getKey: localJwks },
    );
    expect(missingRes).toEqual({ ok: false, status: 403, message: 'Forbidden' });

    const wrongAudToken = await new SignJWT({ email: 'manzar@example.com' })
      .setProtectedHeader({ alg: 'RS256', kid: 'access-key-1' })
      .setIssuer('https://rws-team.cloudflareaccess.com')
      .setAudience('wrong-audience')
      .setExpirationTime('5m')
      .sign(privateKey);

    const wrongAudRes = await authenticateAdminRequest(
      new Request('https://rws.example/admin', {
        headers: { 'Cf-Access-Jwt-Assertion': wrongAudToken },
      }),
      env,
      { getKey: localJwks },
    );
    expect(wrongAudRes).toEqual({ ok: false, status: 403, message: 'Forbidden' });

    const validToken = await new SignJWT({ email: 'Manzar@Example.com' })
      .setProtectedHeader({ alg: 'RS256', kid: 'access-key-1' })
      .setIssuer('https://rws-team.cloudflareaccess.com')
      .setAudience('aud-rws-admin')
      .setExpirationTime('5m')
      .sign(privateKey);

    const validRes = await authenticateAdminRequest(
      new Request('https://rws.example/admin', {
        headers: { 'Cf-Access-Jwt-Assertion': validToken },
      }),
      env,
      { getKey: localJwks },
    );
    expect(validRes).toEqual({
      ok: true,
      actor: 'manzar@example.com',
      mode: 'access',
      showMockBanner: false,
      turnstileKeysAreTest: false,
    });
  });

  it('middleware rejects /admin and /api/admin/* with 403 without JWT in access mode and enforces CSRF', async () => {
    const prevWorker = process.env.WORKER_ENV;
    const prevAccess = process.env.ACCESS_MODE;
    const prevDomain = process.env.CF_ACCESS_TEAM_DOMAIN;
    const prevAud = process.env.CF_ACCESS_AUD;

    try {
      process.env.WORKER_ENV = 'production';
      process.env.ACCESS_MODE = 'access';
      process.env.CF_ACCESS_TEAM_DOMAIN = 'rws-team.cloudflareaccess.com';
      process.env.CF_ACCESS_AUD = 'aud-rws-admin';

      const ctxAdmin = {
        request: new Request('https://rws.example/admin'),
        locals: {},
      } as unknown as Parameters<typeof onRequest>[0];

      const resAdmin = (await onRequest(ctxAdmin, async () => new Response('ok'))) as Response;
      expect(resAdmin.status).toBe(403);
      expect(resAdmin.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');

      const ctxApi = {
        request: new Request('https://rws.example/api/admin/snapshot'),
        locals: {},
      } as unknown as Parameters<typeof onRequest>[0];

      const resApi = (await onRequest(ctxApi, async () => new Response('ok'))) as Response;
      expect(resApi.status).toBe(403);
      expect(await resApi.json()).toEqual({ ok: false, error: 'Forbidden' });

      // CSRF verification in preview-mock
      process.env.WORKER_ENV = 'preview';
      process.env.ACCESS_MODE = 'preview-mock';

      const badPostCtx = {
        request: new Request('https://preview.example/api/admin/manual-add', {
          method: 'POST',
          headers: { Origin: 'https://evil.example' },
        }),
        locals: {},
      } as unknown as Parameters<typeof onRequest>[0];
      const badPostRes = (await onRequest(badPostCtx, async () => new Response('ok'))) as Response;
      expect(badPostRes.status).toBe(403);

      const goodPostReq = new Request('https://preview.example/api/admin/manual-add', {
        method: 'POST',
        headers: {
          Origin: 'https://preview.example',
          Cookie: `${ADMIN_CSRF_COOKIE}=token123`,
          [ADMIN_CSRF_HEADER]: 'token123',
        },
      });
      expect(verifyAdminCsrf(goodPostReq)).toEqual({ ok: true });
    } finally {
      process.env.WORKER_ENV = prevWorker;
      process.env.ACCESS_MODE = prevAccess;
      process.env.CF_ACCESS_TEAM_DOMAIN = prevDomain;
      process.env.CF_ACCESS_AUD = prevAud;
    }
  });
});

describe('Admin DB transactions under rws_admin_login role (PGlite)', () => {
  let pg: PGlite;
  let adminExec: AdminSqlExecutor;
  let companyId: string;
  let sourceId: string;
  let catId: string;

  beforeAll(async () => {
    const setup = await createMigratedTestDb();
    pg = setup.pg;
    adminExec = createPgliteAdminRoleExecutor(pg);

    const co = await pg.query<{ id: string }>(
      `INSERT INTO public.companies (name, slug, domain, verification_tier)
       VALUES ('Seeded Admin Co', 'seeded-admin-co', 'seeded.example', 'A')
       RETURNING id`,
    );
    companyId = co.rows[0]!.id;

    const src = await pg.query<{ id: string }>(
      `SELECT id FROM public.sources WHERE kind = 'remotive_api' LIMIT 1`,
    );
    sourceId = src.rows[0]!.id;

    const cat = await pg.query<{ id: string }>(
      `SELECT id FROM public.categories WHERE slug = 'software-engineering' LIMIT 1`,
    );
    catId = cat.rows[0]!.id;
  });

  afterAll(async () => {
    await pg.close();
  });

  it('writes review_actions + admin_audit in one transaction and enforces pay rule', async () => {
    const inserted = await pg.query<{ id: string }>(
      `INSERT INTO public.jobs (
         company_id, source_id, category_id, title, slug, summary, work_type,
         location_policy, apply_url, source_url, status, risk_score, risk_band,
         ai_verdict, ai_confidence
       ) VALUES (
         $1, $2, $3, 'Freelance Reviewer Missing Pay', 'freelance-missing-pay',
         'Short original summary describing the freelance review assignment clearly.',
         'freelance', 'anywhere', 'https://seeded.example/apply/1', 'https://seeded.example/jobs/1',
         'review', 22, 'low', 'legit', 0.91
       ) RETURNING id`,
      [companyId, sourceId, catId],
    );
    const jobId = inserted.rows[0]!.id;

    // Pay rule blocks direct approve without pay on non-full-time role
    await expect(
      applyJobActionTx(adminExec, jobId, 'manzar@example.com', { action: 'approve' }),
    ).rejects.toThrow(/Non-full-time roles require a stated pay range/);

    // Verify rollback left zero review_actions
    const actionsBefore = await pg.query<{ cnt: string }>(
      `SELECT count(*) AS cnt FROM public.review_actions WHERE job_id = $1`,
      [jobId],
    );
    expect(Number(actionsBefore.rows[0]!.cnt)).toBe(0);

    // Approve with pay edit succeeds and logs both review_actions (ai_agreed=true) and admin_audit
    const approved = await applyJobActionTx(adminExec, jobId, 'manzar@example.com', {
      action: 'approve',
      edits: { payMin: 45, payMax: 60, currency: 'USD', payPeriod: 'hour' },
      note: 'Verified pay from posting',
    });
    expect(approved.status).toBe('approved');

    const ra = await pg.query<{ action: string; ai_agreed: boolean; actor: string }>(
      `SELECT action, ai_agreed, actor FROM public.review_actions WHERE job_id = $1`,
      [jobId],
    );
    expect(ra.rows).toEqual([{ action: 'approve', ai_agreed: true, actor: 'manzar@example.com' }]);

    const audit = await pg.query<{ action: string; entity_id: string }>(
      `SELECT action, entity_id FROM public.admin_audit WHERE entity_id = $1`,
      [jobId],
    );
    expect(audit.rows).toEqual([{ action: 'job_approve', entity_id: jobId }]);
  });

  it('supports reject -> rescue, spot-check, manual add, report resolution, source calibration gate & referral publish', async () => {
    const manual = await manualAddJobTx(adminExec, 'manzar@example.com', {
      title: 'Manual Remote Backend Role',
      companyName: 'Manual Co',
      companyDomain: 'manualco.example',
      applyUrl: 'https://manualco.example/careers/backend',
      workType: 'full_time',
      categorySlug: 'software-engineering',
      summary: 'Manual Co is hiring a remote backend engineer to maintain Postgres APIs.',
      locationPolicy: 'anywhere',
      allowedCountries: [],
      allowedRegions: [],
      skills: ['PostgreSQL', 'TypeScript'],
    });
    expect(manual.id).toBeTruthy();

    await applyJobActionTx(adminExec, manual.id, 'manzar@example.com', {
      action: 'reject',
      reasonCode: 'low_quality',
    });
    await applyJobActionTx(adminExec, manual.id, 'manzar@example.com', {
      action: 'rescue',
    });

    // Spot-check flow
    const autoJob = await pg.query<{ id: string }>(
      `INSERT INTO public.jobs (
         company_id, source_id, category_id, title, slug, summary, work_type,
         location_policy, apply_url, source_url, status, auto_approved, approved_at, approved_by,
         ai_verdict, ai_confidence
       ) VALUES (
         $1, $2, $3, 'Auto Approved Engineer', 'auto-approved-engineer',
         'Verified engineering role with clear async engineering workflow and pay.',
         'full_time', 'anywhere', 'https://seeded.example/apply/2', 'https://seeded.example/jobs/2',
         'approved', true, now(), 'system', 'legit', 0.96
       ) RETURNING id`,
      [companyId, sourceId, catId],
    );
    await applyJobActionTx(adminExec, autoJob.rows[0]!.id, 'manzar@example.com', {
      action: 'spot_check_ok',
    });

    // Report uphold / dismiss
    const reportedJob = await pg.query<{ id: string }>(
      `INSERT INTO public.jobs (
         company_id, source_id, category_id, title, slug, summary, work_type,
         location_policy, apply_url, source_url, status
       ) VALUES (
         $1, $2, $3, 'Reported Role', 'reported-role',
         'Summary text for a role that will receive user reports.',
         'full_time', 'anywhere', 'https://seeded.example/apply/3', 'https://seeded.example/jobs/3',
         'approved'
       ) RETURNING id`,
      [companyId, sourceId, catId],
    );
    const rJobId = reportedJob.rows[0]!.id;
    await pg.query(`SELECT public.report_job($1, 'expired', 'Closed page', $2)`, [
      rJobId,
      'a'.repeat(64),
    ]);
    await pg.query(`SELECT public.report_job($1, 'expired', 'Confirmed closed', $2)`, [
      rJobId,
      'b'.repeat(64),
    ]);
    const openReports = await pg.query<{ id: string }>(
      `SELECT id FROM public.job_reports WHERE job_id = $1 ORDER BY created_at ASC`,
      [rJobId],
    );
    expect(openReports.rows).toHaveLength(2);
    await resolveReportTx(adminExec, 'manzar@example.com', {
      reportId: openReports.rows[0]!.id,
      resolution: 'dismiss',
    });
    const afterSecondDismiss = await resolveReportTx(adminExec, 'manzar@example.com', {
      reportId: openReports.rows[1]!.id,
      resolution: 'dismiss',
    });
    expect(afterSecondDismiss.jobStatus).toBe('approved');

    // Source allow_listed blocked while calibration not met
    await expect(
      updateSourceTx(adminExec, 'manzar@example.com', {
        sourceId,
        allowListed: true,
      }),
    ).rejects.toThrow(/before calibration passes/);

    // Referral publish constraint + success
    const refRes = await pg.query<{ id: string }>(
      `SELECT id FROM public.referral_programs LIMIT 1`,
    );
    const refId = refRes.rows[0]!.id;
    await expect(
      updateReferralTx(adminExec, 'manzar@example.com', {
        programId: refId,
        status: 'published',
      }),
    ).rejects.toThrow(/needs_recheck = false/);

    await updateReferralTx(adminExec, 'manzar@example.com', {
      programId: refId,
      needsRecheck: false,
      publicPostingAllowed: true,
      termsCheckedAt: '2026-12-11',
      status: 'published',
    });

    await adminExec.query(
      `INSERT INTO public.job_queue (queue, idempotency_key, payload, status, attempts, max_attempts)
       VALUES ('vet', 'dead-test-1', '{}'::jsonb, 'dead', 5, 5)`,
    );

    const snap = await fetchAdminSnapshot(adminExec, false);
    expect(snap.calibrationMet).toBe(false);
    expect(snap.referrals.some((r) => r.status === 'published')).toBe(true);
    expect(snap.audit.length).toBeGreaterThanOrEqual(5);
    expect(snap.deadLetterCount).toBe(1);
  });
});
