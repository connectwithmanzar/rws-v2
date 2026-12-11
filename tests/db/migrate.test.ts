import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { afterEach, describe, expect, it } from 'vitest';
import { loadMigrationFiles, runMigrations, sha256Hex, type MigrationExecutor } from '../../scripts/migrate';

function makeExecutor(pg: PGlite): MigrationExecutor {
  return {
    query: async <TRow extends Record<string, unknown>>(sqlText: string, params?: unknown[]) => {
      const res = await pg.query<TRow>(sqlText, params);
      return { rows: res.rows };
    },
    exec: async (sqlText: string) => {
      await pg.exec(sqlText);
    },
  };
}

describe('scripts/migrate.ts', () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('skips 0001-0003 when already applied, applies 0004, backfills sha256, and stays idempotent', async () => {
    const pg = new PGlite();
    const executor = makeExecutor(pg);
    const migrationsDir = path.resolve(process.cwd(), 'db/migrations');

    // Simulate Neon's pre-0004 state where 0001-0003 are already applied without sha256 column
    for (const fname of ['0001_init.sql', '0002_seed_reference.sql', '0003_seed_referral_programs.sql']) {
      const sql = await fs.readFile(path.join(migrationsDir, fname), 'utf8');
      await pg.exec(sql);
    }

    const files = await loadMigrationFiles(migrationsDir);
    const expectedToApply = files
      .filter(
        (f) =>
          ![
            '0001_init.sql',
            '0002_seed_reference.sql',
            '0003_seed_referral_programs.sql',
          ].includes(f.filename),
      )
      .map((f) => f.filename);

    // Dry-run plans post-0003 migrations without altering schema_migrations
    const dryRes = await runMigrations(executor, migrationsDir, {
      dryRun: true,
      logger: () => undefined,
    });
    expect(dryRes.skipped).toEqual([
      '0001_init.sql',
      '0002_seed_reference.sql',
      '0003_seed_referral_programs.sql',
    ]);
    expect(dryRes.applied).toEqual(expectedToApply);
    expect(dryRes.backfilled).toEqual([]);

    // Real run skips 0001-0003, applies 0004+, and backfills NULL hashes
    const runRes = await runMigrations(executor, migrationsDir, {
      logger: () => undefined,
    });
    expect(runRes.skipped).toEqual([
      '0001_init.sql',
      '0002_seed_reference.sql',
      '0003_seed_referral_programs.sql',
    ]);
    expect(runRes.applied).toEqual(expectedToApply);
    expect(runRes.backfilled).toEqual([
      '0001_init.sql',
      '0002_seed_reference.sql',
      '0003_seed_referral_programs.sql',
    ]);

    const ledger = await pg.query<{ version: string; sha256: string | null }>(
      'SELECT version, sha256 FROM public.schema_migrations ORDER BY version',
    );
    expect(ledger.rows).toHaveLength(files.length);
    for (const file of files) {
      const row = ledger.rows.find((r) => r.version === file.version);
      expect(row?.sha256).toBe(file.sha256);
    }

    // Second run is a complete no-op
    const rerun = await runMigrations(executor, migrationsDir, {
      logger: () => undefined,
    });
    expect(rerun.applied).toEqual([]);
    expect(rerun.backfilled).toEqual([]);
    expect(rerun.skipped).toEqual(files.map((f) => f.filename));

    await pg.close();
  });

  it('refuses to run if a previously applied migration file hash changes', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'rws-mig-'));
    tempDirs.push(tmpDir);
    const realMigrationsDir = path.resolve(process.cwd(), 'db/migrations');
    for (const fname of await fs.readdir(realMigrationsDir)) {
      await fs.copyFile(path.join(realMigrationsDir, fname), path.join(tmpDir, fname));
    }

    const pg = new PGlite();
    const executor = makeExecutor(pg);
    await runMigrations(executor, tmpDir, { logger: () => undefined });

    // Tamper with 0004
    const p0004 = path.join(tmpDir, '0004_migration_hashes.sql');
    const orig = await fs.readFile(p0004, 'utf8');
    await fs.writeFile(p0004, `${orig}\n-- edited after apply\n`, 'utf8');
    expect(sha256Hex(orig)).not.toBe(sha256Hex(await fs.readFile(p0004, 'utf8')));

    await expect(
      runMigrations(executor, tmpDir, { logger: () => undefined }),
    ).rejects.toThrow(/Migration hash mismatch for 0004_migration_hashes/);

    await pg.close();
  });
});
