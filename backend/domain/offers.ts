import { assertValidPaise, calculateLineTotalPaise } from "@/backend/domain/money";

export type OfferType = "free_item_when_buy_x" | "percent_off_item_or_category";

export interface FreeItemOffer {
  id: string;
  name: string;
  type: "free_item_when_buy_x";
  active: boolean;
  startAt: Date;
  endAt: Date;
  /** Menu item that must be bought (or null if triggerCategoryId is used) */
  triggerMenuItemId: string | null;
  triggerCategoryId: string | null;
  buyQty: number;
  freeMenuItemId: string;
  freeQty: number;
}

export interface PercentOffOffer {
  id: string;
  name: string;
  type: "percent_off_item_or_category";
  active: boolean;
  startAt: Date;
  endAt: Date;
  targetMenuItemId: string | null;
  targetCategoryId: string | null;
  /** Integer 1..100 */
  percentOff: number;
}

export type Offer = FreeItemOffer | PercentOffOffer;

export interface CartOfferItem {
  lineId: string;
  menuItemId: string;
  categoryId: string;
  name: string;
  unitPricePaise: number;
  addonsTotalPaise: number;
  qty: number;
}

export interface AppliedDiscount {
  offerId: string;
  offerName: string;
  discountPaise: number;
  description: string;
}

export interface CartPricingSummary {
  subtotalPaise: number;
  discountTotalPaise: number;
  totalPaise: number;
  appliedDiscounts: AppliedDiscount[];
}

export function isOfferActive(offer: Offer, now: Date): boolean {
  if (!offer.active) {
    return false;
  }
  const nowMs = now.getTime();
  return nowMs >= offer.startAt.getTime() && nowMs <= offer.endAt.getTime();
}

function matchesItemOrCategory(
  item: CartOfferItem,
  menuItemId: string | null,
  categoryId: string | null,
): boolean {
  if (menuItemId !== null && item.menuItemId === menuItemId) {
    return true;
  }
  if (categoryId !== null && item.categoryId === categoryId) {
    return true;
  }
  return false;
}

/**
 * Pure v1 offer calculation used by both guest and staff carts.
 * Supports only:
 * 1. 'free_item_when_buy_x'
 * 2. 'percent_off_item_or_category'
 */
export function calculateCartWithOffers(
  items: readonly CartOfferItem[],
  offers: readonly Offer[],
  now: Date = new Date(),
): CartPricingSummary {
  let subtotalPaise = 0;
  for (const item of items) {
    subtotalPaise += calculateLineTotalPaise(
      item.unitPricePaise,
      item.addonsTotalPaise,
      item.qty,
    );
  }

  if (items.length === 0 || subtotalPaise === 0) {
    return {
      subtotalPaise: 0,
      discountTotalPaise: 0,
      totalPaise: 0,
      appliedDiscounts: [],
    };
  }

  const activeOffers = offers.filter((offer) => isOfferActive(offer, now));
  const appliedDiscounts: AppliedDiscount[] = [];
  let runningDiscountPaise = 0;

  // Track free units already discounted per lineId so offers don't double-discount the same free unit.
  const discountedFreeUnitsByLine = new Map<string, number>();

  for (const offer of activeOffers) {
    if (offer.type === "free_item_when_buy_x") {
      if (offer.buyQty <= 0 || offer.freeQty <= 0) {
        continue;
      }

      const qualifyingQty = items.reduce((sum, item) => {
        if (
          matchesItemOrCategory(
            item,
            offer.triggerMenuItemId,
            offer.triggerCategoryId,
          )
        ) {
          return sum + item.qty;
        }
        return sum;
      }, 0);

      const eligibleFreeUnits =
        Math.floor(qualifyingQty / offer.buyQty) * offer.freeQty;
      if (eligibleFreeUnits <= 0) {
        continue;
      }

      let remainingFreeToApply = eligibleFreeUnits;
      let offerDiscountPaise = 0;

      for (const item of items) {
        if (item.menuItemId !== offer.freeMenuItemId || remainingFreeToApply <= 0) {
          continue;
        }
        const alreadyFree = discountedFreeUnitsByLine.get(item.lineId) ?? 0;
        const availableUnits = Math.max(0, item.qty - alreadyFree);
        const unitsToDiscount = Math.min(availableUnits, remainingFreeToApply);
        if (unitsToDiscount > 0) {
          offerDiscountPaise += item.unitPricePaise * unitsToDiscount;
          discountedFreeUnitsByLine.set(item.lineId, alreadyFree + unitsToDiscount);
          remainingFreeToApply -= unitsToDiscount;
        }
      }

      if (offerDiscountPaise > 0) {
        assertValidPaise(offerDiscountPaise, "offerDiscountPaise");
        runningDiscountPaise += offerDiscountPaise;
        appliedDiscounts.push({
          offerId: offer.id,
          offerName: offer.name,
          discountPaise: offerDiscountPaise,
          description: `Free item offer (${offer.name})`,
        });
      }
    } else if (offer.type === "percent_off_item_or_category") {
      if (offer.percentOff <= 0 || offer.percentOff > 100) {
        continue;
      }

      let offerDiscountPaise = 0;
      for (const item of items) {
        if (
          !matchesItemOrCategory(
            item,
            offer.targetMenuItemId,
            offer.targetCategoryId,
          )
        ) {
          continue;
        }
        const alreadyFree = discountedFreeUnitsByLine.get(item.lineId) ?? 0;
        const paidQty = Math.max(0, item.qty - alreadyFree);
        if (paidQty === 0) {
          continue;
        }
        const eligibleLinePaise = calculateLineTotalPaise(
          item.unitPricePaise,
          item.addonsTotalPaise,
          paidQty,
        );
        offerDiscountPaise += Math.round(
          (eligibleLinePaise * offer.percentOff) / 100,
        );
      }

      if (offerDiscountPaise > 0) {
        assertValidPaise(offerDiscountPaise, "offerDiscountPaise");
        runningDiscountPaise += offerDiscountPaise;
        appliedDiscounts.push({
          offerId: offer.id,
          offerName: offer.name,
          discountPaise: offerDiscountPaise,
          description: `${offer.percentOff}% off (${offer.name})`,
        });
      }
    }
  }

  const cappedDiscountPaise = Math.min(runningDiscountPaise, subtotalPaise);
  const totalPaise = subtotalPaise - cappedDiscountPaise;

  return {
    subtotalPaise,
    discountTotalPaise: cappedDiscountPaise,
    totalPaise,
    appliedDiscounts,
  };
}
