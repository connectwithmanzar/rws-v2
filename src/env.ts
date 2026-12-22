import { z } from 'zod';

/**
 * Every non-public env variable name defined in docs/SECRETS.md.
 * No value may ever be logged, committed, or exposed under PUBLIC_*.
 */
export const SECRET_ENV_NAMES = [
  'DATABASE_URL_PUBLIC',
  'DATABASE_URL_ADMIN',
  'DATABASE_URL_WORKER',
  'DATABASE_URL_MIGRATE',
  'DATABASE_URL_PUBLIC_PREVIEW',
  'DATABASE_URL_ADMIN_PREVIEW',
  'DATABASE_URL_WORKER_PREVIEW',
  'DATABASE_URL_MIGRATE_PREVIEW',
  'NEON_API_KEY',
  'CLOUDFLARE_API_TOKEN',
  'TURNSTILE_SECRET_KEY',
  'HASH_SECRET',
  'CF_ACCESS_TEAM_DOMAIN',
  'CF_ACCESS_AUD',
  'RESEND_API_KEY_SEND',
  'RESEND_API_KEY_BROADCAST',
  'GEMINI_API_KEY',
  'TELEGRAM_BOT_TOKEN',
  'SENTRY_DSN',
] as const;

export const PUBLIC_ENV_NAMES = [
  'PUBLIC_SITE_URL',
  'PUBLIC_TURNSTILE_SITE_KEY',
  'PUBLIC_TELEGRAM_URL',
  'PUBLIC_WHATSAPP_URL',
] as const;

export type RawEnvMap = Record<string, unknown>;

const nonEmptyString = z.string().trim().min(1);
const postgresUrlString = z
  .string()
  .trim()
  .refine((v) => v.startsWith('postgres://') || v.startsWith('postgresql://'));

const booleanString = z.enum(['true', 'false']);

export const PublicEnvSchema = z.object({
  PUBLIC_SITE_URL: z.url().default('https://rws.workers.dev'),
  PUBLIC_TURNSTILE_SITE_KEY: z.string().default(''),
  PUBLIC_TELEGRAM_URL: z.string().default('#'),
  PUBLIC_WHATSAPP_URL: z.string().default('#'),
});

export type PublicEnv = z.infer<typeof PublicEnvSchema>;

export const WorkerBaseEnvSchema = z.object({
  WORKER_ENV: z.enum(['preview', 'production']),
  ACCESS_MODE: z.enum(['preview-mock', 'access']),
  DISABLE_OUTBOUND_SENDS: booleanString.default('true'),
  TURNSTILE_KEYS_ARE_TEST: booleanString.default('true'),
  AUTO_APPROVE_ENABLED: booleanString.default('false'),
  CONSENT_TEXT_VERSION: nonEmptyString.default('2026-12-v1'),
  PUBLIC_SITE_URL: z.url().default('https://rws.workers.dev'),
  PUBLIC_TURNSTILE_SITE_KEY: z.string().default(''),
  PUBLIC_TELEGRAM_URL: z.string().default('#'),
  PUBLIC_WHATSAPP_URL: z.string().default('#'),
  // Feature-scoped / optional at placeholder boot
  DATABASE_URL_PUBLIC: postgresUrlString.optional(),
  DATABASE_URL_ADMIN: postgresUrlString.optional(),
  HASH_SECRET: z.string().min(16).optional(),
  TURNSTILE_SECRET_KEY: nonEmptyString.optional(),
  RESEND_API_KEY_SEND: nonEmptyString.optional(),
  EMAIL_FROM: nonEmptyString.optional(),
  CF_ACCESS_TEAM_DOMAIN: nonEmptyString.optional(),
  CF_ACCESS_AUD: nonEmptyString.optional(),
  SENTRY_DSN: nonEmptyString.optional(),
});

export type WorkerEnv = z.infer<typeof WorkerBaseEnvSchema>;

