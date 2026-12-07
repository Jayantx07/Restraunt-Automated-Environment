import { beforeEach, describe, expect, it } from "vitest";
import { checkRateLimit, clearRateLimitBuckets } from "@/lib/rate-limit";

describe("checkRateLimit", () => {
  beforeEach(() => {
    clearRateLimitBuckets();
  });

  it("allows requests within limit and blocks once exceeded", () => {
    const key = "scan:t1:127.0.0.1";
    expect(checkRateLimit(key, 2, 60_000, 1000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 60_000, 2000).allowed).toBe(true);
    const blocked = checkRateLimit(key, 2, 60_000, 3000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("resets after the sliding window expires", () => {
    const key = "call:t1:127.0.0.1";
    expect(checkRateLimit(key, 1, 10_000, 1000).allowed).toBe(true);
    expect(checkRateLimit(key, 1, 10_000, 5000).allowed).toBe(false);
    expect(checkRateLimit(key, 1, 10_000, 12_000).allowed).toBe(true);
  });
});
