import { RateLimiter } from "@/src/lib/rate-limiter";

const ONE_MINUTE_MS = 60_000;

export const closeAllLimiter = new RateLimiter({ limit: 5, windowMs: ONE_MINUTE_MS });
export const rebalanceLimiter = new RateLimiter({ limit: 5, windowMs: ONE_MINUTE_MS });
export const positionCloseLimiter = new RateLimiter({ limit: 5, windowMs: ONE_MINUTE_MS });
export const startLimiter = new RateLimiter({ limit: 10, windowMs: ONE_MINUTE_MS });
export const stopLimiter = new RateLimiter({ limit: 10, windowMs: ONE_MINUTE_MS });
export const restartLimiter = new RateLimiter({ limit: 10, windowMs: ONE_MINUTE_MS });
