import { Client, neonConfig } from '@neondatabase/serverless';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateActionsEnv, type RawEnvMap } from '../src/env';

export interface MigrationExecutor {
  query<TRow extends Record<string, unknown> = Record<string, unknown>>(
    sqlText: string,
    params?: unknown[],
  ): Promise<{ rows: TRow[] }>;
  exec(sqlText: string): Promise<void>;
}

export interface MigrationFile {
  filename: string;
  version: string;
  sha256: string;
  sql: string;
}

export interface MigrateOptions {
  dryRun?: boolean;
  logger?: (line: string) => void;
}

export interface MigrateResult {
  applied: string[];
  skipped: string[];
  backfilled: string[];
  dryRun: boolean;
}

export function sha256Hex(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

export function stripOuterTransaction(sqlText: string): string {
  const withoutBegin = sqlText.replace(/^\s*(?:--[^\n]*\n|\s)*BEGIN\s*;\s*/i, '');
  return withoutBegin.replace(/\s*COMMIT\s*;\s*(?:--[^\n]*\n|\s)*$/i, '');
}

export async function loadMigrationFiles(migrationsDir: string): Promise<MigrationFile[]> {
  const entries = await fs.readdir(migrationsDir, { withFileTypes: true });
  const sqlFiles = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.sql'))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));

  const files: MigrationFile[] = [];
  for (const filename of sqlFiles) {
    const fullPath = path.join(migrationsDir, filename);
    const sql = await fs.readFile(fullPath, 'utf8');
    files.push({
      filename,
      version: filename.replace(/\.sql$/i, ''),
      sha256: sha256Hex(sql),
      sql,
    });
  }
  return files;
}

async function tableExists(executor: MigrationExecutor, qualifiedName: string): Promise<boolean> {
  const res = await executor.query<{ reg: string | null }>('SELECT to_regclass($1)::text AS reg', [
    qualifiedName,
  ]);
  return Boolean(res.rows[0]?.reg);
}

async function hasSha256Column(executor: MigrationExecutor): Promise<boolean> {
  const res = await executor.query<{ exists: boolean }>(
    `SELECT EXISTS (
       SELECT 1
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'schema_migrations'
         AND column_name = 'sha256'
     ) AS exists`,
  );
  return Boolean(res.rows[0]?.exists);
}

export async function runMigrations(
  executor: MigrationExecutor,
  migrationsDir: string,
  options: MigrateOptions = {},
): Promise<MigrateResult> {
  const dryRun = options.dryRun ?? false;
  const log = options.logger ?? ((line: string) => console.log(line));
  const files = await loadMigrationFiles(migrationsDir);

  if (files.length === 0) {
    log('No SQL migration files found.');
    return { applied: [], skipped: [], backfilled: [], dryRun };
  }

  const ledgerReady = await tableExists(executor, 'public.schema_migrations');
  const existingMap = new Map<string, string | null>();

  if (ledgerReady) {
    const shaColumnReady = await hasSha256Column(executor);
    const res = shaColumnReady
      ? await executor.query<{ version: string; sha256: string | null }>(
          'SELECT version, sha256 FROM public.schema_migrations ORDER BY version',
        )
      : await executor.query<{ version: string; sha256: string | null }>(
          'SELECT version, NULL::text AS sha256 FROM public.schema_migrations ORDER BY version',
        );
    for (const row of res.rows) {
      existingMap.set(row.version, row.sha256 ?? null);
    }
  }

  const filesByVersion = new Map(files.map((f) => [f.version, f]));

  // Verify hashes before touching anything
  for (const [appliedVersion, recordedHash] of existingMap.entries()) {
    const file = filesByVersion.get(appliedVersion);
    if (!file) {
      throw new Error(`Applied migration missing on disk: ${appliedVersion}`);
    }
    if (recordedHash !== null && recordedHash !== file.sha256) {
      throw new Error(
        `Migration hash mismatch for ${appliedVersion} (expected ${recordedHash}, got ${file.sha256})`,
      );
    }
  }

  const applied: string[] = [];
  const skipped: string[] = [];
  const backfilled: string[] = [];

  for (const file of files) {
    if (existingMap.has(file.version)) {
      skipped.push(file.filename);
      log(`skip  ${file.filename} (already applied)`);
      continue;
    }

    if (dryRun) {
      applied.push(file.filename);
      log(`plan  ${file.filename} (dry-run)`);
      continue;
    }

    const bodySql = stripOuterTransaction(file.sql);
    await executor.exec('BEGIN');
    try {
      await executor.exec(bodySql);
      const shaReadyAfterApply = await hasSha256Column(executor);
      if (shaReadyAfterApply) {
        await executor.query(
          `INSERT INTO public.schema_migrations (version, sha256)
           VALUES ($1, $2)
           ON CONFLICT (version) DO UPDATE
             SET sha256 = COALESCE(public.schema_migrations.sha256, EXCLUDED.sha256)`,
          [file.version, file.sha256],
        );
      } else {
        await executor.query(
          `INSERT INTO public.schema_migrations (version)
           VALUES ($1)
           ON CONFLICT (version) DO NOTHING`,
          [file.version],
        );
      }
      await executor.exec('COMMIT');
      applied.push(file.filename);
      log(`apply ${file.filename}`);
    } catch (err) {
      await executor.exec('ROLLBACK').catch(() => undefined);
      throw err;
    }
  }

  if (
    !dryRun &&
    (await tableExists(executor, 'public.schema_migrations')) &&
    (await hasSha256Column(executor))
  ) {
    const nullRows = await executor.query<{ version: string }>(
      'SELECT version FROM public.schema_migrations WHERE sha256 IS NULL ORDER BY version',
    );
    for (const row of nullRows.rows) {
      const file = filesByVersion.get(row.version);
      if (!file) {
        throw new Error(`Applied migration missing on disk during hash backfill: ${row.version}`);
      }
      await executor.query(
        'UPDATE public.schema_migrations SET sha256 = $2 WHERE version = $1 AND sha256 IS NULL',
        [row.version, file.sha256],
      );
      backfilled.push(file.filename);
      log(`hash  ${file.filename} (backfilled sha256)`);
    }
  }

  log(
    `Summary: applied=${applied.length}, skipped=${skipped.length}, backfilled=${backfilled.length}, dryRun=${dryRun}`,
  );
  return { applied, skipped, backfilled, dryRun };
}

export function resolveMigrationUrl(
  rawEnv: RawEnvMap = process.env as RawEnvMap,
  target: 'preview' | 'main' = 'preview',
): string {
  const env = validateActionsEnv(rawEnv);
  if (target === 'main') {
    if (!env.DATABASE_URL_MIGRATE) {
      throw new Error('Missing or invalid env var: DATABASE_URL_MIGRATE');
    }
    return env.DATABASE_URL_MIGRATE;
  }
  const previewUrl = env.DATABASE_URL_MIGRATE_PREVIEW ?? env.DATABASE_URL_MIGRATE;
  if (!previewUrl) {
    throw new Error('Missing or invalid env var: DATABASE_URL_MIGRATE_PREVIEW');
  }
  return previewUrl;
}

function parseCliArgs(argv: string[]): { target: 'preview' | 'main'; dryRun: boolean } {
  let target: 'preview' | 'main' =
    process.env.GITHUB_REF === 'refs/heads/main' ? 'main' : 'preview';
  let dryRun = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--target') {
      const next = argv[i + 1];
      if (next !== 'preview' && next !== 'main') {
        throw new Error('Invalid --target value (expected preview or main)');
      }
      target = next;
      i += 1;
    } else if (arg?.startsWith('--target=')) {
      const val = arg.slice('--target='.length);
      if (val !== 'preview' && val !== 'main') {
        throw new Error('Invalid --target value (expected preview or main)');
      }
      target = val;
    }
  }

  return { target, dryRun };
}

async function main(): Promise<void> {
  const { target, dryRun } = parseCliArgs(process.argv.slice(2));
  const connectionString = resolveMigrationUrl(process.env as RawEnvMap, target);
  const migrationsDir = path.resolve(process.cwd(), 'db/migrations');

  if (typeof WebSocket !== 'undefined') {
    neonConfig.webSocketConstructor = WebSocket;
  }

  const client = new Client({ connectionString });
  await client.connect();
  try {
    console.log(`Running migrations (target=${target}, dryRun=${dryRun})`);
    const executor: MigrationExecutor = {
      query: async <TRow extends Record<string, unknown>>(sqlText: string, params?: unknown[]) => {
        const res = await client.query(sqlText, params);
        return { rows: res.rows as TRow[] };
      },
      exec: async (sqlText: string) => {
        await client.query(sqlText);
      },
    };
    await runMigrations(executor, migrationsDir, { dryRun });
  } finally {
    await client.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    const msg = err instanceof Error ? err.message : 'Migration failed';
    console.error(msg);
    process.exit(1);
  });
}
