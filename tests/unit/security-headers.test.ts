import { describe, expect, it } from 'vitest';
import {
  applySecurityHeaders,
  buildContentSecurityPolicy,
  buildSafeErrorHtml,
  checkSameOriginApiRequest,
  extractCspHashesFromHeader,
  shouldSendHsts,
} from '../../src/lib/security-headers';

describe('security headers & CORS hardening', () => {
  it('sends HSTS on HTTPS, including preview workers.dev, and on an explicit forwarded https proto', () => {
    expect(shouldSendHsts('https://remoteworksyndicate.org/jobs', 'production')).toBe(true);
    expect(shouldSendHsts('https://rws.workers.dev/jobs', 'production')).toBe(true);
    expect(shouldSendHsts('https://rws.manzar298.workers.dev/jobs', 'preview')).toBe(true);
    expect(shouldSendHsts('https://preview.rws.pages.dev/', 'production')).toBe(true);
    expect(shouldSendHsts('http://remoteworksyndicate.org/', 'production')).toBe(false);
    expect(shouldSendHsts('https://localhost:4321/', 'production')).toBe(false);
    expect(shouldSendHsts('https://127.0.0.1:4321/', 'production')).toBe(false);
    expect(shouldSendHsts('http://127.0.0.1:4321/jobs', 'preview', 'https')).toBe(true);
    expect(shouldSendHsts('https://remoteworksyndicate.org/', 'preview')).toBe(true);
  });

  it('extracts valid SHA-256 hashes from Astro CSP headers and drops malformed tokens', () => {
    const rawHeader =
      "script-src 'self' 'sha256-abc123XYZ==' https://evil.example 'unsafe-inline'; style-src-elem 'self' 'sha256-def456UVW=='";
    const parsed = extractCspHashesFromHeader(rawHeader);
    expect(parsed.scriptHashes).toEqual(["'sha256-abc123XYZ=='"]);
    expect(parsed.styleHashes).toEqual(["'sha256-def456UVW=='"]);
  });

  it('keeps /match strictly self-contained with zero unsafe-inline script-src', () => {
    const matchCsp = buildContentSecurityPolicy('/match', {
      scriptHashes: ["'sha256-abc123=='"],
      styleHashes: ["'sha256-xyz789=='"],
      isHtml: true,
    });
    expect(matchCsp).toContain("connect-src 'self'");
    expect(matchCsp).toContain("frame-src 'none'");
    expect(matchCsp).toContain("frame-ancestors 'none'");
    expect(matchCsp).toContain("script-src 'self' 'sha256-abc123=='");
    expect(matchCsp).not.toContain('challenges.cloudflare.com');
    expect(matchCsp).not.toContain("script-src 'self' 'unsafe-inline'");
  });

  it('enforces same-origin CORS on /api/* while leaving non-API POSTs (RFC 8058) open', () => {
    const apiUrl = new URL('https://rws.workers.dev/api/subscribe');
    expect(checkSameOriginApiRequest(new Request(apiUrl, { method: 'POST' }), apiUrl)).toEqual({
      allowed: true,
      origin: null,
    });
    expect(
      checkSameOriginApiRequest(
        new Request(apiUrl, {
          method: 'POST',
          headers: { Origin: 'https://rws.workers.dev' },
        }),
        apiUrl,
      ),
    ).toEqual({ allowed: true, origin: 'https://rws.workers.dev' });
    expect(
      checkSameOriginApiRequest(
        new Request(apiUrl, {
          method: 'POST',
          headers: { Origin: 'https://evil.example' },
        }),
        apiUrl,
      ),
    ).toEqual({ allowed: false });

    const unsubUrl = new URL('https://rws.workers.dev/unsubscribe?token=abc');
    expect(
      checkSameOriginApiRequest(
        new Request(unsubUrl, {
          method: 'POST',
          headers: { Origin: 'https://mail.google.com' },
        }),
        unsubUrl,
      ),
    ).toEqual({ allowed: true, origin: null });
  });

  it('strips wildcard ACAO, applies security headers, and escapes error page HTML', () => {
    const rawResp = new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Content-Security-Policy': "script-src 'self'",
      },
    });
    const secured = applySecurityHeaders(rawResp, {
      pathname: '/api/jobs',
      requestUrl: 'https://rws.workers.dev/api/jobs',
      workerEnv: 'preview',
      isAdmin: false,
      requestId: 'req-123',
      isHtml: false,
    });
    expect(secured.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(secured.headers.get('Vary')).toBe('Origin');
    expect(secured.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(secured.headers.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(secured.headers.get('X-Frame-Options')).toBe('DENY');
    expect(secured.headers.get('Strict-Transport-Security')).toBe(
      'max-age=31536000; includeSubDomains',
    );
    expect(secured.headers.get('X-Request-Id')).toBe('req-123');

    const safeHtml = buildSafeErrorHtml('<script>alert(1)</script>abc-123');
    expect(safeHtml).not.toContain('<script>');
    expect(safeHtml).toContain('abc-123');
    expect(safeHtml).toContain('Something went wrong');
  });
});
