import { describe, expect, it } from "vitest";
import {
  canGuestEditCart,
  canGuestRequestBill,
  canGuestSubmitOrder,
  getAllowedNextStates,
  getGuestOrderStatus,
  requiresRemovalReason,
  transitionTableState,
} from "@/domain/table-state";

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

  it("rejects no-op transitions and invalid jumps", () => {
    expect(transitionTableState("empty", "empty", "guest").ok).toBe(false);
    expect(transitionTableState("empty", "paid", "admin").ok).toBe(false);
  });

  it("lists allowed next states per actor", () => {
    expect(getAllowedNextStates("scanned", "guest")).toEqual([]);
    expect(getAllowedNextStates("scanned", "waiter")).toEqual(["empty", "seated"]);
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

  it("requires removal reason only after round is confirmed/printed", () => {
    expect(requiresRemovalReason("draft")).toBe(false);
    expect(requiresRemovalReason("pending")).toBe(false);
    expect(requiresRemovalReason("confirmed")).toBe(true);
    expect(requiresRemovalReason("served")).toBe(true);
  });
});
