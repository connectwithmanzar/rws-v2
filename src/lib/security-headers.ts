export interface SecurityHeaderOptions {
  pathname: string;
  requestUrl: string;
  workerEnv: string;
  isAdmin: boolean;
  requestId: string;
  extraCookie?: string;
  scriptHashes?: string[];
  styleHashes?: string[];
  isHtml?: boolean;
  forwardedProto?: string | null;
}

const VALID_CSP_HASH_RE = /^'sha(?:256|384|512)-[A-Za-z0-9+/=_-]+'/;

export function shouldSendHsts(
  requestUrl: string,
  _workerEnv: string,
  forwardedProto?: string | null,
): boolean {
  let parsed: URL;
  try {
    parsed = new URL(requestUrl);
  } catch {
    return false;
  }
  const forwarded = forwardedProto?.split(',')[0]?.trim().toLowerCase() ?? '';
  const proto = forwarded.length > 0 ? forwarded : parsed.protocol.replace(':', '');
  if (proto !== 'https') return false;
  if (forwarded === 'https') return true;
  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]') {
    return false;
  }
  return true;
}

export function extractCspHashesFromHeader(cspHeader: string | null): {
  scriptHashes: string[];
  styleHashes: string[];
} {
  if (!cspHeader) {
    return { scriptHashes: [], styleHashes: [] };
  }
  const scriptHashes = new Set<string>();
  const styleHashes = new Set<string>();

  for (const rawDirective of cspHeader.split(';')) {
    const tokens = rawDirective.trim().split(/\s+/);
    const name = tokens[0]?.toLowerCase() ?? '';
    if (name === 'script-src' || name === 'script-src-elem') {
      for (const t of tokens.slice(1)) {
        if (VALID_CSP_HASH_RE.test(t)) scriptHashes.add(t);
      }
    } else if (name === 'style-src' || name === 'style-src-elem') {
      for (const t of tokens.slice(1)) {
        if (VALID_CSP_HASH_RE.test(t)) styleHashes.add(t);
      }
    }
  }

  return {
    scriptHashes: Array.from(scriptHashes),
    styleHashes: Array.from(styleHashes),
  };
}

export function isMatchPath(pathname: string): boolean {
  return pathname === '/match' || pathname === '/match/';
}

export function buildContentSecurityPolicy(
  pathname: string,
  options: { scriptHashes?: string[]; styleHashes?: string[]; isHtml?: boolean } = {},
): string {
  const scriptHashes = (options.scriptHashes ?? []).filter((h) => VALID_CSP_HASH_RE.test(h));
  const styleHashes = (options.styleHashes ?? []).filter((h) => VALID_CSP_HASH_RE.test(h));
  const isHtml = options.isHtml ?? true;

  if (!isHtml) {
    return [
      "default-src 'self'",
      "script-src 'none'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:",
      "font-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'none'",
      "frame-ancestors 'none'",
    ].join('; ');
  }

  const styleElemSources = ["'self'", ...styleHashes];

  if (isMatchPath(pathname)) {
    const scriptSources = ["'self'", ...scriptHashes];
    return [
      "default-src 'self'",
      `script-src ${scriptSources.join(' ')}`,
      "style-src 'self'",
      `style-src-elem ${styleElemSources.join(' ')}`,
      "style-src-attr 'unsafe-inline'",
      "img-src 'self' data:",
      "font-src 'self'",
      "connect-src 'self'",
      "worker-src 'self' blob:",
      "frame-src 'none'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; ');
  }

  const scriptSources = ["'self'", 'https://challenges.cloudflare.com', ...scriptHashes];

  return [
    "default-src 'self'",
    `script-src ${scriptSources.join(' ')}`,
    "style-src 'self'",
    `style-src-elem ${styleElemSources.join(' ')}`,
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data: https:",
    "font-src 'self'",
    "connect-src 'self' https://challenges.cloudflare.com",
    'frame-src https://challenges.cloudflare.com',
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

export function checkSameOriginApiRequest(
  request: Request,
  requestUrl: URL,
): { allowed: true; origin: string | null } | { allowed: false } {
  if (!requestUrl.pathname.startsWith('/api/')) {
    return { allowed: true, origin: null };
  }
  const originHeader = request.headers.get('Origin');
  if (originHeader === null) {
    return { allowed: true, origin: null };
  }
  if (originHeader === requestUrl.origin) {
    return { allowed: true, origin: originHeader };
  }
  return { allowed: false };
}

export function applySecurityHeaders(response: Response, opts: SecurityHeaderOptions): Response {
  const headers = new Headers(response.headers);
  const contentType = headers.get('Content-Type') ?? '';
  const isHtml = opts.isHtml ?? contentType.toLowerCase().includes('text/html');

  const extracted = extractCspHashesFromHeader(headers.get('Content-Security-Policy'));
  const scriptHashes =
    opts.scriptHashes && opts.scriptHashes.length > 0 ? opts.scriptHashes : extracted.scriptHashes;
  const styleHashes =
    opts.styleHashes && opts.styleHashes.length > 0 ? opts.styleHashes : extracted.styleHashes;

  headers.set(
    'Content-Security-Policy',
    buildContentSecurityPolicy(opts.pathname, { scriptHashes, styleHashes, isHtml }),
  );
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), interest-cohort=()');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('X-Request-Id', opts.requestId);

  if (shouldSendHsts(opts.requestUrl, opts.workerEnv, opts.forwardedProto)) {
    headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  } else {
    headers.delete('Strict-Transport-Security');
  }

  if (opts.pathname.startsWith('/api/')) {
    const existingVary = headers.get('Vary');
    if (!existingVary) {
      headers.set('Vary', 'Origin');
    } else if (!existingVary.toLowerCase().includes('origin')) {
      headers.set('Vary', `${existingVary}, Origin`);
    }
    if (headers.get('Access-Control-Allow-Origin') === '*') {
      headers.delete('Access-Control-Allow-Origin');
    }
  }

  if (opts.isAdmin) {
    headers.set('X-Robots-Tag', 'noindex, nofollow');
    headers.set('Cache-Control', 'private, no-store');
    if (opts.extraCookie) {
      headers.append('Set-Cookie', opts.extraCookie);
    }
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export function buildSafeErrorHtml(requestId: string): string {
  const safeId = requestId.replace(/[^a-zA-Z0-9_-]/g, '');
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex, nofollow" />
    <title>Something went wrong — Remote Work Syndicate</title>
  </head>
  <body style="margin:0;font-family:Figtree,system-ui,-apple-system,sans-serif;background:#f5f7f9;color:#0b1220;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px;">
    <main style="max-width:560px;background:#ffffff;border:1px solid #d5dce4;border-radius:14px;padding:32px;">
      <h1 style="margin:0 0 12px;font-size:26px;line-height:1.2;">Something went wrong</h1>
      <p style="margin:0 0 16px;font-size:16px;line-height:1.55;color:#364152;">We hit a temporary problem loading this page. No data was lost — please try again in a moment.</p>
      <p style="margin:0 0 16px;font-size:13px;color:#5b6677;">Reference ID: ${safeId}</p>
      <a href="/jobs" style="display:inline-block;padding:12px 18px;border-radius:10px;background:#2444cc;color:#ffffff;text-decoration:none;font-weight:700;">Browse vetted roles</a>
    </main>
  </body>
</html>`;
}
