import { expect, test } from '@playwright/test';
import { shoot } from '../helpers/shoot';

test.describe('Chunk 14 — Security headers, CORS, error boundary, dead-letter & drafts', () => {
  test('every route sends strict CSP (hashed Astro scripts, no HSTS on preview) and hardening headers', async ({
    request,
  }) => {
    const htmlRoutes = [
      '/',
      '/jobs',
      '/match',
      '/alerts',
      '/how-we-vet',
      '/report',
      '/admin',
      '/admin/calibration',
    ];

    for (const route of htmlRoutes) {
      const res = await request.get(route);
      expect(res.status(), `Unexpected status on ${route}`).toBe(200);
      const headers = res.headers();

      const csp = headers['content-security-policy'] ?? '';
      expect(csp, `Missing CSP on ${route}`).toContain("default-src 'self'");
      expect(csp, `Missing frame-ancestors none on ${route}`).toContain("frame-ancestors 'none'");
      expect(csp, `Missing object-src none on ${route}`).toContain("object-src 'none'");
      expect(csp, `Missing base-uri self on ${route}`).toContain("base-uri 'self'");
      expect(csp, `Unexpected unsafe-inline in script-src on ${route}`).not.toMatch(
        /script-src[^;]*'unsafe-inline'/,
      );
      expect(csp, `Missing SHA-256 island hashes on ${route}`).toContain("'sha256-");

      if (route === '/match') {
        expect(csp).toContain("connect-src 'self'");
        expect(csp).toContain("frame-src 'none'");
        expect(csp).not.toContain('challenges.cloudflare.com');
      }

      expect(headers['x-content-type-options']).toBe('nosniff');
      expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
      expect(headers['permissions-policy']).toContain('camera=()');
      expect(headers['x-frame-options']).toBe('DENY');
      expect(headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/i);
      expect(headers['strict-transport-security']).toBeUndefined();

      if (route.startsWith('/admin')) {
        expect(headers['x-robots-tag']).toBe('noindex, nofollow');
        expect(headers['cache-control']).toBe('private, no-store');
      }
    }

    for (const route of [
      '/referral-programs',
      '/referral-programs/upwork-client',
      '/go/ref/not-a-uuid',
    ]) {
      const hidden = await request.get(route);
      expect(hidden.status(), `Expected 404 on ${route}`).toBe(404);
    }
  });

  test('enforces same-origin CORS on /api/* without wildcard ACAO', async ({ request }) => {
    const crossGet = await request.get('/api/jobs', {
      headers: { Origin: 'https://evil.example' },
    });
    expect(crossGet.status()).toBe(403);
    expect(crossGet.headers()['access-control-allow-origin']).toBeUndefined();
    const crossGetBody = (await crossGet.json()) as { ok: boolean; code: string };
    expect(crossGetBody.ok).toBe(false);
    expect(crossGetBody.code).toBe('FORBIDDEN');

    const crossPost = await request.post('/api/subscribe', {
      headers: {
        Origin: 'https://evil.example',
        'Content-Type': 'application/json',
      },
      data: { email: 'blocked@example.com' },
    });
    expect(crossPost.status()).toBe(403);
    expect(crossPost.headers()['access-control-allow-origin']).toBeUndefined();

    const sameOriginGet = await request.get('/api/jobs', {
      headers: { Origin: 'http://127.0.0.1:4321' },
    });
    expect(sameOriginGet.status()).toBe(200);
    expect(sameOriginGet.headers()['vary']).toContain('Origin');
    expect(sameOriginGet.headers()['access-control-allow-origin']).not.toBe('*');

    const crossOptions = await request.fetch('/api/jobs', {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example' },
    });
    expect([204, 403]).toContain(crossOptions.status());
    expect(crossOptions.headers()['access-control-allow-origin']).toBeUndefined();

    const sameOptions = await request.fetch('/api/jobs', {
      method: 'OPTIONS',
      headers: { Origin: 'http://127.0.0.1:4321' },
    });
    expect(sameOptions.status()).toBe(204);
    expect(sameOptions.headers()['access-control-allow-origin']).not.toBe('*');
  });

  test('forced DB error shows generic 500 HTML/JSON without leaking SQL, credentials, or stacks', async ({
    request,
    page,
  }) => {
    const htmlErrRes = await request.get('/jobs', {
      headers: { 'x-rws-test-force-error': 'db' },
    });
    expect(htmlErrRes.status()).toBe(500);
    expect(htmlErrRes.headers()['x-robots-tag']).toBe('noindex, nofollow');
    expect(htmlErrRes.headers()['cache-control']).toBe('no-store');
    expect(htmlErrRes.headers()['x-content-type-options']).toBe('nosniff');

    const htmlErrText = await htmlErrRes.text();
    expect(htmlErrText).toContain('Something went wrong');
    expect(htmlErrText).toContain('Reference ID:');
    expect(htmlErrText).not.toContain('synthetic-db-host');
    expect(htmlErrText).not.toContain('ECONNREFUSED');
    expect(htmlErrText).not.toContain('public.jobs');

    const apiErrRes = await request.get('/api/jobs', {
      headers: { 'x-rws-test-force-error': 'db' },
    });
    expect(apiErrRes.status()).toBe(500);
    const apiErrJson = (await apiErrRes.json()) as {
      ok: boolean;
      code: string;
      error: string;
      requestId: string;
    };
    expect(apiErrJson.ok).toBe(false);
    expect(apiErrJson.code).toBe('INTERNAL_ERROR');
    expect(apiErrJson.error).toContain('Something went wrong');
    expect(apiErrJson.requestId).toMatch(/^[0-9a-f-]{36}$/i);
    const rawJsonText = JSON.stringify(apiErrJson);
    expect(rawJsonText).not.toContain('synthetic-db-host');
    expect(rawJsonText).not.toContain('ECONNREFUSED');
    expect(rawJsonText).not.toContain('public.jobs');

    // Clean Meridian 404 route check
    const notFoundRes = await page.goto('/does-not-exist-chunk-14');
    expect(notFoundRes?.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
    await shoot(page, '14-not-found-404');
  });

  test('/admin displays dead-letter queue count and /admin/drafts holds unposted soft-launch Telegram draft', async ({
    page,
  }) => {
    await page.goto('/admin', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('dead-letter-count')).toContainText('0 dead-letter queue');

    await page.goto('/admin/drafts', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('draft-card-telegram-soft-launch')).toBeVisible();
    await expect(page.getByTestId('draft-status-telegram-soft-launch')).toHaveText('draft');
    await expect(page.getByTestId('draft-card-telegram-soft-launch')).toContainText(
      'Remote Work Syndicate v2 preview is live',
    );
  });
});
