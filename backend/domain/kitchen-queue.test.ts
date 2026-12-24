import { describe, expect, it } from "vitest";
import {
  buildKitchenDishBatches,
  calculateGuestQueueEta,
  type KitchenQueueItemInput,
} from "@/backend/domain/kitchen-queue";

describe("kitchen-queue deduplicated ETA & batching", () => {
  const t0 = new Date("2026-12-24T12:00:00.000Z");

  it("counts duplicate dishes across tables only once (single-container rule)", () => {
    const items: KitchenQueueItemInput[] = [
      {
        menuItemId: "dish-paneer",
        name: "Paneer Tikka Masala",
        qty: 1,
        prepTimeMinutes: 10,
        confirmedAt: t0,
        roundId: "r1",
        sessionId: "s1",
        tableNumber: 1,
      },
      {
        menuItemId: "dish-paneer",
        name: "Paneer Tikka Masala",
        qty: 2,
        prepTimeMinutes: 10,
        confirmedAt: new Date(t0.getTime() + 30_000),
        roundId: "r2",
        sessionId: "s2",
        tableNumber: 2,
      },
    ];

    const eta = calculateGuestQueueEta(items, "s2", new Date(t0.getTime() + 30_000));
    expect(eta.uniqueDishesCount).toBe(1);
    expect(eta.estimatedMinutes).toBe(10);
    expect(eta.batches[0]).toMatchObject({
      totalQty: 3,
      prepTimeMinutes: 10,
      remainingMinutes: 10,
      tableNumbers: [1, 2],
    });
  });

  it("adds prep time for distinct dishes in queue and subtracts elapsed time live", () => {
    const items: KitchenQueueItemInput[] = [
      {
        menuItemId: "dish-paneer",
        name: "Paneer Tikka Masala",
        qty: 1,
        prepTimeMinutes: 10,
        confirmedAt: t0,
        roundId: "r1",
        sessionId: "s1",
        tableNumber: 1,
      },
      {
        menuItemId: "dish-honey-potato",
        name: "Honey Chili Potato",
        qty: 1,
        prepTimeMinutes: 10,
        confirmedAt: t0,
        roundId: "r1",
        sessionId: "s1",
        tableNumber: 1,
      },
      {
        menuItemId: "dish-maggi",
        name: "Maggi",
        qty: 1,
        prepTimeMinutes: 5,
        confirmedAt: new Date(t0.getTime() + 4 * 60_000),
        roundId: "r3",
        sessionId: "s3",
        tableNumber: 3,
      },
    ];

    // At 12:04 (4 min elapsed on Table 1's dishes, 0 min elapsed on Maggi):
    // Paneer remaining = 6m, Honey Chili Potato remaining = 6m, Maggi = 5m -> total 17m
    const at4Min = calculateGuestQueueEta(
      items,
      "s3",
      new Date(t0.getTime() + 4 * 60_000),
    );
    expect(at4Min.uniqueDishesCount).toBe(3);
    expect(at4Min.aheadOrdersCount).toBe(1);
    expect(at4Min.estimatedMinutes).toBe(17);

    // At 12:08 (8 min elapsed on Table 1, 4 min elapsed on Maggi):
    // Paneer remaining = 2m, Honey Chili Potato remaining = 2m, Maggi = 1m -> total 5m
    const at8Min = calculateGuestQueueEta(
      items,
      "s3",
      new Date(t0.getTime() + 8 * 60_000),
    );
    expect(at8Min.estimatedMinutes).toBe(5);
  });

  it("ignores orders confirmed after the guest's latest round", () => {
    const items: KitchenQueueItemInput[] = [
      {
        menuItemId: "dish-maggi",
        name: "Maggi",
        qty: 1,
        prepTimeMinutes: 5,
        confirmedAt: t0,
        roundId: "r1",
        sessionId: "s1",
        tableNumber: 1,
      },
      {
        menuItemId: "dish-biryani",
        name: "Dum Biryani",
        qty: 1,
        prepTimeMinutes: 25,
        confirmedAt: new Date(t0.getTime() + 60_000),
        roundId: "r2",
        sessionId: "s2",
        tableNumber: 2,
      },
    ];

    const s1Eta = calculateGuestQueueEta(items, "s1", t0);
    expect(s1Eta.estimatedMinutes).toBe(5);
    expect(s1Eta.uniqueDishesCount).toBe(1);

    const batches = buildKitchenDishBatches(items, t0);
    expect(batches).toHaveLength(2);
  });

  it("returns null estimate when session has no confirmed kitchen rounds", () => {
    const res = calculateGuestQueueEta([], "s1", t0);
    expect(res.estimatedMinutes).toBeNull();
    expect(res.batches).toEqual([]);
  });
});
