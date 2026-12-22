import { defineConfig, devices } from '@playwright/test';
import fs from 'node:fs';

const systemChrome = '/usr/local/bin/google-chrome';
const useSystemChrome =
  process.env.PLAYWRIGHT_USE_BUNDLED !== 'true' && !process.env.CI && fs.existsSync(systemChrome);

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://127.0.0.1:4321',
    trace: 'on-first-retry',
    ...(useSystemChrome
      ? {
          launchOptions: {
            executablePath: systemChrome,
            args: ['--no-sandbox', '--disable-dev-shm-usage'],
          },
        }
      : {}),
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: 'pnpm preview --host 127.0.0.1 --port 4321',
    url: 'http://127.0.0.1:4321',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    env: {
      ...(process.env as Record<string, string>),
      PUBLIC_SITE_URL: process.env.PUBLIC_SITE_URL ?? 'https://rws.workers.dev',
      WORKER_ENV: process.env.WORKER_ENV ?? 'preview',
      ACCESS_MODE: process.env.ACCESS_MODE ?? 'preview-mock',
    },
  },
});
