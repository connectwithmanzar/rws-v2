import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  authenticateAdminRequest,
  normalizeAccessIssuer,
  PREVIEW_MOCK_ACTOR,
  verifyAccessJwt,
} from '../../src/lib/access';
import {
  confirmAlertToken,
  loadAdminChannelPosts,
  loadAdminDigestIssues,
  subscribeForAlerts,
  unsubscribeAlertToken,
} from '../../src/lib/alerts/service';
import { AppError, isAppError, mapDbError } from '../../src/lib/errors';
import { handleApiError, jsonResponse, parseJsonBody } from '../../src/lib/http';
import { getPreviewSampleReferrals } from '../../src/lib/referrals/preview-sample';
import {
  loadPublishedReferralPrograms,
  loadReferralProgramDetail,
  trackReferralClickAndGetTarget,
} from '../../src/lib/referrals/service';
import {
  EXCLUDED_REFERRAL_SLUGS,
  isReferralProgramPubliclyAllowed,
  sortReferralProgramsAlphabetical,
} from '../../src/lib/referrals/sort';
import {
  ADMIN_CSRF_COOKIE,
  ADMIN_CSRF_HEADER,
  buildAdminCsrfCookieHeader,
  getClientIp,
  isSameOriginRequest,
  parseCookies,
  randomTokenHex,
  sha256Hex,
  timingSafeEqualText,
  verifyAdminCsrf,
} from '../../src/lib/security';
import { buildMeridianOgSvg } from '../../src/lib/seo/og';
import { verifyTurnstileToken } from '../../src/lib/turnstile';
import { evaluateAutoApproveGate, isCalibrationMet } from '../../src/lib/vet/auto-approve';