export const ActionsEnvSchema = z.object({
  DATABASE_URL_WORKER: postgresUrlString.optional(),
  DATABASE_URL_WORKER_PREVIEW: postgresUrlString.optional(),
  DATABASE_URL_MIGRATE: postgresUrlString.optional(),
  DATABASE_URL_MIGRATE_PREVIEW: postgresUrlString.optional(),
  GEMINI_API_KEY: nonEmptyString.optional(),
  AI_MODEL: nonEmptyString.default('gemini-flash-lite-latest'),
  AI_DAILY_CAP: z.coerce.number().int().min(1).max(10000).default(400),
  AUTO_APPROVE_ENABLED: booleanString.default('false'),
  DISABLE_OUTBOUND_SENDS: booleanString.default('true'),
  TELEGRAM_BOT_TOKEN: nonEmptyString.optional(),
  TELEGRAM_CHANNEL_ID: nonEmptyString.optional(),
  RESEND_API_KEY_BROADCAST: nonEmptyString.optional(),
  RESEND_AUDIENCE_ID: nonEmptyString.optional(),
  EMAIL_FROM: nonEmptyString.optional(),
  NEON_API_KEY: nonEmptyString.optional(),
  NEON_PROJECT_ID: nonEmptyString.optional(),
  NEON_MAIN_BRANCH_ID: nonEmptyString.optional(),
  NEON_PREVIEW_BRANCH_ID: nonEmptyString.optional(),
  CLOUDFLARE_API_TOKEN: nonEmptyString.optional(),
  CLOUDFLARE_ACCOUNT_ID: nonEmptyString.optional(),
});

export type ActionsEnv = z.infer<typeof ActionsEnvSchema>;

const SECRET_VALUE_PATTERNS = [
  /^postgres(?:ql)?:\/\//i,
  /^re_[A-Za-z0-9_]{8,}/,
  /^AIza[A-Za-z0-9_-]{10,}/,
  /^sk_[A-Za-z0-9_-]{10,}/,
  /^\d{6,}:[A-Za-z0-9_-]{20,}$/,
];

/**
 * Ensures no PUBLIC_* variable holds a secret variable name, a secret's value,
 * or a credential-shaped string. Errors name the offending variable only.
 */
export function assertPublicEnvSafe(rawEnv: RawEnvMap): void {
  const secretNameSet = new Set<string>(SECRET_ENV_NAMES);
  const nonEmptySecrets: string[] = [];

  for (const secretName of SECRET_ENV_NAMES) {
    const val = rawEnv[secretName];
    if (typeof val === 'string' && val.trim().length >= 8) {
      nonEmptySecrets.push(val.trim());
    }
  }

  for (const [key, rawVal] of Object.entries(rawEnv)) {
    if (!key.startsWith('PUBLIC_') || typeof rawVal !== 'string') {
      continue;
    }
    const val = rawVal.trim();
    if (!val) continue;

    if (secretNameSet.has(val)) {
      throw new Error(`Unsafe public env var: ${key}`);
    }
    for (const secretName of SECRET_ENV_NAMES) {
      if (val.includes(secretName)) {
        throw new Error(`Unsafe public env var: ${key}`);
      }
    }
    for (const pattern of SECRET_VALUE_PATTERNS) {
      if (pattern.test(val)) {
        throw new Error(`Unsafe public env var: ${key}`);
      }
    }
    for (const secretVal of nonEmptySecrets) {
      if (val === secretVal || (secretVal.length >= 12 && val.includes(secretVal))) {
        throw new Error(`Unsafe public env var: ${key}`);
      }
    }
  }
}

export type WorkerEnvKey = keyof WorkerEnv;
export type ActionsEnvKey = keyof ActionsEnv;

function formatMissingNameOnly(key: string): Error {
  return new Error(`Missing or invalid env var: ${key}`);
}

function normalizeRawMap(rawEnv: RawEnvMap): Record<string, string | undefined> {
  const normalized: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(rawEnv)) {
    if (typeof v === 'string') {
      normalized[k] = v;
    } else if (typeof v === 'number' || typeof v === 'boolean') {
      normalized[k] = String(v);
    }
  }
  return normalized;
}

