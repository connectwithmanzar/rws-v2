import type { AdapterDeps } from './types';

export const DEFAULT_INGEST_USER_AGENT =
  'RemoteWorkSyndicate/2.0 (+https://rws.manzar298.workers.dev; contact=ops@remoteworksyndicate.org)';

export class AdapterHttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'AdapterHttpError';
    this.status = status;
  }
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryAfterMs(headerVal: string | null): number | null {
  if (!headerVal) return null;
  const seconds = Number(headerVal);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, 30_000);
  }
  const dateMs = Date.parse(headerVal);
  if (!Number.isNaN(dateMs)) {
    return Math.min(Math.max(0, dateMs - Date.now()), 30_000);
  }
  return null;
}

export interface FetchJsonOptions {
  deps?: AdapterDeps;
  maxRetries?: number;
  baseBackoffMs?: number;
  timeoutMs?: number;
}

export async function fetchJsonWithBackoff(
  url: string,
  options: FetchJsonOptions = {},
): Promise<unknown> {
  const fetchFn = options.deps?.fetchImpl ?? fetch;
  const sleep = options.deps?.sleep ?? defaultSleep;
  const userAgent = options.deps?.userAgent ?? DEFAULT_INGEST_USER_AGENT;
  const maxRetries = options.maxRetries ?? 3;
  const baseBackoffMs = options.baseBackoffMs ?? 800;
  const timeoutMs = options.timeoutMs ?? 15_000;

  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetchFn(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': userAgent,
        },
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (response.status === 429 || (response.status >= 500 && response.status <= 599)) {
        if (attempt === maxRetries) {
          throw new AdapterHttpError(
            response.status,
            `Upstream returned HTTP ${response.status} after ${maxRetries + 1} attempts`,
          );
        }
        const retryAfter = parseRetryAfterMs(response.headers.get('retry-after'));
        const delay = retryAfter ?? baseBackoffMs * Math.pow(2, attempt);
        await sleep(delay);
        continue;
      }

      if (!response.ok) {
        throw new AdapterHttpError(response.status, `Upstream returned HTTP ${response.status}`);
      }

      return (await response.json()) as unknown;
    } catch (err) {
      if (err instanceof AdapterHttpError) {
        if (err.status !== 429 && err.status < 500) {
          throw err;
        }
        lastError = err;
      } else {
        lastError = err instanceof Error ? err : new Error('Network request failed');
        if (attempt < maxRetries) {
          await sleep(baseBackoffMs * Math.pow(2, attempt));
          continue;
        }
      }
    }
  }

  throw lastError ?? new Error('Failed to fetch upstream JSON');
}
