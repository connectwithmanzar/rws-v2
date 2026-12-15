-- RWS v2 · 0004_migration_hashes.sql
-- Additive-only migration: stores the SHA-256 digest of each applied SQL migration file
-- so scripts/migrate.ts can back-fill existing hashes and refuse modified files.

BEGIN;

ALTER TABLE public.schema_migrations
  ADD COLUMN IF NOT EXISTS sha256 text;

INSERT INTO public.schema_migrations (version)
VALUES ('0004_migration_hashes')
ON CONFLICT (version) DO NOTHING;

COMMIT;
