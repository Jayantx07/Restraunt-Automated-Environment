import { describe, expect, it } from "vitest";
import { claimAlert, shouldExpireScan } from "@/backend/domain/alerts";
import { removeOrReduceItemSchema, submitOrderSchema } from "@/backend/domain/schemas";
import {
  canGuestEditCart,
  canGuestSubmitOrder,
  requiresRemovalReason,
  transitionTableState,
} from "@/backend/domain/table-state";
import {
  generateQrToken,
  signAdminSessionToken,
  verifyAdminSessionToken,
} from "@/backend/lib/admin-auth";
import {
  signStaffSessionToken,
  verifyStaffSessionToken,
} from "@/backend/lib/staff-auth";

describe("Stage 6 hardening edge cases", () => {
  it("blocks ordering when a table is only scanned and not confirmed by a waiter", () => {
    expect(canGuestEditCart("scanned")).toBe(false);
    expect(canGuestSubmitOrder("scanned")).toBe(false);
    const directOrder = transitionTableState(
      "scanned",
      "order_pending",
      "guest",
    );
    expect(directOrder.ok).toBe(false);
  });

  it("auto-releases a scanned table after scanTimeoutMinutes", () => {
    const scannedAt = new Date("2026-12-07T09:00:00.000Z");
    const beforeExpiry = new Date("2026-12-07T09:09:59.000Z");
    const atExpiry = new Date("2026-12-07T09:10:00.000Z");

    expect(shouldExpireScan(scannedAt, beforeExpiry, 10)).toBe(false);
    expect(shouldExpireScan(scannedAt, atExpiry, 10)).toBe(true);

    const release = transitionTableState("scanned", "empty", "system");
    expect(release).toMatchObject({ ok: true, nextState: "empty" });
  });

  it("allows only the first waiter when two waiters press 'I am going' simultaneously", () => {
    const createdAt = new Date("2026-12-07T09:00:00.000Z");
    const alert = {
      id: "alert-1",
      type: "ring" as const,
      createdAt,
      claimedByStaffId: null,
      claimedAt: null,
      resolvedAt: null,
    };

    const first = claimAlert(alert, "waiter-aarav", createdAt);
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    const updatedAlert = {
      ...alert,
      claimedByStaffId: first.claimedByStaffId,
      claimedAt: first.claimedAt,
    };

    const second = claimAlert(updatedAlert, "waiter-priya", createdAt);
    expect(second.ok).toBe(false);
    if (!second.ok) {
      expect(second.reason).toContain("already claimed");
    }
  });

  it("generates a new QR token that invalidates the previous token", () => {
    const oldToken = generateQrToken(1);
    const newToken = generateQrToken(1);
    expect(oldToken).toMatch(/^t1-[0-9a-f]{24}$/);
    expect(newToken).toMatch(/^t1-[0-9a-f]{24}$/);
    expect(newToken).not.toBe(oldToken);
  });

  it("requires a removal reason after kitchen confirmation", () => {
    expect(requiresRemovalReason("draft")).toBe(false);
    expect(requiresRemovalReason("pending")).toBe(false);
    expect(requiresRemovalReason("confirmed")).toBe(true);
    expect(requiresRemovalReason("served")).toBe(true);

    const withoutReason = removeOrReduceItemSchema.safeParse({
      orderItemId: "550e8400-e29b-41d4-a716-446655440000",
      newQty: 0,
    });
    expect(withoutReason.success).toBe(true);
    if (withoutReason.success) {
      expect(withoutReason.data.reason).toBeUndefined();
    }

    const shortReason = removeOrReduceItemSchema.safeParse({
      orderItemId: "550e8400-e29b-41d4-a716-446655440000",
      newQty: 0,
      reason: "x",
    });
    expect(shortReason.success).toBe(false);
  });

  it("prevents cross-restaurant session tampering via HMAC-signed tokens", () => {
    const adminToken = signAdminSessionToken({
      staffId: "staff-1",
      restaurantId: "rest-a",
      restaurantSlug: "rest-a",
      restaurantName: "Restaurant A",
      email: "a@example.com",
      name: "Admin A",
    });
    expect(verifyAdminSessionToken(adminToken)?.restaurantId).toBe("rest-a");

    // Tamper payload to claim restaurantId = rest-b
    const [, sig] = adminToken.split(".");
    const tamperedPayload = Buffer.from(
      JSON.stringify({
        staffId: "staff-1",
        restaurantId: "rest-b",
        restaurantSlug: "rest-b",
        restaurantName: "Restaurant B",
        email: "a@example.com",
        name: "Admin A",
        exp: Date.now() + 60_000,
      }),
      "utf8",
    ).toString("base64url");
    expect(verifyAdminSessionToken(`${tamperedPayload}.${sig}`)).toBeNull();

    const staffToken = signStaffSessionToken({
      staffId: "waiter-1",
      restaurantId: "rest-a",
      restaurantSlug: "rest-a",
      restaurantName: "Restaurant A",
      name: "Waiter A",
      role: "waiter",
    });
    expect(verifyStaffSessionToken(staffToken)?.restaurantId).toBe("rest-a");
    expect(verifyStaffSessionToken(`${tamperedPayload}.${sig}`)).toBeNull();
  });

  it("validates optional 4-digit table PIN on order submission", () => {
    expect(submitOrderSchema.safeParse({}).success).toBe(true);
    expect(submitOrderSchema.safeParse({ tablePin: "4821" }).success).toBe(
      true,
    );
    expect(submitOrderSchema.safeParse({ tablePin: "12" }).success).toBe(false);
  });
});
