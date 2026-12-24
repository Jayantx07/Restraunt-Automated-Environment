import { describe, expect, it } from "vitest";
import {
  calculateCartWithOffers,
  isOfferActive,
  type CartOfferItem,
  type Offer,
} from "@/backend/domain/offers";

const now = new Date("2026-12-07T13:00:00+05:30");
const yesterday = new Date("2026-12-06T00:00:00+05:30");
const tomorrow = new Date("2026-12-08T23:59:59+05:30");
const lastWeek = new Date("2026-11-30T00:00:00+05:30");

const sampleCart: CartOfferItem[] = [
  {
    lineId: "l1",
    menuItemId: "paneer-tikka",
    categoryId: "starters",
    name: "Paneer Tikka",
    unitPricePaise: 28000,
    addonsTotalPaise: 0,
    qty: 2,
  },
  {
    lineId: "l2",
    menuItemId: "masala-chaas",
    categoryId: "beverages",
    name: "Masala Chaas",
    unitPricePaise: 8000,
    addonsTotalPaise: 0,
    qty: 2,
  },
];

describe("isOfferActive", () => {
  it("respects active flag and date window", () => {
    const activeOffer: Offer = {
      id: "o1",
      name: "10% off beverages",
      type: "percent_off_item_or_category",
      active: true,
      startAt: yesterday,
      endAt: tomorrow,
      targetMenuItemId: null,
      targetCategoryId: "beverages",
      percentOff: 10,
    };

    expect(isOfferActive(activeOffer, now)).toBe(true);
    expect(isOfferActive({ ...activeOffer, active: false }, now)).toBe(false);
    expect(isOfferActive({ ...activeOffer, endAt: lastWeek }, now)).toBe(false);
  });
});

describe("calculateCartWithOffers", () => {
  it("applies percent_off_item_or_category accurately in integer paise", () => {
    const offers: Offer[] = [
      {
        id: "o1",
        name: "20% off Starters",
        type: "percent_off_item_or_category",
        active: true,
        startAt: yesterday,
        endAt: tomorrow,
        targetMenuItemId: null,
        targetCategoryId: "starters",
        percentOff: 20,
      },
    ];

    const summary = calculateCartWithOffers(sampleCart, offers, now);
    expect(summary.subtotalPaise).toBe(72000); // 56000 + 16000
    expect(summary.discountTotalPaise).toBe(11200); // 20% of 56000
    expect(summary.totalPaise).toBe(60800);
    expect(summary.appliedDiscounts).toHaveLength(1);
  });

  it("applies free_item_when_buy_x capped by free item quantity in cart", () => {
    const offers: Offer[] = [
      {
        id: "o2",
        name: "Buy 2 Paneer Tikka, Get 1 Masala Chaas Free",
        type: "free_item_when_buy_x",
        active: true,
        startAt: yesterday,
        endAt: tomorrow,
        triggerMenuItemId: "paneer-tikka",
        triggerCategoryId: null,
        buyQty: 2,
        freeMenuItemId: "masala-chaas",
        freeQty: 1,
      },
    ];

    const summary = calculateCartWithOffers(sampleCart, offers, now);
    expect(summary.subtotalPaise).toBe(72000);
    expect(summary.discountTotalPaise).toBe(8000);
    expect(summary.totalPaise).toBe(64000);
  });

  it("ignores expired or inactive offers and never returns negative total", () => {
    const offers: Offer[] = [
      {
        id: "o-expired",
        name: "Expired 50% off",
        type: "percent_off_item_or_category",
        active: true,
        startAt: lastWeek,
        endAt: yesterday,
        targetMenuItemId: "paneer-tikka",
        targetCategoryId: null,
        percentOff: 50,
      },
    ];

    const summary = calculateCartWithOffers(sampleCart, offers, now);
    expect(summary.discountTotalPaise).toBe(0);
    expect(summary.totalPaise).toBe(72000);
  });
});
