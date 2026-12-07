/**
 * Simple sliding-window rate limiter for scans, order submits, and staff calls.
 */

interface Bucket {
  timestamps: number[];
}

const buckets = new Map<string, Bucket>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
  nowMs: number = Date.now(),
): RateLimitResult {
  const cutoff = nowMs - windowMs;
  const existing = buckets.get(key);
  const timestamps = existing
    ? existing.timestamps.filter((ts) => ts > cutoff)
    : [];

  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0] ?? nowMs;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + windowMs - nowMs) / 1000),
    );
    buckets.set(key, { timestamps });
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  timestamps.push(nowMs);
  buckets.set(key, { timestamps });
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - timestamps.length),
    retryAfterSeconds: 0,
  };
}

export function clearRateLimitBuckets(): void {
  buckets.clear();
}
