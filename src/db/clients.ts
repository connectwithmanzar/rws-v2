import { neon, Pool, neonConfig, type NeonQueryFunction } from '@neondatabase/serverless';
import type { SQLWrapper } from 'drizzle-orm';
import { drizzle, type NeonHttpDatabase } from 'drizzle-orm/neon-http';
import { drizzle as drizzlePool, type NeonDatabase } from 'drizzle-orm/neon-serverless';
import { requireWorkerFeatureEnv, validateWorkerEnv, type RawEnvMap } from '../env';
import { mapDbError } from '../lib/errors';
import { getRuntimeEnv } from '../lib/runtime-env';
import * as schema from './schema';

export type Schema = typeof schema;
export type PublicHttpDb = NeonHttpDatabase<Schema>;
export type AdminHttpDb = NeonHttpDatabase<Schema>;
export type PooledDb = NeonDatabase<Schema>;

export interface DbExecuteResult<TRow = Record<string, unknown>> {
  rows: TRow[];
}

export interface QueryableDb {
  execute(query: SQLWrapper): Promise<DbExecuteResult>;
}

const DEFAULT_STATEMENT_TIMEOUT_MS = 8000;

function createHttpClient(url: string, timeoutMs = DEFAULT_STATEMENT_TIMEOUT_MS): NeonHttpDatabase<Schema> {
  const sql: NeonQueryFunction<false, false> = neon(url, {
    fetchOptions: {
      signal: AbortSignal.timeout(timeoutMs),
    },
  });
  return drizzle(sql, { schema });
}

/**
 * Per-request public database client (`rws_web` / `rws_public` role).
 * Can only read public views and execute public SECURITY DEFINER functions.
 */
export function publicDb(overrideEnv?: RawEnvMap, timeoutMs = DEFAULT_STATEMENT_TIMEOUT_MS): PublicHttpDb {
  const raw = getRuntimeEnv(overrideEnv);
  const env = requireWorkerFeatureEnv(raw, ['DATABASE_URL_PUBLIC']);
  if (!env.DATABASE_URL_PUBLIC) {
    throw new Error('Missing or invalid env var: DATABASE_URL_PUBLIC');
  }
  return createHttpClient(env.DATABASE_URL_PUBLIC, timeoutMs);
}

/**
 * Per-request admin database client (`rws_admin_login` / `rws_admin` role).
 * Refuses to instantiate in preview-mock mode if WORKER_ENV is production.
 */
export function adminDb(overrideEnv?: RawEnvMap, timeoutMs = DEFAULT_STATEMENT_TIMEOUT_MS): AdminHttpDb {
  const raw = getRuntimeEnv(overrideEnv);
  validateWorkerEnv(raw, ['WORKER_ENV', 'ACCESS_MODE']);
  const env = requireWorkerFeatureEnv(raw, ['DATABASE_URL_ADMIN']);
  if (!env.DATABASE_URL_ADMIN) {
    throw new Error('Missing or invalid env var: DATABASE_URL_ADMIN');
  }
  return createHttpClient(env.DATABASE_URL_ADMIN, timeoutMs);
}

/**
 * Per-request WebSocket pooled client when explicit multi-statement transactions are needed.
 * Callers must invoke `await close()` in a `finally` block.
 */
export async function adminPoolDb(
  overrideEnv?: RawEnvMap,
  timeoutMs = DEFAULT_STATEMENT_TIMEOUT_MS,
): Promise<{ db: PooledDb; close: () => Promise<void> }> {
  const raw = getRuntimeEnv(overrideEnv);
  validateWorkerEnv(raw, ['WORKER_ENV', 'ACCESS_MODE']);
  const env = requireWorkerFeatureEnv(raw, ['DATABASE_URL_ADMIN']);
  if (!env.DATABASE_URL_ADMIN) {
    throw new Error('Missing or invalid env var: DATABASE_URL_ADMIN');
  }

  if (typeof WebSocket !== 'undefined') {
    neonConfig.webSocketConstructor = WebSocket;
  }

  const pool = new Pool({ connectionString: env.DATABASE_URL_ADMIN });
  try {
    await pool.query(`SET statement_timeout = ${Math.max(1000, Math.min(timeoutMs, 30000))}`);
  } catch (err) {
    await pool.end().catch(() => undefined);
    throw mapDbError(err);
  }

  const db = drizzlePool(pool, { schema });
  return {
    db,
    close: () => pool.end(),
  };
}

export async function withMappedDbError<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    throw mapDbError(err);
  }
}
