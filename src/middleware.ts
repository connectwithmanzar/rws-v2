import { defineMiddleware } from 'astro:middleware';
import { sql } from 'drizzle-orm';
import { adminDb } from './db/clients';
import { validateWorkerEnv } from './env';
import { authenticateAdminRequest } from './lib/access';
import { isAppError } from './lib/errors';
import { getRuntimeEnv } from './lib/runtime-env';
import {
  ADMIN_CSRF_COOKIE,
  buildAdminCsrfCookieHeader,
  hmacSha256Hex,
  parseCookies,
  randomTokenHex,
  verifyAdminCsrf,
} from './lib/security';
import {
  applySecurityHeaders,
  buildSafeErrorHtml,
  checkSameOriginApiRequest,
} from './lib/security-headers';

interface WorkersRateLimiter {
  limit: (options: { key: string }) => Promise<{ success: boolean }>;
}

function isAdminPath(pathname: string): boolean {
  return (
    pathname === '/admin' || pathname.startsWith('/admin/') || pathname.startsWith('/api/admin/')
  );
}

function isMutatingMethod(method: string): boolean {
  return method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';
}

function isRateLimitedSurface(pathname: string): boolean {
  return (
    pathname.startsWith('/api/') ||
    pathname.startsWith('/go/') ||
    pathname === '/confirm' ||
    pathname === '/unsubscribe' ||
    isAdminPath(pathname)
  );
}

