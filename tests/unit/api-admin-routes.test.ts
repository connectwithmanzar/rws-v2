import type { APIContext } from 'astro';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GET as calibrationCsvGet } from '../../src/pages/api/admin/calibration/disagreements.csv';
import { POST as digestUpdatePost } from '../../src/pages/api/admin/digest/update';
import { POST as draftsUpdatePost } from '../../src/pages/api/admin/drafts/update';
import { POST as jobActionPost } from '../../src/pages/api/admin/jobs/[id]/action';
import { POST as manualAddPost } from '../../src/pages/api/admin/manual-add';
import { GET as previewOutboxGet } from '../../src/pages/api/admin/preview-outbox';
import { POST as referralsUpdatePost } from '../../src/pages/api/admin/referrals/update';
import { POST as reportsResolvePost } from '../../src/pages/api/admin/reports/resolve';
import { GET as snapshotGet } from '../../src/pages/api/admin/snapshot';
import { POST as sourcesUpdatePost } from '../../src/pages/api/admin/sources/update';

const ORIGIN = 'https://rws.workers.dev';
const ADMIN_AUTH = {
  actor: 'admin-qa@example.invalid',
  mode: 'preview-mock' as const,
  showMockBanner: true,
  turnstileKeysAreTest: true,
};

function makeCtx(
  req: Request,
  options: {
    authenticated?: boolean;
    params?: Record<string, string>;
  } = {},
): APIContext {
  const locals = options.authenticated
    ? {
        adminAuth: ADMIN_AUTH,
        csrfToken: 'test-csrf-token',
      }
    : {};

  return {
    request: req,
    url: new URL(req.url),
    params: options.params ?? {},
    locals,
    cookies: {} as APIContext['cookies'],
    headers: req.headers,
    site: new URL(ORIGIN),
    generator: 'Astro',
    props: {},
    redirect: (path: string, status = 302) =>
      new Response(null, { status, headers: { Location: path } }),
    rewrite: () => Promise.resolve(new Response()),
    clientAddress: '127.0.0.1',
    isPrerendered: false,
    routePattern: '/api/admin/test',
    currentLocale: undefined,
    preferredLocale: undefined,
    preferredLocaleList: undefined,
    originPathname: new URL(req.url).pathname,
    getActionResult: () => undefined,
    callAction: (() => Promise.resolve({})) as APIContext['callAction'],
    session: undefined,
    csp: undefined,
  } as unknown as APIContext;
}

