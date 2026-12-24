import { describe, expect, it } from "vitest";
import {
  canCancelPendingRound,
  canGuestAccessArcade,
  canGuestEditCart,
  canGuestRequestBill,
  canGuestSubmitOrder,
  deriveTableStateBeforePending,
  deriveTableStatus,
  getAllowedNextStates,
  getGuestOrderStatus,
  requiresRemovalReason,
  transitionTableState,
} from "@/backend/domain/table-state";

describe("transitionTableState", () => {
  it("supports the full happy-path lifecycle", () => {
    expect(transitionTableState("empty", "scanned", "guest").ok).toBe(true);
    expect(transitionTableState("scanned", "seated", "waiter").ok).toBe(true);
    expect(transitionTableState("seated", "order_pending", "guest").ok).toBe(true);
    expect(transitionTableState("order_pending", "in_kitchen", "waiter").ok).toBe(true);
    expect(transitionTableState("in_kitchen", "served", "waiter").ok).toBe(true);
    expect(transitionTableState("served", "bill_requested", "guest").ok).toBe(true);
    expect(transitionTableState("bill_requested", "paid", "waiter").ok).toBe(true);
    expect(transitionTableState("paid", "empty", "waiter").ok).toBe(true);
  });

  it("blocks guest from confirming seats, kitchen orders, or payments", () => {
    expect(transitionTableState("scanned", "seated", "guest").ok).toBe(false);
    expect(transitionTableState("order_pending", "in_kitchen", "guest").ok).toBe(false);
    expect(transitionTableState("seated", "in_kitchen", "guest").ok).toBe(false);
    expect(transitionTableState("bill_requested", "paid", "guest").ok).toBe(false);
    expect(transitionTableState("paid", "empty", "guest").ok).toBe(false);
  });

  it("blocks guest from ordering while scanned (not yet seated)", () => {
    expect(transitionTableState("scanned", "order_pending", "guest").ok).toBe(false);
    expect(canGuestEditCart("scanned")).toBe(false);
    expect(canGuestSubmitOrder("scanned")).toBe(false);
  });

  it("allows system timeout only from scanned to empty", () => {
    expect(transitionTableState("scanned", "empty", "system").ok).toBe(true);
    expect(transitionTableState("seated", "empty", "system").ok).toBe(false);
  });

  it("allows second round from served by guest (order_pending) or waiter (in_kitchen)", () => {
    expect(transitionTableState("served", "order_pending", "guest").ok).toBe(true);
    expect(transitionTableState("served", "in_kitchen", "waiter").ok).toBe(true);
  });

  it("allows waiter/admin to mark paid directly from in_kitchen", () => {
    expect(transitionTableState("in_kitchen", "paid", "waiter").ok).toBe(true);
    expect(transitionTableState("in_kitchen", "paid", "admin").ok).toBe(true);
    expect(transitionTableState("in_kitchen", "paid", "guest").ok).toBe(false);
  });

  it("rejects no-op transitions and invalid jumps", () => {
    expect(transitionTableState("empty", "empty", "guest").ok).toBe(false);
    expect(transitionTableState("empty", "paid", "admin").ok).toBe(false);
  });

  it("lists allowed next states per actor", () => {
    expect(getAllowedNextStates("scanned", "guest")).toEqual([]);
    expect(getAllowedNextStates("scanned", "waiter")).toEqual(["empty", "seated"]);
  });

  it("supports cafe_direct auto-seating and direct-to-kitchen transitions for guests", () => {
    expect(
      transitionTableState("empty", "seated", "guest", {
        serviceMode: "cafe_direct",
      }).ok,
    ).toBe(true);
    expect(
      transitionTableState("seated", "in_kitchen", "guest", {
        serviceMode: "cafe_direct",
      }).ok,
    ).toBe(true);
    expect(
      transitionTableState("served", "in_kitchen", "guest", {
        serviceMode: "cafe_direct",
      }).ok,
    ).toBe(true);
    // Default waiter mode still blocks guest direct-to-kitchen
    expect(transitionTableState("seated", "in_kitchen", "guest").ok).toBe(false);
  });
});

