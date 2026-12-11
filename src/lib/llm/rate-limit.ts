export interface RateLimiterDeps {
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  minSpacingMs?: number;
}

/**
 * Token bucket rate limiter tuned to Gemini Flash-Lite's 15 requests/minute free tier,
 * with optional smooth spacing between requests to avoid burst 429 throttling.
 */
export class TokenBucketRateLimiter {
  private tokens: number;
  private lastRefillMs: number;
  private lastGrantedMs: number | null = null;
  private readonly capacity: number;
  private readonly refillPerMs: number;
  private readonly minSpacingMs: number;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(requestsPerMinute = 15, deps: RateLimiterDeps = {}) {
    this.capacity = Math.max(1, requestsPerMinute);
    this.tokens = this.capacity;
    this.refillPerMs = this.capacity / 60_000;
    this.minSpacingMs = deps.minSpacingMs ?? 0;
    this.now = deps.now ?? (() => Date.now());
    this.sleep = deps.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.lastRefillMs = this.now();
  }

  private refill(): void {
    const current = this.now();
    const elapsed = Math.max(0, current - this.lastRefillMs);
    this.tokens = Math.min(this.capacity, this.tokens + elapsed * this.refillPerMs);
    this.lastRefillMs = current;
  }

  async acquire(): Promise<number> {
    let waitedMs = 0;
    while (true) {
      if (this.minSpacingMs > 0 && this.lastGrantedMs !== null) {
        const sinceLast = this.now() - this.lastGrantedMs;
        if (sinceLast < this.minSpacingMs) {
          const spacingWait = this.minSpacingMs - sinceLast;
          await this.sleep(spacingWait);
          waitedMs += spacingWait;
        }
      }

      this.refill();
      if (this.tokens >= 1) {
        this.tokens -= 1;
        this.lastGrantedMs = this.now();
        return waitedMs;
      }
      const needed = 1 - this.tokens;
      const waitMs = Math.max(10, Math.ceil(needed / this.refillPerMs));
      await this.sleep(waitMs);
      waitedMs += waitMs;
    }
  }
}
