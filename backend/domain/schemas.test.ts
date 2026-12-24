import { describe, expect, it } from "vitest";
import {
  adminLoginSchema,
  adminMenuItemPatchSchema,
  adminOfferSchema,
  adminStaffCreateSchema,
  createMenuItemSchema,
  createRatingSchema,
  pinLoginSchema,
} from "@/backend/domain/schemas";

describe("domain zod schemas", () => {
  it("validates 4-digit waiter PIN", () => {
    expect(
      pinLoginSchema.safeParse({ restaurantSlug: "jaipur-cafe", pin: "1234" })
        .success,
    ).toBe(true);
    expect(
      pinLoginSchema.safeParse({ restaurantSlug: "jaipur-cafe", pin: "123" })
        .success,
    ).toBe(false);
    expect(
      pinLoginSchema.safeParse({ restaurantSlug: "jaipur-cafe", pin: "abcd" })
        .success,
    ).toBe(false);
  });

  it("requires veg boolean on menu items", () => {
    const valid = createMenuItemSchema.safeParse({
      categoryId: "550e8400-e29b-41d4-a716-446655440000",
      veg: true,
      nameEn: "Dal Baati Churma",
      nameHi: "दाल बाटी चूरमा",
      pricePaise: 32000,
    });
    expect(valid.success).toBe(true);

    const missingVeg = createMenuItemSchema.safeParse({
      categoryId: "550e8400-e29b-41d4-a716-446655440000",
      nameEn: "Dal Baati Churma",
      pricePaise: 32000,
    });
    expect(missingVeg.success).toBe(false);
  });

  it("validates rating stars between 1 and 5", () => {
    expect(createRatingSchema.safeParse({ stars: 5 }).success).toBe(true);
    expect(createRatingSchema.safeParse({ stars: 0 }).success).toBe(false);
    expect(createRatingSchema.safeParse({ stars: 6 }).success).toBe(false);
  });

  it("validates admin login, partial menu item patch, offers, and staff PIN", () => {
    expect(
      adminLoginSchema.safeParse({
        email: "admin@marigoldjaipur.in",
        password: "secret",
      }).success,
    ).toBe(true);
    expect(
      adminLoginSchema.safeParse({ email: "not-an-email", password: "secret" })
        .success,
    ).toBe(false);

    expect(
      adminMenuItemPatchSchema.safeParse({ available: false }).success,
    ).toBe(true);
    expect(
      adminMenuItemPatchSchema.safeParse({ pricePaise: 24000 }).success,
    ).toBe(true);

    expect(
      adminOfferSchema.safeParse({
        name: "Diwali Special",
        bannerText: "Happy Diwali!",
        type: "percent_off_item_or_category",
        startAt: "2026-11-01T00:00:00Z",
        endAt: "2026-11-07T23:59:59Z",
        targetCategoryId: "550e8400-e29b-41d4-a716-446655440000",
        percentOff: 15,
      }).success,
    ).toBe(true);

    expect(
      adminStaffCreateSchema.safeParse({ name: "Ramesh", pin: "5678" }).success,
    ).toBe(true);
    expect(
      adminStaffCreateSchema.safeParse({ name: "Ramesh", pin: "56" }).success,
    ).toBe(false);

    expect(
      adminMenuItemPatchSchema.safeParse({ prepTimeMinutes: 12 }).success,
    ).toBe(true);
    expect(
      adminMenuItemPatchSchema.safeParse({ prepTimeMinutes: 0 }).success,
    ).toBe(false);
  });
});
