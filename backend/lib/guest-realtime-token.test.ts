import { describe, expect, it } from "vitest";
import {
  mintGuestRealtimeToken,
  verifyGuestRealtimeToken,
} from "@/backend/lib/guest-realtime-token";

describe("guest realtime token isolation", () => {
  it("accepts a valid token for the matching restaurant and table session", () => {
    const now = 1_700_000_000_000;
    const token = mintGuestRealtimeToken({
      restaurantId: "rest-1",
      sessionId: "sess-table-1",
      ttlSeconds: 300,
      nowMs: now,
    });

    const res = verifyGuestRealtimeToken(
      token,
      { restaurantId: "rest-1", sessionId: "sess-table-1" },
      now + 10_000,
    );
    expect(res.ok).toBe(true);
  });

  it("rejects a Table 1 token when used for Table 2 or another restaurant", () => {
    const now = 1_700_000_000_000;
    const table1Token = mintGuestRealtimeToken({
      restaurantId: "rest-1",
      sessionId: "sess-table-1",
      ttlSeconds: 300,
      nowMs: now,
    });

    const table2Attempt = verifyGuestRealtimeToken(
      table1Token,
      { restaurantId: "rest-1", sessionId: "sess-table-2" },
      now + 1_000,
    );
    expect(table2Attempt.ok).toBe(false);

    const otherRestaurantAttempt = verifyGuestRealtimeToken(
      table1Token,
      { restaurantId: "rest-2", sessionId: "sess-table-1" },
      now + 1_000,
    );
    expect(otherRestaurantAttempt.ok).toBe(false);
  });

  it("rejects expired or tampered tokens", () => {
    const now = 1_700_000_000_000;
    const token = mintGuestRealtimeToken({
      restaurantId: "rest-1",
      sessionId: "sess-table-1",
      ttlSeconds: 60,
      nowMs: now,
    });

    expect(
      verifyGuestRealtimeToken(
        token,
        { restaurantId: "rest-1", sessionId: "sess-table-1" },
        now + 61_000,
      ).ok,
    ).toBe(false);

    expect(
      verifyGuestRealtimeToken(
        `${token}tampered`,
        { restaurantId: "rest-1", sessionId: "sess-table-1" },
        now + 1_000,
      ).ok,
    ).toBe(false);
  });
});
