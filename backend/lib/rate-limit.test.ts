import { beforeEach, describe, expect, it } from "vitest";
import {
  checkLockout,
  checkRateLimit,
  clearFailures,
  clearRateLimitBuckets,
  isSeededDemoPinBlocked,
  recordFailure,
} from "@/backend/lib/rate-limit";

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

  it("locks out per restaurant and IP after repeated failures and clears on success", () => {
    const key = "staff-login-fail:marigold-jaipur:10.0.0.1";
    const otherKey = "staff-login-fail:other-bistro:10.0.0.1";
    for (let i = 0; i < 5; i += 1) {
      recordFailure(key, 300_000, 1000 + i * 100);
    }
    expect(checkLockout(key, 5, 300_000, 2000).allowed).toBe(false);
    expect(checkLockout(otherKey, 5, 300_000, 2000).allowed).toBe(true);

    clearFailures(key);
    expect(checkLockout(key, 5, 300_000, 2000).allowed).toBe(true);
  });

  it("blocks seeded demo PINs outside development", () => {
    expect(isSeededDemoPinBlocked("marigold-jaipur", "1111", "development")).toBe(
      false,
    );
    expect(isSeededDemoPinBlocked("marigold-jaipur", "1111", "production")).toBe(
      true,
    );
    expect(isSeededDemoPinBlocked("custom-rest", "1111", "production")).toBe(
      false,
    );
  });
});