describe("guest helpers & post-print removal rule", () => {
  it("maps guest status strictly to waiting_for_waiter / in_kitchen / served / null", () => {
    expect(getGuestOrderStatus("empty")).toBeNull();
    expect(getGuestOrderStatus("scanned")).toBeNull();
    expect(getGuestOrderStatus("seated")).toBeNull();
    expect(getGuestOrderStatus("order_pending")).toBe("waiting_for_waiter");
    expect(getGuestOrderStatus("in_kitchen")).toBe("in_kitchen");
    expect(getGuestOrderStatus("served")).toBe("served");
    expect(getGuestOrderStatus("bill_requested")).toBe("served");
  });

  it("checks bill request eligibility", () => {
    expect(canGuestRequestBill("seated")).toBe(false);
    expect(canGuestRequestBill("in_kitchen")).toBe(true);
    expect(canGuestRequestBill("served")).toBe(true);
  });

  it("allows Games Arcade during active table sessions and locks on empty, scanned, or paid", () => {
    expect(canGuestAccessArcade("empty")).toBe(false);
    expect(canGuestAccessArcade("scanned")).toBe(false);
    expect(canGuestAccessArcade("seated")).toBe(true);
    expect(canGuestAccessArcade("order_pending")).toBe(true);
    expect(canGuestAccessArcade("in_kitchen")).toBe(true);
    expect(canGuestAccessArcade("served")).toBe(true);
    expect(canGuestAccessArcade("bill_requested")).toBe(true);
    expect(canGuestAccessArcade("paid")).toBe(false);
  });

  it("requires removal reason only after round is confirmed/printed", () => {
    expect(requiresRemovalReason("draft")).toBe(false);
    expect(requiresRemovalReason("pending")).toBe(false);
    expect(requiresRemovalReason("confirmed")).toBe(true);
    expect(requiresRemovalReason("served")).toBe(true);
  });

  it("allows guest and waiter to cancel a pending round and restores prior state", () => {
    expect(canCancelPendingRound("pending", "guest")).toBe(true);
    expect(canCancelPendingRound("pending", "waiter")).toBe(true);
    expect(canCancelPendingRound("confirmed", "guest")).toBe(false);

    expect(transitionTableState("order_pending", "seated", "guest").ok).toBe(true);
    expect(transitionTableState("order_pending", "served", "waiter").ok).toBe(true);

    expect(deriveTableStateBeforePending([{ status: "draft" }])).toBe("seated");
    expect(deriveTableStateBeforePending([{ status: "confirmed" }])).toBe("in_kitchen");
    expect(deriveTableStateBeforePending([{ status: "served" }])).toBe("served");
  });

  it("allows ordering more while earlier round is in_kitchen", () => {
    expect(canGuestSubmitOrder("in_kitchen")).toBe(true);
    expect(transitionTableState("in_kitchen", "order_pending", "guest").ok).toBe(true);
    expect(transitionTableState("in_kitchen", "order_pending", "waiter").ok).toBe(true);
  });

  it("deriveTableStatus computes honest status and keeps bill_requested/paid as badges", () => {
    expect(deriveTableStatus({ state: "seated" }, [{ status: "draft" }])).toEqual({
      status: "none",
      guestStatus: null,
      isBillRequested: false,
      isPaid: false,
      hasUnservedRounds: false,
    });

    expect(
      deriveTableStatus({ state: "order_pending" }, [
        { status: "confirmed" },
        { status: "pending" },
      ]),
    ).toEqual({
      status: "waiting_for_waiter",
      guestStatus: "waiting_for_waiter",
      isBillRequested: false,
      isPaid: false,
      hasUnservedRounds: true,
    });

    // Bill requested while confirmed round is still in kitchen -> NEVER reports Served
    expect(
      deriveTableStatus({ state: "bill_requested" }, [
        { status: "served" },
        { status: "confirmed" },
      ]),
    ).toEqual({
      status: "in_kitchen",
      guestStatus: "in_kitchen",
      isBillRequested: true,
      isPaid: false,
      hasUnservedRounds: true,
    });

    // All active rounds served + paid badge
    expect(
      deriveTableStatus({ state: "paid" }, [
        { status: "served" },
        { status: "cancelled" },
      ]),
    ).toEqual({
      status: "served",
      guestStatus: "served",
      isBillRequested: false,
      isPaid: true,
      hasUnservedRounds: false,
    });
  });
});