function jsonPost(path: string, body: unknown): Request {
  return new Request(`${ORIGIN}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: ORIGIN,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('Admin API route handlers (preview-mock mode)', () => {
  let prevWorkerEnv: string | undefined;
  let prevDbAdmin: string | undefined;
  let prevDbPublic: string | undefined;

  beforeEach(() => {
    prevWorkerEnv = process.env.WORKER_ENV;
    prevDbAdmin = process.env.DATABASE_URL_ADMIN;
    prevDbPublic = process.env.DATABASE_URL_PUBLIC;
    process.env.WORKER_ENV = 'preview';
    delete process.env.DATABASE_URL_ADMIN;
    delete process.env.DATABASE_URL_PUBLIC;
    globalThis.__rwsPreviewAdminState = undefined;
    globalThis.__rwsPreviewAlertsState = undefined;
  });

  afterEach(() => {
    if (prevWorkerEnv === undefined) delete process.env.WORKER_ENV;
    else process.env.WORKER_ENV = prevWorkerEnv;
    if (prevDbAdmin === undefined) delete process.env.DATABASE_URL_ADMIN;
    else process.env.DATABASE_URL_ADMIN = prevDbAdmin;
    if (prevDbPublic === undefined) delete process.env.DATABASE_URL_PUBLIC;
    else process.env.DATABASE_URL_PUBLIC = prevDbPublic;
    globalThis.__rwsPreviewAdminState = undefined;
    globalThis.__rwsPreviewAlertsState = undefined;
  });

  it('rejects unauthenticated requests with 403 across every admin API endpoint', async () => {
    const getSnapshot = await snapshotGet(makeCtx(new Request(`${ORIGIN}/api/admin/snapshot`)));
    expect(getSnapshot.status).toBe(403);

    const getCsv = await calibrationCsvGet(
      makeCtx(new Request(`${ORIGIN}/api/admin/calibration/disagreements.csv`)),
    );
    expect(getCsv.status).toBe(403);

    const getOutbox = await previewOutboxGet(
      makeCtx(new Request(`${ORIGIN}/api/admin/preview-outbox`)),
    );
    expect(getOutbox.status).toBe(403);

    const endpoints = [
      () => manualAddPost(makeCtx(jsonPost('/api/admin/manual-add', {}))),
      () =>
        jobActionPost(
          makeCtx(jsonPost('/api/admin/jobs/x/action', {}), {
            params: { id: '10000000-0000-4000-8000-000000000001' },
          }),
        ),
      () => reportsResolvePost(makeCtx(jsonPost('/api/admin/reports/resolve', {}))),
      () => sourcesUpdatePost(makeCtx(jsonPost('/api/admin/sources/update', {}))),
      () => referralsUpdatePost(makeCtx(jsonPost('/api/admin/referrals/update', {}))),
      () => digestUpdatePost(makeCtx(jsonPost('/api/admin/digest/update', {}))),
      () => draftsUpdatePost(makeCtx(jsonPost('/api/admin/drafts/update', {}))),
    ];

    for (const call of endpoints) {
      const res = await call();
      expect(res.status).toBe(403);
    }
  });

  it('returns snapshot + deadLetterCount + calibration disagreements CSV when authenticated', async () => {
    const res = await snapshotGet(
      makeCtx(new Request(`${ORIGIN}/api/admin/snapshot`), { authenticated: true }),
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      ok: boolean;
      snapshot: { deadLetterCount: number; queue: unknown[] };
    };
    expect(data.ok).toBe(true);
    expect(data.snapshot.deadLetterCount).toBe(0);
    expect(data.snapshot.queue.length).toBeGreaterThanOrEqual(20);

    const csvRes = await calibrationCsvGet(
      makeCtx(new Request(`${ORIGIN}/api/admin/calibration/disagreements.csv`), {
        authenticated: true,
      }),
    );
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get('content-type')).toContain('text/csv');
    const csvText = await csvRes.text();
    expect(csvText).toContain('review_action_id,created_at,job_id,job_title,job_slug');
  });

  it('validates and executes manual-add + job actions (approve, edit, reject, missing-pay block, rescue)', async () => {
    const badJson = await manualAddPost(
      makeCtx(jsonPost('/api/admin/manual-add', '{bad-json'), { authenticated: true }),
    );
    expect(badJson.status).toBe(400);

    const badSchema = await manualAddPost(
      makeCtx(
        jsonPost('/api/admin/manual-add', { title: 'Hi', applyUrl: 'http://insecure.example' }),
        { authenticated: true },
      ),
    );
    expect(badSchema.status).toBe(400);

    const created = await manualAddPost(
      makeCtx(
        jsonPost('/api/admin/manual-add', {
          title: 'Async Rust Systems Engineer',
          companyName: 'Helios Systems',
          companyDomain: 'helios.example',
          applyUrl: 'https://helios.example/careers/rust',
          workType: 'full_time',
          seniority: 'senior',
          categorySlug: 'software-engineering',
          summary:
            'Helios Systems hires remote systems engineers for async Rust distributed storage.',
          skills: ['Rust', 'PostgreSQL'],
          locationPolicy: 'anywhere',
          payMin: 150000,
          payMax: 185000,
          currency: 'USD',
          payPeriod: 'year',
        }),
        { authenticated: true },
      ),
    );
    expect(created.status).toBe(201);
    const createdJson = (await created.json()) as { ok: boolean; id: string; slug: string };
    expect(createdJson.ok).toBe(true);
    expect(createdJson.slug).toContain('async-rust-systems-engineer');

    // Non-full-time missing pay is blocked on approve
    const missingPayRes = await jobActionPost(
      makeCtx(
        jsonPost('/api/admin/jobs/10000000-0000-4000-8000-000000000021/action', {
          action: 'approve',
        }),
        { authenticated: true, params: { id: '10000000-0000-4000-8000-000000000021' } },
      ),
    );
    expect(missingPayRes.status).toBe(400);

    // Edit & then approve the freelance job with pay provided
    const editRes = await jobActionPost(
      makeCtx(
        jsonPost('/api/admin/jobs/10000000-0000-4000-8000-000000000021/action', {
          action: 'edit',
          edits: {
            summary: 'Verified pay rate $60-$75/hr for technical documentation reviews.',
            payMin: 60,
            payMax: 75,
            currency: 'USD',
            payPeriod: 'hour',
          },
        }),
        { authenticated: true, params: { id: '10000000-0000-4000-8000-000000000021' } },
      ),
    );
    expect(editRes.status).toBe(200);

    const approveAfterEditRes = await jobActionPost(
      makeCtx(
        jsonPost('/api/admin/jobs/10000000-0000-4000-8000-000000000021/action', {
          action: 'approve',
        }),
        { authenticated: true, params: { id: '10000000-0000-4000-8000-000000000021' } },
      ),
    );
    expect(approveAfterEditRes.status).toBe(200);

    // Reject a queue item
    const rejectRes = await jobActionPost(
      makeCtx(
        jsonPost('/api/admin/jobs/10000000-0000-4000-8000-000000000001/action', {
          action: 'reject',
          reasonCode: 'pay_missing',
          note: 'No verified pay band.',
        }),
        { authenticated: true, params: { id: '10000000-0000-4000-8000-000000000001' } },
      ),
    );
    expect(rejectRes.status).toBe(200);

    // Spot check + rescue
    const spotOkRes = await jobActionPost(
      makeCtx(
        jsonPost('/api/admin/jobs/10000000-0000-4000-8000-000000000101/action', {
          action: 'spot_check_ok',
          note: 'Verified valid.',
        }),
        { authenticated: true, params: { id: '10000000-0000-4000-8000-000000000101' } },
      ),
    );
    expect(spotOkRes.status).toBe(200);

    const rescueRes = await jobActionPost(
      makeCtx(
        jsonPost('/api/admin/jobs/10000000-0000-4000-8000-000000000201/action', {
          action: 'rescue',
        }),
        { authenticated: true, params: { id: '10000000-0000-4000-8000-000000000201' } },
      ),
    );
    expect(rescueRes.status).toBe(200);
  });

  it('handles report resolution, source toggles, referral guardrails, digest/drafts, and preview outbox', async () => {
    const reportRes = await reportsResolvePost(
      makeCtx(
        jsonPost('/api/admin/reports/resolve', {
          reportId: '40000000-0000-4000-8000-000000000001',
          resolution: 'uphold',
          reasonCode: 'expired',
          note: 'Confirmed expired on employer careers page.',
        }),
        { authenticated: true },
      ),
    );
    expect(reportRes.status).toBe(200);

    // Source toggle allowed; allowListed blocked before calibration gate is reached
    const sourceEnable = await sourcesUpdatePost(
      makeCtx(
        jsonPost('/api/admin/sources/update', {
          sourceId: '20000000-0000-4000-8000-000000000001',
          enabled: false,
        }),
        { authenticated: true },
      ),
    );
    expect(sourceEnable.status).toBe(200);

    const sourceAllowListBlocked = await sourcesUpdatePost(
      makeCtx(
        jsonPost('/api/admin/sources/update', {
          sourceId: '20000000-0000-4000-8000-000000000001',
          allowListed: true,
        }),
        { authenticated: true },
      ),
    );
    expect([400, 403, 409]).toContain(sourceAllowListBlocked.status);

    // Referral: OnFrontiers publish must always fail; Turing publish without termsCheckedAt fails; with recheck passes
    const onFrontiersFail = await referralsUpdatePost(
      makeCtx(
        jsonPost('/api/admin/referrals/update', {
          programId: '50000000-0000-4000-8000-000000000007',
          needsRecheck: false,
          termsCheckedAt: '2026-12-11',
          status: 'published',
        }),
        { authenticated: true },
      ),
    );
    expect(onFrontiersFail.status).toBe(400);

    const turingPublishMissingRecheck = await referralsUpdatePost(
      makeCtx(
        jsonPost('/api/admin/referrals/update', {
          programId: '50000000-0000-4000-8000-000000000001',
          status: 'published',
        }),
        { authenticated: true },
      ),
    );
    expect(turingPublishMissingRecheck.status).toBe(400);

    const turingPublishOk = await referralsUpdatePost(
      makeCtx(
        jsonPost('/api/admin/referrals/update', {
          programId: '50000000-0000-4000-8000-000000000001',
          needsRecheck: false,
          termsCheckedAt: '2026-12-11',
          publicPostingAllowed: true,
          status: 'published',
        }),
        { authenticated: true },
      ),
    );
    expect(turingPublishOk.status).toBe(200);

    // Digest & drafts
    const digestRes = await digestUpdatePost(
      makeCtx(
        jsonPost('/api/admin/digest/update', {
          issueId: '90000000-0000-4000-8000-000000000001',
          subject: 'Remote Work Syndicate — Verified Roles (Dec 12)',
          intro: 'Hand-vetted roles for this week.',
          action: 'approve',
        }),
        { authenticated: true },
      ),
    );
    expect(digestRes.status).toBe(200);

    const draftApproveRes = await draftsUpdatePost(
      makeCtx(
        jsonPost('/api/admin/drafts/update', {
          postId: '91000000-0000-4000-8000-000000000001',
          body: 'Updated verified Telegram draft body.',
          action: 'approve',
        }),
        { authenticated: true },
      ),
    );
    expect(draftApproveRes.status).toBe(200);

    const outboxRes = await previewOutboxGet(
      makeCtx(new Request(`${ORIGIN}/api/admin/preview-outbox`), { authenticated: true }),
    );
    expect(outboxRes.status).toBe(200);
    const outboxData = (await outboxRes.json()) as { ok: boolean; emails: unknown[] };
    expect(outboxData.ok).toBe(true);
    expect(Array.isArray(outboxData.emails)).toBe(true);

    // Outbox endpoint hides behind 404 when DATABASE_URL_PUBLIC is set
    process.env.DATABASE_URL_PUBLIC = 'postgres://user:pass@localhost:5432/db';
    const hiddenOutbox = await previewOutboxGet(
      makeCtx(new Request(`${ORIGIN}/api/admin/preview-outbox`), { authenticated: true }),
    );
    expect(hiddenOutbox.status).toBe(404);
  });
});
