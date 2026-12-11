import { describe, expect, it } from 'vitest';
import {
  SECRET_ENV_NAMES,
  assertPublicEnvSafe,
  requireWorkerFeatureEnv,
  validateActionsEnv,
  validatePublicEnv,
  validateWorkerEnv,
} from '../../src/env';

describe('env validation', () => {
  const baseValid = {
    WORKER_ENV: 'preview',
    ACCESS_MODE: 'preview-mock',
    DISABLE_OUTBOUND_SENDS: 'true',
    PUBLIC_SITE_URL: 'https://rws.workers.dev',
    PUBLIC_TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
  };

  it('accepts valid preview boot env without optional secrets', () => {
    const parsed = validateWorkerEnv(baseValid);
    expect(parsed.WORKER_ENV).toBe('preview');
    expect(parsed.ACCESS_MODE).toBe('preview-mock');
  });

  it('fails fast with ONLY the missing env variable name', () => {
    const missingWorkerEnv = { ACCESS_MODE: 'preview-mock' };
    expect(() => validateWorkerEnv(missingWorkerEnv)).toThrow(
      'Missing or invalid env var: WORKER_ENV',
    );

    expect(() => requireWorkerFeatureEnv(baseValid, ['DATABASE_URL_PUBLIC'])).toThrow(
      'Missing or invalid env var: DATABASE_URL_PUBLIC',
    );

    try {
      requireWorkerFeatureEnv(
        { ...baseValid, DATABASE_URL_PUBLIC: 'not-a-postgres-url-secret-value' },
        ['DATABASE_URL_PUBLIC'],
      );
      expect.unreachable('should have thrown');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      expect(msg).toBe('Missing or invalid env var: DATABASE_URL_PUBLIC');
      expect(msg).not.toContain('not-a-postgres-url');
    }
  });

  it('refuses preview-mock when WORKER_ENV is production', () => {
    expect(() =>
      validateWorkerEnv({
        WORKER_ENV: 'production',
        ACCESS_MODE: 'preview-mock',
      }),
    ).toThrow('Invalid env config: ACCESS_MODE');
  });

  it('requires CF_ACCESS_* when ACCESS_MODE is access', () => {
    expect(() =>
      validateWorkerEnv({
        WORKER_ENV: 'production',
        ACCESS_MODE: 'access',
      }),
    ).toThrow('Missing or invalid env var: CF_ACCESS_TEAM_DOMAIN');

    expect(() =>
      validateWorkerEnv({
        WORKER_ENV: 'production',
        ACCESS_MODE: 'access',
        CF_ACCESS_TEAM_DOMAIN: 'example.cloudflareaccess.com',
      }),
    ).toThrow('Missing or invalid env var: CF_ACCESS_AUD');
  });

  it('never allows a PUBLIC_ var to hold a secret name, pattern, or value', () => {
    for (const secretName of SECRET_ENV_NAMES) {
      expect(() =>
        assertPublicEnvSafe({
          PUBLIC_SITE_URL: secretName,
        }),
      ).toThrow('Unsafe public env var: PUBLIC_SITE_URL');
    }

    expect(() =>
      validatePublicEnv({
        PUBLIC_SITE_URL: 'https://rws.workers.dev',
        PUBLIC_TURNSTILE_SITE_KEY: 'postgres://user:pass@host/db',
      }),
    ).toThrow('Unsafe public env var: PUBLIC_TURNSTILE_SITE_KEY');

    expect(() =>
      assertPublicEnvSafe({
        HASH_SECRET: 'super-secret-value-123456',
        PUBLIC_WHATSAPP_URL: 'super-secret-value-123456',
      }),
    ).toThrow('Unsafe public env var: PUBLIC_WHATSAPP_URL');
  });

  it('validates actions env and degrades cleanly when optional secrets are missing', () => {
    const actions = validateActionsEnv({
      AI_MODEL: 'gemini-flash-lite-latest',
      AI_DAILY_CAP: '400',
    });
    expect(actions.AI_DAILY_CAP).toBe(400);
    expect(actions.NEON_API_KEY).toBeUndefined();
  });
});
