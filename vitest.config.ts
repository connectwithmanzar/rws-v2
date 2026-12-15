import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
      'cloudflare:workers': path.resolve(import.meta.dirname, 'tests/mocks/cloudflare-workers.ts'),
      'astro:middleware': path.resolve(import.meta.dirname, 'tests/mocks/astro-middleware.ts'),
    },
  },
  test: {
    environment: 'node',
    include: [
      'tests/unit/**/*.test.ts',
      'tests/db/**/*.test.ts',
      'tests/ingest/**/*.test.ts',
      'tests/vet/**/*.test.ts',
      'tests/llm/**/*.test.ts',
      'tests/admin/**/*.test.ts',
    ],
    coverage: {
      provider: 'v8',
      include: ['src/lib/**/*.ts', 'src/pages/api/**/*.ts', 'scripts/**/*.ts'],
    },
  },
});
