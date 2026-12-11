import { env as cfEnv } from 'cloudflare:workers';
import { defineMiddleware } from 'astro:middleware';
import { validateWorkerEnv, type RawEnvMap } from './env';

export const onRequest = defineMiddleware(async (_context, next) => {
  const runtimeEnv = (cfEnv ?? process.env) as RawEnvMap;
  validateWorkerEnv(runtimeEnv, ['WORKER_ENV', 'ACCESS_MODE']);
  return next();
});