async function checkOptionalEdgeRateLimit(
  rawEnv: Record<string, unknown>,
  pathname: string,
): Promise<boolean> {
  // TODO(cloudflare RWS_RATE_LIMITER): optional Workers Rate Limiting binding on free/paid CF plans; authoritative limits stay in Postgres public.rate_limit_hit.
  const limiter = rawEnv.RWS_RATE_LIMITER as WorkersRateLimiter | undefined;
  if (!limiter || typeof limiter.limit !== 'function') {
    return true;
  }
  const bucket = pathname.split('/').slice(0, 3).join('/') || '/';
  const result = await limiter.limit({ key: `edge:${bucket}` });
  return result.success;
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

function emitRequestLog(payload: {
  event: 'http_request' | 'http_error';
  requestId: string;
  method: string;
  path: string;
  status: number;
  durationMs: number;
  errorCode?: string;
}): void {
  if (payload.event === 'http_error') {
    console.error(JSON.stringify(payload));
  } else {
    console.info(JSON.stringify(payload));
  }
}

export const onRequest = defineMiddleware(async (context, next) => {
  const startMs = performance.now();
  const requestId = crypto.randomUUID();
  const rawEnv = getRuntimeEnv();
  const env = validateWorkerEnv(rawEnv, ['WORKER_ENV', 'ACCESS_MODE']);
  const url = new URL(context.request.url);
  const adminRoute = isAdminPath(url.pathname);
  let setCsrfCookie: string | undefined;

  try {
    if (
      env.WORKER_ENV === 'preview' &&
      context.request.headers.get('x-rws-test-force-error') === 'db'
    ) {
      throw new Error('ECONNREFUSED synthetic-db-host:5432 relation "public.jobs" failed');
    }

    const originCheck = checkSameOriginApiRequest(context.request, url);
    if (!originCheck.allowed) {
      const denied = new Response(
        JSON.stringify({
          ok: false,
          code: 'FORBIDDEN',
          error: 'Cross-origin API requests are not permitted.',
        }),
        {
          status: 403,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
          },
        },
      );
      const secured = applySecurityHeaders(denied, {
        pathname: url.pathname,
        requestUrl: context.request.url,
        forwardedProto: context.request.headers.get('x-forwarded-proto'),
        workerEnv: env.WORKER_ENV,
        isAdmin: adminRoute,
        requestId,
        isHtml: false,
      });
      emitRequestLog({
        event: 'http_request',
        requestId,
        method: context.request.method,
        path: url.pathname,
        status: secured.status,
        durationMs: Math.round(performance.now() - startMs),
      });
      return secured;
    }

    if (url.pathname.startsWith('/api/') && context.request.method === 'OPTIONS') {
      const headers = new Headers({
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, X-CSRF-Token',
        'Access-Control-Max-Age': '600',
        'Cache-Control': 'no-store',
      });
      if (originCheck.origin) {
        headers.set('Access-Control-Allow-Origin', originCheck.origin);
      }
      const preflight = new Response(null, { status: 204, headers });
      const secured = applySecurityHeaders(preflight, {
        pathname: url.pathname,
        requestUrl: context.request.url,
        forwardedProto: context.request.headers.get('x-forwarded-proto'),
        workerEnv: env.WORKER_ENV,
        isAdmin: adminRoute,
        requestId,
        isHtml: false,
      });
      emitRequestLog({
        event: 'http_request',
        requestId,
        method: context.request.method,
        path: url.pathname,
        status: secured.status,
        durationMs: Math.round(performance.now() - startMs),
      });
      return secured;
    }

    if (isRateLimitedSurface(url.pathname)) {
      const edgeAllowed = await checkOptionalEdgeRateLimit(rawEnv, url.pathname);
      if (!edgeAllowed) {
        const limited = new Response(
          JSON.stringify({
            ok: false,
            code: 'RATE_LIMITED',
            error: 'Too many requests. Please wait a moment.',
          }),
          {
            status: 429,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'no-store',
            },
          },
        );
        const secured = applySecurityHeaders(limited, {
          pathname: url.pathname,
          requestUrl: context.request.url,
          forwardedProto: context.request.headers.get('x-forwarded-proto'),
          workerEnv: env.WORKER_ENV,
          isAdmin: adminRoute,
          requestId,
          isHtml: false,
        });
        emitRequestLog({
          event: 'http_request',
          requestId,
          method: context.request.method,
          path: url.pathname,
          status: secured.status,
          durationMs: Math.round(performance.now() - startMs),
        });
        return secured;
      }
    }

    if (!adminRoute) {
      const response = await next();
      const secured = applySecurityHeaders(response, {
        pathname: url.pathname,
        requestUrl: context.request.url,
        forwardedProto: context.request.headers.get('x-forwarded-proto'),
        workerEnv: env.WORKER_ENV,
        isAdmin: false,
        requestId,
      });
      emitRequestLog({
        event: 'http_request',
        requestId,
        method: context.request.method,
        path: url.pathname,
        status: secured.status,
        durationMs: Math.round(performance.now() - startMs),
      });
      return secured;
    }

    const auth = await authenticateAdminRequest(context.request, rawEnv);
    if (!auth.ok) {
      const denied = url.pathname.startsWith('/api/admin/')
        ? new Response(JSON.stringify({ ok: false, error: 'Forbidden' }), {
            status: 403,
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
          })
        : new Response('403 Forbidden', {
            status: 403,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          });
      const secured = applySecurityHeaders(denied, {
        pathname: url.pathname,
        requestUrl: context.request.url,
        forwardedProto: context.request.headers.get('x-forwarded-proto'),
        workerEnv: env.WORKER_ENV,
        isAdmin: true,
        requestId,
        isHtml: false,
      });
      emitRequestLog({
        event: 'http_request',
        requestId,
        method: context.request.method,
        path: url.pathname,
        status: secured.status,
        durationMs: Math.round(performance.now() - startMs),
      });
      return secured;
    }

    context.locals.adminAuth = {
      actor: auth.actor,
      mode: auth.mode,
      showMockBanner: auth.showMockBanner,
      turnstileKeysAreTest: auth.turnstileKeysAreTest,
    };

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
        const denied = new Response(JSON.stringify({ ok: false, error: 'Forbidden' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
        });
        const secured = applySecurityHeaders(denied, {
          pathname: url.pathname,
          requestUrl: context.request.url,
          forwardedProto: context.request.headers.get('x-forwarded-proto'),
          workerEnv: env.WORKER_ENV,
          isAdmin: true,
          requestId,
          isHtml: false,
        });
        emitRequestLog({
          event: 'http_request',
          requestId,
          method: context.request.method,
          path: url.pathname,
          status: secured.status,
          durationMs: Math.round(performance.now() - startMs),
        });
        return secured;
      }

      try {
        const allowed = await checkAdminRateLimit(rawEnv, auth.actor);
        if (!allowed) {
          const limited = new Response(
            JSON.stringify({ ok: false, error: 'Too many requests. Please wait a moment.' }),
            {
              status: 429,
              headers: { 'Content-Type': 'application/json; charset=utf-8' },
            },
          );
          const secured = applySecurityHeaders(limited, {
            pathname: url.pathname,
            requestUrl: context.request.url,
            forwardedProto: context.request.headers.get('x-forwarded-proto'),
            workerEnv: env.WORKER_ENV,
            isAdmin: true,
            requestId,
            isHtml: false,
          });
          emitRequestLog({
            event: 'http_request',
            requestId,
            method: context.request.method,
            path: url.pathname,
            status: secured.status,
            durationMs: Math.round(performance.now() - startMs),
          });
          return secured;
        }
      } catch {
        const unavailable = new Response(
          JSON.stringify({ ok: false, error: 'Service temporarily unavailable. Please retry.' }),
          {
            status: 503,
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
          },
        );
        const secured = applySecurityHeaders(unavailable, {
          pathname: url.pathname,
          requestUrl: context.request.url,
          forwardedProto: context.request.headers.get('x-forwarded-proto'),
          workerEnv: env.WORKER_ENV,
          isAdmin: true,
          requestId,
          isHtml: false,
        });
        emitRequestLog({
          event: 'http_request',
          requestId,
          method: context.request.method,
          path: url.pathname,
          status: secured.status,
          durationMs: Math.round(performance.now() - startMs),
        });
        return secured;
      }
    }

    const response = await next();
    const secured = applySecurityHeaders(response, {
      pathname: url.pathname,
      requestUrl: context.request.url,
      forwardedProto: context.request.headers.get('x-forwarded-proto'),
      workerEnv: env.WORKER_ENV,
      isAdmin: true,
      requestId,
      extraCookie: setCsrfCookie,
    });
    emitRequestLog({
      event: 'http_request',
      requestId,
      method: context.request.method,
      path: url.pathname,
      status: secured.status,
      durationMs: Math.round(performance.now() - startMs),
    });
    return secured;
  } catch (err) {
    const errorCode = isAppError(err) ? err.code : 'INTERNAL_ERROR';
    const isApi = url.pathname.startsWith('/api/');
    const errResponse = isApi
      ? new Response(
          JSON.stringify({
            ok: false,
            code: 'INTERNAL_ERROR',
            error: 'Something went wrong. Please try again shortly.',
            requestId,
          }),
          {
            status: 500,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'no-store',
              'X-Robots-Tag': 'noindex, nofollow',
            },
          },
        )
      : new Response(buildSafeErrorHtml(requestId), {
          status: 500,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store',
            'X-Robots-Tag': 'noindex, nofollow',
          },
        });

    const secured = applySecurityHeaders(errResponse, {
      pathname: url.pathname,
      requestUrl: context.request.url,
      forwardedProto: context.request.headers.get('x-forwarded-proto'),
      workerEnv: env.WORKER_ENV,
      isAdmin: adminRoute,
      requestId,
      isHtml: !isApi,
    });
    emitRequestLog({
      event: 'http_error',
      requestId,
      method: context.request.method,
      path: url.pathname,
      status: secured.status,
      durationMs: Math.round(performance.now() - startMs),
      errorCode,
    });
    return secured;
  }
});