describe('errors, http helpers, security, access JWT, and turnstile', () => {
  let prevStateAdmin: typeof globalThis.__rwsPreviewAdminState;
  let prevStateAlerts: typeof globalThis.__rwsPreviewAlertsState;

  beforeEach(() => {
    prevStateAdmin = globalThis.__rwsPreviewAdminState;
    prevStateAlerts = globalThis.__rwsPreviewAlertsState;
    globalThis.__rwsPreviewAdminState = undefined;
    globalThis.__rwsPreviewAlertsState = undefined;
  });

  afterEach(() => {
    globalThis.__rwsPreviewAdminState = prevStateAdmin;
    globalThis.__rwsPreviewAlertsState = prevStateAlerts;
  });

  it('maps PostgreSQL SQLSTATE codes and AppErrors without leaking raw SQL', () => {
    const custom = new AppError('NOT_FOUND', 'Role missing');
    expect(isAppError(custom)).toBe(true);
    expect(custom.statusCode).toBe(404);
    expect(mapDbError(custom)).toBe(custom);

    expect(mapDbError({ code: '23505' }).code).toBe('CONFLICT');
    expect(mapDbError({ code: '23514' }).code).toBe('INVALID_INPUT');
    expect(mapDbError({ cause: { code: '42501' } }).code).toBe('FORBIDDEN');
    expect(mapDbError({ code: '57014' }).code).toBe('TIMEOUT');
    const timeoutErr = new Error('aborted');
    timeoutErr.name = 'TimeoutError';
    expect(mapDbError(timeoutErr).code).toBe('TIMEOUT');
    expect(mapDbError(new Error('raw connection string leak')).message).not.toContain('leak');
  });

  it('formats Zod, AppError, and unknown errors safely via handleApiError + parseJsonBody', async () => {
    const schema = z.object({ n: z.number().min(10, 'Too small') });
    let zodResp: Response | undefined;
    try {
      schema.parse({ n: 1 });
    } catch (err) {
      zodResp = handleApiError(err);
    }
    expect(zodResp?.status).toBe(400);

    const appResp = handleApiError(new AppError('FORBIDDEN', 'Blocked'));
    expect(appResp.status).toBe(403);

    const unknownResp = handleApiError(new Error('secret SQL'));
    expect(unknownResp.status).toBe(500);
    expect(await unknownResp.text()).not.toContain('secret SQL');

    const badReq = new Request('https://rws.workers.dev/api/test', {
      method: 'POST',
      body: 'not-json',
    });
    await expect(parseJsonBody(badReq)).rejects.toThrow();

    const jsonResp = jsonResponse({ ok: true }, 201, { 'X-Extra': 'yes' });
    expect(jsonResp.status).toBe(201);
    expect(jsonResp.headers.get('X-Extra')).toBe('yes');
  });

  it('validates CSRF double-submit cookies, same-origin checks, IPs, and timing-safe tokens', async () => {
    const token = randomTokenHex(16);
    expect(token).toHaveLength(32);
    expect(await sha256Hex('abc')).toHaveLength(64);
    expect(timingSafeEqualText(token, token)).toBe(true);
    expect(timingSafeEqualText(token, `${token.slice(0, -1)}x`)).toBe(false);
    expect(timingSafeEqualText('', '')).toBe(false);

    expect(buildAdminCsrfCookieHeader('tok', 'https://rws.workers.dev/admin')).toContain('Secure');
    expect(buildAdminCsrfCookieHeader('tok', 'http://localhost:4321/admin')).not.toContain(
      'Secure',
    );
    expect(parseCookies('a=1; b=hello%20world; bad=%E0%A4%A')).toEqual({
      a: '1',
      b: 'hello world',
      bad: '%E0%A4%A',
    });

    const ipReq = new Request('https://rws.workers.dev/', {
      headers: { 'cf-connecting-ip': '198.51.100.7', 'x-forwarded-for': '192.0.2.1' },
    });
    expect(getClientIp(ipReq)).toBe('198.51.100.7');
    expect(
      getClientIp(
        new Request('https://rws.workers.dev/', {
          headers: { 'x-forwarded-for': '192.0.2.9, 1.1.1.1' },
        }),
      ),
    ).toBe('192.0.2.9');
    expect(getClientIp(new Request('https://rws.workers.dev/'))).toBe('0.0.0.0');

    expect(
      isSameOriginRequest(
        new Request('https://rws.workers.dev/api/a', {
          headers: { Referer: 'https://rws.workers.dev/admin' },
        }),
      ),
    ).toBe(true);
    expect(
      isSameOriginRequest(
        new Request('https://rws.workers.dev/api/a', { headers: { Referer: '::invalid' } }),
      ),
    ).toBe(false);

    const csrfOkReq = new Request('https://rws.workers.dev/api/admin/snapshot', {
      method: 'POST',
      headers: {
        Origin: 'https://rws.workers.dev',
        Cookie: `${ADMIN_CSRF_COOKIE}=${token}`,
        [ADMIN_CSRF_HEADER]: token,
      },
    });
    expect(verifyAdminCsrf(csrfOkReq)).toEqual({ ok: true });

    const csrfMismatch = new Request('https://rws.workers.dev/api/admin/snapshot', {
      method: 'POST',
      headers: {
        Origin: 'https://rws.workers.dev',
        Cookie: `${ADMIN_CSRF_COOKIE}=${token}`,
        [ADMIN_CSRF_HEADER]: 'wrong-token',
      },
    });
    expect(verifyAdminCsrf(csrfMismatch).ok).toBe(false);
  });

  it('verifies Access JWT tokens cleanly and refuses preview-mock outside preview', async () => {
    expect(normalizeAccessIssuer('https://rws.cloudflareaccess.com/')).toBe(
      'https://rws.cloudflareaccess.com',
    );

    await expect(
      authenticateAdminRequest(new Request('https://rws.example/admin'), {
        WORKER_ENV: 'production',
        ACCESS_MODE: 'preview-mock',
      }),
    ).rejects.toThrow(/ACCESS_MODE/);

    const mockAllowedPreview = await authenticateAdminRequest(
      new Request('https://rws.workers.dev/admin'),
      { WORKER_ENV: 'preview', ACCESS_MODE: 'preview-mock' },
    );
    expect(mockAllowedPreview).toMatchObject({
      ok: true,
      actor: PREVIEW_MOCK_ACTOR,
      mode: 'preview-mock',
    });

    const { publicKey, privateKey } = await generateKeyPair('RS256');
    const jwk = await exportJWK(publicKey);
    const jwt = await new SignJWT({ email: 'Manzar@Example.org' })
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
      .setIssuer('https://myteam.cloudflareaccess.com')
      .setAudience('aud-tag-123')
      .setSubject('user-sub-1')
      .setExpirationTime('10m')
      .sign(privateKey);

    const verified = await verifyAccessJwt(jwt, {
      teamDomain: 'myteam.cloudflareaccess.com',
      audience: 'aud-tag-123',
      getKey: async () => jwk,
    });
    expect(verified).toEqual({ email: 'manzar@example.org', sub: 'user-sub-1' });

    const accessReq = await authenticateAdminRequest(
      new Request('https://rws.example/admin', {
        headers: { Cookie: `CF_Authorization=${encodeURIComponent(jwt)}` },
      }),
      {
        WORKER_ENV: 'production',
        ACCESS_MODE: 'access',
        CF_ACCESS_TEAM_DOMAIN: 'myteam.cloudflareaccess.com',
        CF_ACCESS_AUD: 'aud-tag-123',
      },
      { getKey: async () => jwk },
    );
    expect(accessReq).toMatchObject({ ok: true, actor: 'manzar@example.org', mode: 'access' });

    const missingJwtProd = await authenticateAdminRequest(
      new Request('https://rws.example/admin'),
      {
        WORKER_ENV: 'production',
        ACCESS_MODE: 'access',
        CF_ACCESS_TEAM_DOMAIN: 'myteam.cloudflareaccess.com',
        CF_ACCESS_AUD: 'aud-tag-123',
      },
    );
    expect(missingJwtProd.ok).toBe(false);
  });

  it('handles Turnstile token paths across preview, production, HTTP errors, and network failures', async () => {
    expect(
      await verifyTurnstileToken({
        token: '   ',
        rawEnv: { WORKER_ENV: 'preview', TURNSTILE_KEYS_ARE_TEST: 'true' },
      }),
    ).toMatchObject({ ok: false });

    expect(
      await verifyTurnstileToken({
        token: 'preview-test-turnstile-ok',
        rawEnv: { WORKER_ENV: 'preview', TURNSTILE_KEYS_ARE_TEST: 'true' },
      }),
    ).toEqual({ ok: true, usedTestBypass: true });

    expect(
      await verifyTurnstileToken({
        token: 'real-tok',
        rawEnv: { WORKER_ENV: 'production', TURNSTILE_KEYS_ARE_TEST: 'false' },
      }),
    ).toMatchObject({ ok: false, usedTestBypass: false });

    const okVerify = await verifyTurnstileToken({
      token: 'valid-token',
      remoteIp: '203.0.113.1',
      rawEnv: {
        WORKER_ENV: 'production',
        TURNSTILE_KEYS_ARE_TEST: 'false',
        TURNSTILE_SECRET_KEY: 'secret-key',
      },
      fetchImpl: async () => new Response(JSON.stringify({ success: true }), { status: 200 }),
    });
    expect(okVerify).toEqual({ ok: true, usedTestBypass: false });

    const prodNetworkFail = await verifyTurnstileToken({
      token: 'valid-token',
      rawEnv: {
        WORKER_ENV: 'production',
        TURNSTILE_KEYS_ARE_TEST: 'false',
        TURNSTILE_SECRET_KEY: 'secret-key',
      },
      fetchImpl: async () => {
        throw new Error('network down');
      },
    });
    expect(prodNetworkFail.ok).toBe(false);

    const previewNetworkBypass = await verifyTurnstileToken({
      token: 'valid-token',
      rawEnv: {
        WORKER_ENV: 'preview',
        TURNSTILE_KEYS_ARE_TEST: 'true',
        TURNSTILE_SECRET_KEY: 'secret-key',
      },
      fetchImpl: async () => new Response('upstream err', { status: 502 }),
    });
    expect(previewNetworkBypass).toEqual({ ok: true, usedTestBypass: true });
  });

  it('enforces auto-approve gate, OG SVG card generation, referral exclusion, and alert confirm/unsub flows', async () => {
    const gateBlocked = evaluateAutoApproveGate({
      autoApproveEnabled: false,
      calibration: { decisions: 40, agreement: 0.9, humanApprovals: 20 },
      riskBand: 'medium',
      companyTier: 'C',
      sourceAllowListed: false,
      rulesVerdict: 'hard_reject',
      aiVerdict: 'uncertain',
      aiConfidence: 0.5,
      linkStatus: 'dead',
      flags: ['vague_scope'],
      workType: 'freelance',
      payMin: null,
      payMax: null,
      summary: null,
    });
    expect(gateBlocked.allowed).toBe(false);
    expect(gateBlocked.blockingReasons.length).toBeGreaterThanOrEqual(8);

    const calMet = isCalibrationMet({ decisions: 60, agreement: 0.96, humanApprovals: 120 });
    expect(calMet.met).toBe(true);
    expect(
      evaluateAutoApproveGate({
        autoApproveEnabled: true,
        calibration: { decisions: 60, agreement: 0.96, humanApprovals: 120 },
        riskBand: 'low',
        companyTier: 'A',
        sourceAllowListed: true,
        rulesVerdict: 'pass',
        aiVerdict: 'legit',
        aiConfidence: 0.92,
        linkStatus: 'live',
        flags: [],
        workType: 'full_time',
        payMin: null,
        payMax: null,
        summary: 'Legitimate senior systems role.',
      }).allowed,
    ).toBe(true);

    const svg = buildMeridianOgSvg({
      eyebrow: 'VETTED ROLES',
      title: 'Staff Remote Backend Engineer at Meridian Labs with Async Overlap',
    });
    expect(svg).toContain('<svg');
    expect(svg).toContain('#0F1B2D');
    expect(svg).not.toContain('<linearGradient');

    expect(EXCLUDED_REFERRAL_SLUGS.has('onfrontiers')).toBe(true);
    const shortSample = getPreviewSampleReferrals('success');
    const longSample = getPreviewSampleReferrals('long');
    expect(shortSample.length).toBeGreaterThan(0);
    expect(longSample.every(isReferralProgramPubliclyAllowed)).toBe(true);
    expect(sortReferralProgramsAlphabetical(longSample).length).toBe(longSample.length);
    expect(
      await loadReferralProgramDetail(
        'onfrontiers',
        { WORKER_ENV: 'preview' },
        { allowPreviewSample: true },
      ),
    ).toBeNull();
    expect(await loadPublishedReferralPrograms({ WORKER_ENV: 'preview' })).toMatchObject({
      usingPreviewFallback: true,
    });
    expect(
      await trackReferralClickAndGetTarget(
        { programId: '50000000-0000-4000-8000-000000000007', channel: 'web', country: 'US' },
        { WORKER_ENV: 'preview' },
      ),
    ).toBeNull();

    // Preview alert confirm -> unsubscribe round trip
    const subOut = await subscribeForAlerts({
      email: 'verify@example.com',
      interests: ['software-engineering'],
      ip: '198.51.100.88',
      siteOrigin: 'https://rws.workers.dev',
      overrideEnv: { WORKER_ENV: 'preview', DISABLE_OUTBOUND_SENDS: 'true' },
    });
    expect(subOut.ok).toBe(true);
    const outbox = globalThis.__rwsPreviewAlertsState?.outbox ?? [];
    expect(outbox).toHaveLength(1);
    const token = outbox[0]?.confirmToken ?? '';

    const confirmRes = await confirmAlertToken({
      rawToken: token,
      ip: '198.51.100.88',
      overrideEnv: { WORKER_ENV: 'preview' },
    });
    expect(confirmRes.ok).toBe(true);
    const unsubRes = await unsubscribeAlertToken({
      rawToken: token,
      ip: '198.51.100.88',
      overrideEnv: { WORKER_ENV: 'preview' },
    });
    expect(unsubRes.ok).toBe(true);

    const digestIssuesData = await loadAdminDigestIssues('https://rws.workers.dev', {
      WORKER_ENV: 'preview',
      ACCESS_MODE: 'preview-mock',
    });
    const channelPostsData = await loadAdminChannelPosts({
      WORKER_ENV: 'preview',
      ACCESS_MODE: 'preview-mock',
    });
    expect(digestIssuesData.issues.length).toBeGreaterThanOrEqual(1);
    expect(channelPostsData.posts.length).toBeGreaterThanOrEqual(3);
  });
});
