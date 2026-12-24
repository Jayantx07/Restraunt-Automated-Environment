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

export function checkLockout(
  key: string,
  maxFailures: number,
  windowMs: number,
  nowMs: number = Date.now(),
): RateLimitResult {
  const cutoff = nowMs - windowMs;
  const existing = buckets.get(key);
  const timestamps = existing
    ? existing.timestamps.filter((ts) => ts > cutoff)
    : [];

  if (timestamps.length >= maxFailures) {
    const oldest = timestamps[0] ?? nowMs;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + windowMs - nowMs) / 1000),
    );
    buckets.set(key, { timestamps });
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  return {
    allowed: true,
    remaining: Math.max(0, maxFailures - timestamps.length),
    retryAfterSeconds: 0,
  };
}

export function recordFailure(
  key: string,
  windowMs: number,
  nowMs: number = Date.now(),
): void {
  const cutoff = nowMs - windowMs;
  const existing = buckets.get(key);
  const timestamps = existing
    ? existing.timestamps.filter((ts) => ts > cutoff)
    : [];
  timestamps.push(nowMs);
  buckets.set(key, { timestamps });
}

export function clearFailures(key: string): void {
  buckets.delete(key);
}

const DEMO_RESTAURANT_SLUG = "marigold-jaipur";
const DEMO_PINS = new Set(["1111", "2222", "3333", "4444"]);

/**
 * Seeded demo PINs work only in development.
 */
export function isSeededDemoPinBlocked(
  restaurantSlug: string,
  pin: string,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): boolean {
  if (nodeEnv === "development" || nodeEnv === "test") {
    return false;
  }
  return (
    restaurantSlug.trim().toLowerCase() === DEMO_RESTAURANT_SLUG &&
    DEMO_PINS.has(pin.trim())
  );
}
