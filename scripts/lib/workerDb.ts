import { Pool, neonConfig } from '@neondatabase/serverless';
import { drizzle, type NeonDatabase } from 'drizzle-orm/neon-serverless';
import { validateActionsEnv, type RawEnvMap } from '../../src/env';
import { mapDbError } from '../../src/lib/errors';
import * as schema from '../../src/db/schema';

export type WorkerDb = NeonDatabase<typeof schema>;

export interface WorkerDbHandle {
  db: WorkerDb;
  pool: Pool;
  target: 'main' | 'preview';
  close: () => Promise<void>;
}

/**
 * Resolves the worker connection string from env (DATABASE_URL_WORKER for main,
 * DATABASE_URL_WORKER_PREVIEW for preview/PR jobs) without ever falling back to
 * superuser or admin credentials.
 */
export function resolveWorkerDatabaseUrl(
  rawEnv: RawEnvMap = process.env as RawEnvMap,
  target?: 'main' | 'preview',
): { url: string; target: 'main' | 'preview' } {
  const env = validateActionsEnv(rawEnv);
  const resolvedTarget =
    target ?? (process.env.GITHUB_REF === 'refs/heads/main' ? 'main' : 'preview');

  if (resolvedTarget === 'main') {
    if (!env.DATABASE_URL_WORKER) {
      throw new Error('Missing or invalid env var: DATABASE_URL_WORKER');
    }
    return { url: env.DATABASE_URL_WORKER, target: 'main' };
  }

  const previewUrl = env.DATABASE_URL_WORKER_PREVIEW ?? env.DATABASE_URL_WORKER;
  if (!previewUrl) {
    throw new Error('Missing or invalid env var: DATABASE_URL_WORKER_PREVIEW');
  }
  return { url: previewUrl, target: 'preview' };
}

export async function workerDb(options?: {
  env?: RawEnvMap;
  target?: 'main' | 'preview';
  statementTimeoutMs?: number;
}): Promise<WorkerDbHandle> {
  const { url, target } = resolveWorkerDatabaseUrl(options?.env, options?.target);
  const timeoutMs = Math.max(1000, Math.min(options?.statementTimeoutMs ?? 15000, 60000));

  if (typeof WebSocket !== 'undefined') {
    neonConfig.webSocketConstructor = WebSocket;
  }

  const pool = new Pool({ connectionString: url });
  try {
    await pool.query(`SET statement_timeout = ${timeoutMs}`);
  } catch (err) {
    await pool.end().catch(() => undefined);
    throw mapDbError(err);
  }

  const db = drizzle(pool, { schema });
  return {
    db,
    pool,
    target,
    close: () => pool.end(),
  };
}