/**
 * Validates Worker environment at boot or before handling a feature.
 * Only mentions the variable name in any thrown error (never values).
 */
export function validateWorkerEnv(
  rawEnv: RawEnvMap,
  requiredKeys: readonly WorkerEnvKey[] = ['WORKER_ENV', 'ACCESS_MODE'],
): WorkerEnv {
  assertPublicEnvSafe(rawEnv);

  const normalized = normalizeRawMap(rawEnv);

  for (const reqKey of requiredKeys) {
    const raw = normalized[reqKey];
    if (raw === undefined || raw.trim() === '') {
      throw formatMissingNameOnly(reqKey);
    }
  }

  const parsed = WorkerBaseEnvSchema.safeParse(normalized);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    const keyName = firstIssue?.path[0] ? String(firstIssue.path[0]) : 'UNKNOWN';
    throw formatMissingNameOnly(keyName);
  }

  const env = parsed.data;

  // Hard security invariant: preview-mock is strictly forbidden in production
  if (env.WORKER_ENV === 'production' && env.ACCESS_MODE === 'preview-mock') {
    throw new Error('Invalid env config: ACCESS_MODE');
  }

  // Real Access mode requires team domain & AUD
  if (env.ACCESS_MODE === 'access') {
    if (!env.CF_ACCESS_TEAM_DOMAIN) {
      throw formatMissingNameOnly('CF_ACCESS_TEAM_DOMAIN');
    }
    if (!env.CF_ACCESS_AUD) {
      throw formatMissingNameOnly('CF_ACCESS_AUD');
    }
  }

  // Verify any explicitly requested optional field is actually present
  for (const reqKey of requiredKeys) {
    const val = env[reqKey];
    if (val === undefined || val === '') {
      throw formatMissingNameOnly(reqKey);
    }
  }

  return env;
}

/**
 * Require a specific list of Worker feature keys (e.g. ['DATABASE_URL_PUBLIC'] or ['TURNSTILE_SECRET_KEY']).
 * Throws naming ONLY the missing/invalid variable name.
 */
export function requireWorkerFeatureEnv<K extends WorkerEnvKey>(
  rawEnv: RawEnvMap,
  requiredKeys: readonly K[],
): WorkerEnv & Required<Pick<WorkerEnv, K>> {
  const validated = validateWorkerEnv(rawEnv, ['WORKER_ENV', 'ACCESS_MODE', ...requiredKeys]);
  return validated as WorkerEnv & Required<Pick<WorkerEnv, K>>;
}

export function validatePublicEnv(rawEnv: RawEnvMap): PublicEnv {
  assertPublicEnvSafe(rawEnv);
  const normalized = normalizeRawMap(rawEnv);
  const parsed = PublicEnvSchema.safeParse(normalized);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    const keyName = firstIssue?.path[0] ? String(firstIssue.path[0]) : 'PUBLIC_SITE_URL';
    throw formatMissingNameOnly(keyName);
  }
  return parsed.data;
}

export function validateActionsEnv<K extends ActionsEnvKey>(
  rawEnv: RawEnvMap,
  requiredKeys: readonly K[] = [],
): ActionsEnv & Required<Pick<ActionsEnv, K>> {
  assertPublicEnvSafe(rawEnv);
  const normalized = normalizeRawMap(rawEnv);

  for (const reqKey of requiredKeys) {
    const raw = normalized[reqKey];
    if (raw === undefined || raw.trim() === '') {
      throw formatMissingNameOnly(reqKey);
    }
  }

  const parsed = ActionsEnvSchema.safeParse(normalized);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    const keyName = firstIssue?.path[0] ? String(firstIssue.path[0]) : 'UNKNOWN';
    throw formatMissingNameOnly(keyName);
  }

  for (const reqKey of requiredKeys) {
    if (parsed.data[reqKey] === undefined || parsed.data[reqKey] === '') {
      throw formatMissingNameOnly(reqKey);
    }
  }

  return parsed.data as ActionsEnv & Required<Pick<ActionsEnv, K>>;
}
