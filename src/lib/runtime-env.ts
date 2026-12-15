import { env as cfEnv } from 'cloudflare:workers';
import type { RawEnvMap } from '../env';

export function getRuntimeEnv(overrideEnv?: RawEnvMap): RawEnvMap {
  if (overrideEnv) return overrideEnv;
  const workerEnv = cfEnv as unknown as RawEnvMap | undefined;
  if (workerEnv && Object.keys(workerEnv).length > 0) {
    return workerEnv;
  }
  return process.env as RawEnvMap;
}
