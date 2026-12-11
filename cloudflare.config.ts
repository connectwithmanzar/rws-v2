import { bindings, defineConfig } from '@cloudflare/config';

const workerEnv = process.env.WORKER_ENV === 'production' ? 'production' : 'preview';
const accessMode = process.env.ACCESS_MODE === 'access' ? 'access' : 'preview-mock';

export default defineConfig({
  worker: {
    name: 'rws',
    compatibilityDate: '2026-12-08',
    compatibilityFlags: ['nodejs_compat'],
    observability: {
      enabled: true,
    },
    env: {
      WORKER_ENV: bindings.text(workerEnv),
      ACCESS_MODE: bindings.text(accessMode),
      DISABLE_OUTBOUND_SENDS: bindings.text(process.env.DISABLE_OUTBOUND_SENDS ?? 'true'),
      TURNSTILE_KEYS_ARE_TEST: bindings.text(process.env.TURNSTILE_KEYS_ARE_TEST ?? 'true'),
      AUTO_APPROVE_ENABLED: bindings.text(process.env.AUTO_APPROVE_ENABLED ?? 'false'),
      CONSENT_TEXT_VERSION: bindings.text(process.env.CONSENT_TEXT_VERSION ?? '2026-12-v1'),
      PUBLIC_SITE_URL: bindings.text(process.env.PUBLIC_SITE_URL ?? 'https://rws.workers.dev'),
      PUBLIC_TURNSTILE_SITE_KEY: bindings.text(process.env.PUBLIC_TURNSTILE_SITE_KEY ?? ''),
      PUBLIC_TELEGRAM_URL: bindings.text(process.env.PUBLIC_TELEGRAM_URL ?? '#'),
      PUBLIC_WHATSAPP_URL: bindings.text(process.env.PUBLIC_WHATSAPP_URL ?? '#'),
      AI_MODEL: bindings.text(process.env.AI_MODEL ?? 'gemini-flash-lite-latest'),
      AI_DAILY_CAP: bindings.text(process.env.AI_DAILY_CAP ?? '400'),
      ...(process.env.CF_ACCESS_TEAM_DOMAIN
        ? { CF_ACCESS_TEAM_DOMAIN: bindings.text(process.env.CF_ACCESS_TEAM_DOMAIN) }
        : {}),
      ...(process.env.CF_ACCESS_AUD
        ? { CF_ACCESS_AUD: bindings.text(process.env.CF_ACCESS_AUD) }
        : {}),
    },
  },
});
