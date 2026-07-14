interface RateLimiterOptions {
  limit: number;
  windowMs: number;
}

interface BucketEntry {
  tokens: number;
  lastRefill: number;
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterMs: number;
}

export class RateLimiter {
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly buckets = new Map<string, BucketEntry>();

  constructor({ limit, windowMs }: RateLimiterOptions) {
    this.limit = limit;
    this.windowMs = windowMs;
  }

  check(key: string): RateLimitResult {
    this.evictStale();

    const now = Date.now();
    const entry = this.buckets.get(key);

    if (!entry) {
      this.buckets.set(key, { tokens: this.limit - 1, lastRefill: now });
      return { allowed: true, retryAfterMs: 0 };
    }

    const elapsed = now - entry.lastRefill;
    if (elapsed >= this.windowMs) {
      entry.tokens = this.limit - 1;
      entry.lastRefill = now;
      return { allowed: true, retryAfterMs: 0 };
    }

    if (entry.tokens > 0) {
      entry.tokens -= 1;
      return { allowed: true, retryAfterMs: 0 };
    }

    return { allowed: false, retryAfterMs: this.windowMs - elapsed };
  }

  private evictStale(): void {
    const cutoff = Date.now() - this.windowMs;
    for (const [key, entry] of this.buckets) {
      if (entry.lastRefill < cutoff) {
        this.buckets.delete(key);
      }
    }
  }
}

// In-memory state: does not survive restarts or span multiple instances.
// Rate limiting is best-effort; use an external store for strict enforcement.
const TRUSTED_PROXY_COUNT = Math.max(
  1,
  parseInt(process.env.TRUSTED_PROXY_COUNT ?? "1", 10) || 1
);

export function clientIp(request: Request): string {
  const xff = request.headers.get("x-forwarded-for");

  if (xff) {
    const hops = xff.split(",").map((s) => s.trim());
    const trustedIndex = hops.length - TRUSTED_PROXY_COUNT - 1;
    const ip = hops[Math.max(0, trustedIndex)];
    if (ip) return ip;
  }

  return request.headers.get("x-real-ip") ?? "unknown";
}
