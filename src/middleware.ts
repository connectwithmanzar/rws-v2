import { defineMiddleware } from 'astro:middleware';
import { sql } from 'drizzle-orm';
import { adminDb } from './db/clients';
import { validateWorkerEnv } from './env';
import { authenticateAdminRequest } from './lib/access';
import { getRuntimeEnv } from './lib/runtime-env';
import {
  ADMIN_CSRF_COOKIE,
  buildAdminCsrfCookieHeader,
  hmacSha256Hex,
  parseCookies,
  randomTokenHex,
  verifyAdminCsrf,
} from './lib/security';

function isAdminPath(pathname: string): boolean {
  return (
    pathname === '/admin' || pathname.startsWith('/admin/') || pathname.startsWith('/api/admin/')
  );
}

function isMutatingMethod(method: string): boolean {
  return method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';
}

function withAdminSecurityHeaders(response: Response, extraCookie?: string): Response {
  const headers = new Headers(response.headers);
  headers.set('X-Robots-Tag', 'noindex, nofollow');
  headers.set('Cache-Control', 'private, no-store');
  if (extraCookie) {
    headers.append('Set-Cookie', extraCookie);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function checkAdminRateLimit(
  rawEnv: Record<string, unknown>,
  actor: string,
): Promise<boolean> {
  if (typeof rawEnv.DATABASE_URL_ADMIN !== 'string' || !rawEnv.DATABASE_URL_ADMIN.trim()) {
    // TODO(secret DATABASE_URL_ADMIN): rate_limit_hit requires Neon admin DB; preview mock runs without DB secret in CI/local e2e
    return true;
  }

  const hashSecret =
    typeof rawEnv.HASH_SECRET === 'string' && rawEnv.HASH_SECRET.length >= 16
      ? rawEnv.HASH_SECRET
      : // TODO(secret HASH_SECRET): preview fallback key when HASH_SECRET is absent in test env
        'preview-only-admin-rate-limit-fallback-key';
  const keyHash = await hmacSha256Hex(hashSecret, `${actor}|admin`);

  const db = adminDb(rawEnv);
  const res = await db.execute(
    sql`SELECT public.rate_limit_hit('admin', ${keyHash}, 60, 120) AS allowed`,
  );
  const row = res.rows[0] as { allowed?: boolean } | undefined;
  return row?.allowed !== false;
}

function isMatchPath(pathname: string): boolean {
  return pathname === '/match' || pathname === '/match/';
}

function withMatchPrivacyHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:",
      "font-src 'self'",
      "connect-src 'self'",
      "worker-src 'self' blob:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; '),
  );
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export const onRequest = defineMiddleware(async (context, next) => {
  const rawEnv = getRuntimeEnv();
  validateWorkerEnv(rawEnv, ['WORKER_ENV', 'ACCESS_MODE']);

  const url = new URL(context.request.url);
  if (!isAdminPath(url.pathname)) {
    const response = await next();
    return isMatchPath(url.pathname) ? withMatchPrivacyHeaders(response) : response;
  }

  const auth = await authenticateAdminRequest(context.request, rawEnv);
  if (!auth.ok) {
    if (url.pathname.startsWith('/api/admin/')) {
      return withAdminSecurityHeaders(
        new Response(JSON.stringify({ ok: false, error: 'Forbidden' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
        }),
      );
    }
    return withAdminSecurityHeaders(
      new Response('403 Forbidden', {
        status: 403,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      }),
    );
  }

  context.locals.adminAuth = {
    actor: auth.actor,
    mode: auth.mode,
    showMockBanner: auth.showMockBanner,
    turnstileKeysAreTest: auth.turnstileKeysAreTest,
  };

  let setCsrfCookie: string | undefined;
  const cookies = parseCookies(context.request.headers.get('Cookie'));
  let csrfToken = cookies[ADMIN_CSRF_COOKIE];
  if (!csrfToken) {
    csrfToken = randomTokenHex(24);
    setCsrfCookie = buildAdminCsrfCookieHeader(csrfToken, context.request.url);
  }
  context.locals.csrfToken = csrfToken;

  if (isMutatingMethod(context.request.method.toUpperCase())) {
    const csrfCheck = verifyAdminCsrf(context.request);
    if (!csrfCheck.ok) {
      return withAdminSecurityHeaders(
        new Response(JSON.stringify({ ok: false, error: 'Forbidden' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
        }),
      );
    }

    try {
      const allowed = await checkAdminRateLimit(rawEnv, auth.actor);
      if (!allowed) {
        return withAdminSecurityHeaders(
          new Response(
            JSON.stringify({ ok: false, error: 'Too many requests. Please wait a moment.' }),
            {
              status: 429,
              headers: { 'Content-Type': 'application/json; charset=utf-8' },
            },
          ),
        );
      }
    } catch {
      return withAdminSecurityHeaders(
        new Response(
          JSON.stringify({ ok: false, error: 'Service temporarily unavailable. Please retry.' }),
          {
            status: 503,
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
          },
        ),
      );
    }
  }

  const response = await next();
  return withAdminSecurityHeaders(response, setCsrfCookie);
});
