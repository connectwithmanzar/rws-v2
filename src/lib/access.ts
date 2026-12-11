import { createRemoteJWKSet, jwtVerify } from 'jose';
import { validateWorkerEnv, type RawEnvMap } from '../env';

export type AccessKeyLookup = Parameters<typeof jwtVerify>[1];

export interface AdminAuthSuccess {
  ok: true;
  actor: string;
  mode: 'preview-mock' | 'access';
  showMockBanner: boolean;
  turnstileKeysAreTest: boolean;
}

export interface AdminAuthFailure {
  ok: false;
  status: 403;
  message: 'Forbidden';
}

export type AdminAuthResult = AdminAuthSuccess | AdminAuthFailure;

export const PREVIEW_MOCK_ACTOR = 'preview-admin@example.invalid';

const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

export function normalizeAccessIssuer(teamDomain: string): string {
  const cleaned = teamDomain
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '');
  return `https://${cleaned}`;
}

function getRemoteJwks(teamDomain: string): ReturnType<typeof createRemoteJWKSet> {
  const issuer = normalizeAccessIssuer(teamDomain);
  let jwks = jwksCache.get(issuer);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`));
    jwksCache.set(issuer, jwks);
  }
  return jwks;
}

function extractAccessJwt(request: Request): string | null {
  const headerToken = request.headers.get('Cf-Access-Jwt-Assertion')?.trim();
  if (headerToken) return headerToken;

  const cookieHeader = request.headers.get('Cookie');
  if (!cookieHeader) return null;

  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const name = part.slice(0, eq).trim();
    if (name === 'CF_Authorization') {
      const val = part.slice(eq + 1).trim();
      if (val) return decodeURIComponent(val);
    }
  }
  return null;
}

export async function verifyAccessJwt(
  token: string,
  options: {
    teamDomain: string;
    audience: string;
    getKey?: AccessKeyLookup;
  },
): Promise<{ email: string; sub?: string }> {
  const issuer = normalizeAccessIssuer(options.teamDomain);
  const keyLookup = options.getKey ?? getRemoteJwks(options.teamDomain);

  const { payload } = await jwtVerify(token, keyLookup as Parameters<typeof jwtVerify>[1], {
    issuer,
    audience: options.audience,
  });

  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  if (email.length < 3 || email.length > 320 || !email.includes('@')) {
    throw new Error('Access JWT missing valid email claim');
  }

  return {
    email,
    sub: typeof payload.sub === 'string' ? payload.sub : undefined,
  };
}

export async function authenticateAdminRequest(
  request: Request,
  rawEnv: RawEnvMap,
  deps?: { getKey?: AccessKeyLookup },
): Promise<AdminAuthResult> {
  const env = validateWorkerEnv(rawEnv, ['WORKER_ENV', 'ACCESS_MODE']);

  if (env.ACCESS_MODE === 'preview-mock') {
    if (env.WORKER_ENV !== 'preview') {
      return { ok: false, status: 403, message: 'Forbidden' };
    }
    return {
      ok: true,
      actor: PREVIEW_MOCK_ACTOR,
      mode: 'preview-mock',
      showMockBanner: true,
      turnstileKeysAreTest: env.TURNSTILE_KEYS_ARE_TEST === 'true',
    };
  }

  const token = extractAccessJwt(request);
  if (!token || !env.CF_ACCESS_TEAM_DOMAIN || !env.CF_ACCESS_AUD) {
    return { ok: false, status: 403, message: 'Forbidden' };
  }

  try {
    const verified = await verifyAccessJwt(token, {
      teamDomain: env.CF_ACCESS_TEAM_DOMAIN,
      audience: env.CF_ACCESS_AUD,
      getKey: deps?.getKey,
    });
    return {
      ok: true,
      actor: verified.email,
      mode: 'access',
      showMockBanner: false,
      turnstileKeysAreTest: env.TURNSTILE_KEYS_ARE_TEST === 'true',
    };
  } catch {
    return { ok: false, status: 403, message: 'Forbidden' };
  }
}
