import { defineMiddleware } from 'astro:middleware';
import { validateWorkerEnv } from './env';
import { getRuntimeEnv } from './lib/runtime-env';

export const onRequest = defineMiddleware(async (_context, next) => {
  validateWorkerEnv(getRuntimeEnv(), ['WORKER_ENV', 'ACCESS_MODE']);
  return next();
});
