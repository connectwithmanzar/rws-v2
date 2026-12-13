import type { APIContext } from 'astro';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { POST as referralsUpdatePostForGoTest } from '../../src/pages/api/admin/referrals/update';
import { GET as jobsGet } from '../../src/pages/api/jobs';
import { GET as matchIndexGet } from '../../src/pages/api/match-index.json';
import { POST as reportPost } from '../../src/pages/api/report';
import { POST as subscribePost } from '../../src/pages/api/subscribe';
import { GET as goJobGet } from '../../src/pages/go/[id]';
import { GET as goRefGet } from '../../src/pages/go/ref/[id]';

const ORIGIN = 'https://rws.workers.dev';

function makeCtx(req: Request, params: Record<string, string> = {}): APIContext {
  return {
    request: req,
    url: new URL(req.url),
    params,
    locals: {},
    cookies: {} as APIContext['cookies'],
    headers: req.headers,
    site: new URL(ORIGIN),
    generator: 'Astro',
    props: {},
    redirect: (path: string, status = 302) =>
      new Response(null, { status, headers: { Location: path } }),
    rewrite: () => Promise.resolve(new Response()),
    clientAddress: '198.51.100.10',
    isPrerendered: false,
    routePattern: '/api/public/test',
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

describe('Public API & redirect route handlers', () => {
  let prevWorkerEnv: string | undefined;
  let prevDbPublic: string | undefined;
  let prevSiteUrl: string | undefined;
  let prevTurnstileSecret: string | undefined;

  beforeEach(() => {
    prevWorkerEnv = process.env.WORKER_ENV;
    prevDbPublic = process.env.DATABASE_URL_PUBLIC;
    prevSiteUrl = process.env.PUBLIC_SITE_URL;
    prevTurnstileSecret = process.env.TURNSTILE_SECRET_KEY;

    process.env.WORKER_ENV = 'preview';
    process.env.PUBLIC_SITE_URL = ORIGIN;
    delete process.env.DATABASE_URL_PUBLIC;
    delete process.env.TURNSTILE_SECRET_KEY;
    globalThis.__rwsPreviewAdminState = undefined;
    globalThis.__rwsPreviewAlertsState = undefined;
  });

  afterEach(() => {
    if (prevWorkerEnv === undefined) delete process.env.WORKER_ENV;
    else process.env.WORKER_ENV = prevWorkerEnv;
    if (prevDbPublic === undefined) delete process.env.DATABASE_URL_PUBLIC;
    else process.env.DATABASE_URL_PUBLIC = prevDbPublic;
    if (prevSiteUrl === undefined) delete process.env.PUBLIC_SITE_URL;
    else process.env.PUBLIC_SITE_URL = prevSiteUrl;
    if (prevTurnstileSecret === undefined) delete process.env.TURNSTILE_SECRET_KEY;
    else process.env.TURNSTILE_SECRET_KEY = prevTurnstileSecret;
    globalThis.__rwsPreviewAdminState = undefined;
    globalThis.__rwsPreviewAlertsState = undefined;
  });

  it('serves /api/jobs with filtering, cache headers, and preview error simulation', async () => {
    const okRes = await jobsGet(
      makeCtx(new Request(`${ORIGIN}/api/jobs?work_type=full_time&q=engineer`)),
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get('cache-control')).toContain('max-age=60');
    const json = (await okRes.json()) as { ok: boolean; items: unknown[]; total: number };
    expect(json.ok).toBe(true);
    expect(json.total).toBeGreaterThan(0);

    const errRes = await jobsGet(makeCtx(new Request(`${ORIGIN}/api/jobs?state=error`)));
    expect(errRes.status).toBe(500);
  });

  it('serves /api/match-index.json with normal, empty, and error preview states', async () => {
    const okRes = await matchIndexGet(makeCtx(new Request(`${ORIGIN}/api/match-index.json`)));
    expect(okRes.status).toBe(200);
    const data = (await okRes.json()) as { ok: boolean; items: unknown[]; total: number };
    expect(data.ok).toBe(true);
    expect(data.total).toBeGreaterThan(0);

    const emptyRes = await matchIndexGet(
      makeCtx(new Request(`${ORIGIN}/api/match-index.json?state=empty`)),
    );
    expect(emptyRes.status).toBe(200);
    const emptyData = (await emptyRes.json()) as { total: number };
    expect(emptyData.total).toBe(0);

    const errRes = await matchIndexGet(
      makeCtx(new Request(`${ORIGIN}/api/match-index.json?state=error`)),
    );
    expect(errRes.status).toBe(500);
  });

  it('enforces same-origin, validation, Turnstile, and rate limits on /api/subscribe', async () => {
    const crossOrigin = await subscribePost(
      makeCtx(
        new Request(`${ORIGIN}/api/subscribe`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
          body: JSON.stringify({}),
        }),
      ),
    );
    expect(crossOrigin.status).toBe(403);

    const badJson = await subscribePost(
      makeCtx(
        new Request(`${ORIGIN}/api/subscribe`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
          body: '{broken',
        }),
      ),
    );
    expect(badJson.status).toBe(400);

    const missingConsent = await subscribePost(
      makeCtx(
        new Request(`${ORIGIN}/api/subscribe`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
          body: JSON.stringify({
            email: 'reader@example.com',
            interests: ['software-engineering'],
            consentChecked: false,
            consentVersion: '2026-12-v1',
            turnstileToken: 'preview-pass',
          }),
        }),
      ),
    );
    expect(missingConsent.status).toBe(400);

    process.env.TURNSTILE_SECRET_KEY = '1x0000000000000000000000000000000AA';
    const prevFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ success: false, 'error-codes': ['invalid-input-response'] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;

    const turnstileFail = await subscribePost(
      makeCtx(
        new Request(`${ORIGIN}/api/subscribe`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
          body: JSON.stringify({
            email: 'reader@example.com',
            interests: ['software-engineering'],
            consentChecked: true,
            consentVersion: '2026-12-v1',
            turnstileToken: 'bad-token',
          }),
        }),
      ),
    );
    globalThis.fetch = prevFetch;
    delete process.env.TURNSTILE_SECRET_KEY;
    expect(turnstileFail.status).toBe(400);

    // Rate limit check (limit is 5 hits/hour/IP in preview alerts store)
    for (let i = 1; i <= 5; i++) {
      const okSub = await subscribePost(
        makeCtx(
          new Request(`${ORIGIN}/api/subscribe`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Origin: ORIGIN,
              'CF-Connecting-IP': '203.0.113.42',
            },
            body: JSON.stringify({
              email: `reader-${i}@example.com`,
              interests: ['software-engineering'],
              consentChecked: true,
              consentVersion: '2026-12-v1',
              turnstileToken: 'preview-pass',
            }),
          }),
        ),
      );
      expect(okSub.status).toBe(200);
    }

    const rateLimited = await subscribePost(
      makeCtx(
        new Request(`${ORIGIN}/api/subscribe`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: ORIGIN,
            'CF-Connecting-IP': '203.0.113.42',
          },
          body: JSON.stringify({
            email: 'reader-6@example.com',
            interests: ['software-engineering'],
            consentChecked: true,
            consentVersion: '2026-12-v1',
            turnstileToken: 'preview-pass',
          }),
        }),
      ),
    );
    expect(rateLimited.status).toBe(429);
  });

  it('validates /api/report submissions (cross-origin, malformed body, valid submit)', async () => {
    const crossOrigin = await reportPost(
      makeCtx(
        new Request(`${ORIGIN}/api/report`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: 'https://other.example' },
          body: JSON.stringify({}),
        }),
      ),
    );
    expect(crossOrigin.status).toBe(403);

    const badBody = await reportPost(
      makeCtx(
        new Request(`${ORIGIN}/api/report`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
          body: JSON.stringify({ jobId: 'not-a-uuid', reason: 'scam', turnstileToken: 'ok' }),
        }),
      ),
    );
    expect(badBody.status).toBe(400);

    const okReport = await reportPost(
      makeCtx(
        new Request(`${ORIGIN}/api/report`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
          body: JSON.stringify({
            jobId: '00000000-0000-4000-8000-000000000001',
            reason: 'expired',
            details: 'Closed on employer site.',
            turnstileToken: 'preview-pass',
          }),
        }),
      ),
    );
    expect(okReport.status).toBe(200);
  });

  it('handles /go/[id] and /go/ref/[id] valid redirects and 404 guards', async () => {
    const badJobId = await goJobGet(
      makeCtx(new Request(`${ORIGIN}/go/not-uuid`), { id: 'not-uuid' }),
    );
    expect(badJobId.status).toBe(404);

    const missingJobId = await goJobGet(
      makeCtx(new Request(`${ORIGIN}/go/99999999-9999-4999-8999-999999999999`), {
        id: '99999999-9999-4999-8999-999999999999',
      }),
    );
    expect(missingJobId.status).toBe(404);

    const jobsJson = (await (await jobsGet(makeCtx(new Request(`${ORIGIN}/api/jobs`)))).json()) as {
      items: Array<{ id: string }>;
    };
    const firstJobId = jobsJson.items[0]?.id;
    expect(firstJobId).toBeDefined();

    const validJobRedirect = await goJobGet(
      makeCtx(new Request(`${ORIGIN}/go/${firstJobId}?ch=telegram`), {
        id: firstJobId ?? '',
      }),
    );
    expect(validJobRedirect.status).toBe(302);
    expect(validJobRedirect.headers.get('location')).toMatch(/^https:\/\//);
    expect(validJobRedirect.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');

    const badRefId = await goRefGet(makeCtx(new Request(`${ORIGIN}/go/ref/bad`), { id: 'bad' }));
    expect(badRefId.status).toBe(404);

    // OnFrontiers referral ID must NEVER redirect
    const onFrontiersRef = await goRefGet(
      makeCtx(new Request(`${ORIGIN}/go/ref/50000000-0000-4000-8000-000000000007`), {
        id: '50000000-0000-4000-8000-000000000007',
      }),
    );
    expect(onFrontiersRef.status).toBe(404);

    // Published Turing referral redirects cleanly once published in preview store
    const turingId = '50000000-0000-4000-8000-000000000001';
    const ctx = makeCtx(
      new Request(`${ORIGIN}/api/admin/referrals/update`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
        body: JSON.stringify({
          programId: turingId,
          needsRecheck: false,
          termsCheckedAt: '2026-12-11',
          publicPostingAllowed: true,
          status: 'published',
        }),
      }),
    );
    ctx.locals.adminAuth = {
      actor: 'admin@example.invalid',
      mode: 'preview-mock',
      showMockBanner: true,
      turnstileKeysAreTest: true,
    };
    await referralsUpdatePostForGoTest(ctx);

    const validRefRedirect = await goRefGet(
      makeCtx(new Request(`${ORIGIN}/go/ref/${turingId}?ch=web`), { id: turingId }),
    );
    expect(validRefRedirect.status).toBe(302);
    expect(validRefRedirect.headers.get('location')).toMatch(/^https:\/\//);
  });
});
