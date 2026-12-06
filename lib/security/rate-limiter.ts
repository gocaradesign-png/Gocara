export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetTime: number;
  retryAfterSeconds: number;
}

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
}

interface ClientBucket {
  tokens: number[];
}

export class RateLimiter {
  private readonly windowMs: number;
  private readonly maxRequests: number;
  private readonly buckets = new Map<string, ClientBucket>();
  private lastCleanup = Date.now();

  constructor(options: RateLimiterOptions) {
    this.windowMs = Math.max(1000, options.windowMs);
    this.maxRequests = Math.max(1, options.maxRequests);
  }

  get limit(): number {
    return this.maxRequests;
  }

  private cleanup(now: number): void {
    if (now - this.lastCleanup < this.windowMs) return;
    this.lastCleanup = now;
    const threshold = now - this.windowMs;
    for (const [key, bucket] of this.buckets.entries()) {
      bucket.tokens = bucket.tokens.filter((t) => t > threshold);
      if (bucket.tokens.length === 0) {
        this.buckets.delete(key);
      }
    }
  }

  check(key: string): RateLimitResult {
    const now = Date.now();
    this.cleanup(now);
    const threshold = now - this.windowMs;
    const bucket = this.buckets.get(key);
    const activeTokens = bucket ? bucket.tokens.filter((t) => t > threshold) : [];

    const effectiveLimit = process.env.NODE_ENV === "test" && !process.env.TEST_RATE_LIMIT_STRICT
      ? Math.max(this.maxRequests, 1000)
      : this.maxRequests;

    const allowed = activeTokens.length < effectiveLimit;
    const remaining = Math.max(0, effectiveLimit - activeTokens.length);
    const oldest = activeTokens[0] ?? now;
    const resetTime = oldest + this.windowMs;
    const retryAfterSeconds = allowed ? 0 : Math.max(1, Math.ceil((resetTime - now) / 1000));

    return {
      allowed,
      limit: effectiveLimit,
      remaining,
      resetTime,
      retryAfterSeconds,
    };
  }

  consume(key: string): RateLimitResult {
    const now = Date.now();
    this.cleanup(now);
    const threshold = now - this.windowMs;
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { tokens: [] };
      this.buckets.set(key, bucket);
    }
    bucket.tokens = bucket.tokens.filter((t) => t > threshold);

    const effectiveLimit = process.env.NODE_ENV === "test" && !process.env.TEST_RATE_LIMIT_STRICT
      ? Math.max(this.maxRequests, 1000)
      : this.maxRequests;

    if (bucket.tokens.length >= effectiveLimit) {
      const oldest = bucket.tokens[0] ?? now;
      const resetTime = oldest + this.windowMs;
      const retryAfterSeconds = Math.max(1, Math.ceil((resetTime - now) / 1000));
      return {
        allowed: false,
        limit: effectiveLimit,
        remaining: 0,
        resetTime,
        retryAfterSeconds,
      };
    }

    bucket.tokens.push(now);
    const remaining = Math.max(0, effectiveLimit - bucket.tokens.length);
    const resetTime = (bucket.tokens[0] ?? now) + this.windowMs;

    return {
      allowed: true,
      limit: effectiveLimit,
      remaining,
      resetTime,
      retryAfterSeconds: 0,
    };
  }

  reset(): void {
    this.buckets.clear();
  }
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip");
  if (realIp && realIp.trim()) return realIp.trim();
  return "127.0.0.1";
}

// 20 requests per minute for UX Audits
export const auditRateLimiter = new RateLimiter({
  windowMs: 60_000,
  maxRequests: 20,
});

// 15 requests per minute for website screenshot captures
export const captureRateLimiter = new RateLimiter({
  windowMs: 60_000,
  maxRequests: 15,
});
