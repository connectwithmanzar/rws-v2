import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './db/migrations',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL_MIGRATE_PREVIEW ?? process.env.DATABASE_URL_MIGRATE ?? '',
  },
  verbose: false,
  strict: true,
});
