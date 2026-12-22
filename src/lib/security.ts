export const ADMIN_CSRF_COOKIE = 'rws_admin_csrf';
export const ADMIN_CSRF_HEADER = 'X-CSRF-Token';

const encoder = new TextEncoder();

export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function randomTokenHex(byteLength = 24): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return toHex(bytes);
}

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return toHex(new Uint8Array(sig));
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return toHex(new Uint8Array(digest));
}

export function timingSafeEqualText(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function parseCookies(cookieHeader: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function buildAdminCsrfCookieHeader(token: string, requestUrl: string): string {
  const isHttps = new URL(requestUrl).protocol === 'https:';
  const parts = [`${ADMIN_CSRF_COOKIE}=${encodeURIComponent(token)}`, 'Path=/', 'SameSite=Strict'];
  if (isHttps) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function getClientIp(request: Request): string {
  const cfIp = request.headers.get('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp;
  const xff = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (xff) return xff;
  return '0.0.0.0';
}

export function isSameOriginRequest(request: Request): boolean {
  const expectedOrigin = new URL(request.url).origin;
  const originHeader = request.headers.get('Origin');
  if (originHeader) {
    return originHeader === expectedOrigin;
  }
  const refererHeader = request.headers.get('Referer');
  if (refererHeader) {
    try {
      return new URL(refererHeader).origin === expectedOrigin;
    } catch {
      return false;
    }
  }
  return false;
}

export function verifyAdminCsrf(request: Request): { ok: true } | { ok: false; reason: string } {
  if (!isSameOriginRequest(request)) {
    return { ok: false, reason: 'Origin mismatch' };
  }

  const cookies = parseCookies(request.headers.get('Cookie'));
  const cookieToken = cookies[ADMIN_CSRF_COOKIE] ?? '';
  const headerToken = request.headers.get(ADMIN_CSRF_HEADER)?.trim() ?? '';

  if (!cookieToken || !headerToken || !timingSafeEqualText(cookieToken, headerToken)) {
    return { ok: false, reason: 'Invalid CSRF token' };
  }

  return { ok: true };
}
