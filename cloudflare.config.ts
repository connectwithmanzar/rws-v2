import { bindings, defineConfig } from '@cloudflare/config';

export default defineConfig({
  worker: {
    name: 'rws',
    compatibilityDate: '2026-12-08',
    compatibilityFlags: ['nodejs_compat'],
    observability: {
      enabled: true,
    },
    env: {
      WORKER_ENV: bindings.text('preview'),
      ACCESS_MODE: bindings.text('preview-mock'),
      DISABLE_OUTBOUND_SENDS: bindings.text('true'),
      TURNSTILE_KEYS_ARE_TEST: bindings.text('true'),
      AUTO_APPROVE_ENABLED: bindings.text('false'),
      CONSENT_TEXT_VERSION: bindings.text('2026-12-v1'),
      PUBLIC_SITE_URL: bindings.text('https://rws.workers.dev'),
      PUBLIC_TURNSTILE_SITE_KEY: bindings.text(''),
      PUBLIC_TELEGRAM_URL: bindings.text('#'),
      PUBLIC_WHATSAPP_URL: bindings.text('#'),
      AI_MODEL: bindings.text('gemini-flash-lite-latest'),
      AI_DAILY_CAP: bindings.text('400'),
    },
  },
});
