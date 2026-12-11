import { PGlite } from '@electric-sql/pglite';
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import path from 'node:path';
import * as schema from '../../src/db/schema';
import { runMigrations, type MigrationExecutor } from '../../scripts/migrate';

export type TestPgliteDb = PgliteDatabase<typeof schema>;

export async function createMigratedTestDb(): Promise<{
  pg: PGlite;
  db: TestPgliteDb;
  executor: MigrationExecutor;
}> {
  const pg = new PGlite();
  const executor: MigrationExecutor = {
    query: async <TRow extends Record<string, unknown>>(sqlText: string, params?: unknown[]) => {
      const res = await pg.query<TRow>(sqlText, params);
      return { rows: res.rows };
    },
    exec: async (sqlText: string) => {
      await pg.exec(sqlText);
    },
  };

  const migrationsDir = path.resolve(process.cwd(), 'db/migrations');
  await runMigrations(executor, migrationsDir);

  await pg.exec(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rws_web') THEN
        CREATE ROLE rws_web LOGIN IN ROLE rws_public;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rws_worker_login') THEN
        CREATE ROLE rws_worker_login LOGIN IN ROLE rws_worker;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rws_admin_login') THEN
        CREATE ROLE rws_admin_login LOGIN IN ROLE rws_admin;
      END IF;
    END
    $$;
  `);

  const db = drizzle(pg, { schema });
  return { pg, db, executor };
}
