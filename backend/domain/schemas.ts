import { z } from "zod";
import { ALERT_TYPES } from "@/backend/domain/alerts";
import { ARCADE_GAME_SLUGS } from "@/backend/domain/arcade";

export const pinLoginSchema = z.object({
  restaurantSlug: z.string().trim().min(1).max(80),
  pin: z.string().regex(/^\d{4}$/, "PIN must be exactly 4 digits"),
});

export const addCartItemSchema = z.object({
  menuItemId: z.string().uuid(),
  qty: z.number().int().min(1).max(20),
  variant: z.string().trim().min(1).max(40).nullable().optional(),
  addonOptionIds: z.array(z.string().uuid()).max(10).default([]),
  quickRequests: z.array(z.string().trim().min(1).max(40)).max(6).default([]),
  notes: z.string().trim().max(200).nullable().optional(),
  guestName: z.string().trim().max(40).nullable().optional(),
});

export const removeOrReduceItemSchema = z.object({
  orderItemId: z.string().uuid(),
  newQty: z.number().int().min(0).max(20),
  reason: z.string().trim().min(2).max(200).optional(),
});

export const createMenuItemSchema = z.object({
  categoryId: z.string().uuid(),
  /** Hard Rule 9: Veg / non-veg is a required field on every dish. */
  veg: z.boolean(),
  nameEn: z.string().trim().min(1).max(120),
  nameHi: z.string().trim().min(1).max(120).nullable().optional(),
  description: z.string().trim().max(400).nullable().optional(),
  photoUrl: z.string().url().nullable().optional(),
  pricePaise: z.number().int().min(0).max(10_000_000),
  tags: z.array(z.string().trim().min(1).max(30)).max(8).default([]),
  spiceLevel: z.enum(["mild", "medium", "spicy"]).nullable().optional(),
  serves: z.number().int().min(1).max(12).nullable().optional(),
  prepTimeMinutes: z.number().int().min(1).max(180).default(10),
  available: z.boolean().default(true),
});

export const createRatingSchema = z.object({
  stars: z.number().int().min(1).max(5),
  comment: z.string().trim().max(500).nullable().optional(),
});

export const createAlertSchema = z.object({
  type: z.enum(ALERT_TYPES),
});

const photoOrLogoUrlSchema = z
  .string()
  .trim()
  .max(2_000_000)
  .refine(
    (val) =>
      val.startsWith("https://") ||
      val.startsWith("http://") ||
      val.startsWith("/") ||
      val.startsWith("data:image/"),
    "Must be a valid http(s) URL, relative path, or image data URL",
  );

export const adminLoginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required").max(200),
});

export const restaurantSetupSchema = z.object({
  restaurantName: z.string().trim().min(2, "Restaurant name is required").max(100),
  restaurantSlug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      "Restaurant code must use lowercase letters, numbers, and hyphens only",
    )
    .min(2)
    .max(60),
  city: z.string().trim().max(80).optional().default(""),
  adminName: z.string().trim().min(2, "Admin name is required").max(80),
  adminEmail: z.string().trim().email("Enter a valid admin email"),
  adminPassword: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(200),
});

export const adminCategorySchema = z.object({
  nameEn: z.string().trim().min(1).max(80),
  nameHi: z.string().trim().max(80).nullable().optional(),
  sortOrder: z.number().int().min(0).max(1000).default(0),
  active: z.boolean().default(true),
});

export const dishVariantSchema = z.object({
  name_en: z.string().trim().min(1).max(60),
  name_hi: z.string().trim().max(60).nullable().optional(),
  price_paise: z.number().int().min(0).max(10_000_000),
});

export const adminMenuItemSchema = z.object({
  categoryId: z.string().uuid(),
  veg: z.boolean(),
  nameEn: z.string().trim().min(1).max(120),
  nameHi: z.string().trim().max(120).nullable().optional(),
  subtitleEn: z.string().trim().max(200).nullable().optional(),
  subtitleHi: z.string().trim().max(200).nullable().optional(),
  description: z.string().trim().max(500).nullable().optional(),
  photoUrl: photoOrLogoUrlSchema.nullable().optional(),
  pricePaise: z.number().int().min(0).max(10_000_000),
  tags: z.array(z.string().trim().min(1).max(30)).max(8).default([]),
  spiceLevel: z.enum(["mild", "medium", "spicy"]).nullable().optional(),
  serves: z.number().int().min(1).max(12).nullable().optional(),
  isSignature: z.boolean().default(false),
  variants: z.array(dishVariantSchema).max(6).default([]),
  prepTimeMinutes: z.number().int().min(1).max(180).default(10),
  available: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(10000).default(0),
});

export const adminMenuItemPatchSchema = adminMenuItemSchema.partial();

export const adminAddonSchema = z.object({
  categoryId: z.string().uuid().nullable().optional(),
  nameEn: z.string().trim().min(1).max(80),
  nameHi: z.string().trim().max(80).nullable().optional(),
  pricePaise: z.number().int().min(0).max(1_000_000),
  active: z.boolean().default(true),
});

export const adminOfferSchema = z.object({
  name: z.string().trim().min(1).max(120),
  bannerText: z.string().trim().max(240).nullable().optional(),
  type: z.enum(["free_item_when_buy_x", "percent_off_item_or_category"]),
  active: z.boolean().default(true),
  startAt: z.string().datetime({ offset: true }).or(z.string().min(1)),
  endAt: z.string().datetime({ offset: true }).or(z.string().min(1)),
  triggerMenuItemId: z.string().uuid().nullable().optional(),
  triggerCategoryId: z.string().uuid().nullable().optional(),
  buyQty: z.number().int().min(1).max(20).nullable().optional(),
  freeMenuItemId: z.string().uuid().nullable().optional(),
  freeQty: z.number().int().min(1).max(10).nullable().optional(),
  targetMenuItemId: z.string().uuid().nullable().optional(),
  targetCategoryId: z.string().uuid().nullable().optional(),
  percentOff: z.number().int().min(1).max(100).nullable().optional(),
});

export const adminTableCreateSchema = z.object({
  tableNumber: z.number().int().min(1).max(500),
  label: z.string().trim().min(1).max(40),
});

export const adminStaffCreateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  pin: z.string().regex(/^\d{4}$/, "PIN must be exactly 4 digits"),
});

export const adminStaffUpdateSchema = z.object({
  active: z.boolean().optional(),
  pin: z
    .string()
    .regex(/^\d{4}$/, "PIN must be exactly 4 digits")
    .optional(),
});

export const kitchenModeSchema = z.enum(["screen_only", "thermal_printer"]);
export type KitchenMode = z.infer<typeof kitchenModeSchema>;

export const serviceModeSchema = z.enum(["waiter", "cafe_direct"]);
export type ServiceMode = z.infer<typeof serviceModeSchema>;

export const adminSettingsSchema = z.object({
  restaurantName: z.string().trim().min(1).max(120),
  logoUrl: photoOrLogoUrlSchema.nullable().optional(),
  scanTimeoutMinutes: z.number().int().min(1).max(120),
  alertEscalationMinutes: z.number().int().min(1).max(60),
  googleReviewUrl: z.string().trim().max(500).default(""),
  requireTablePin: z.boolean().default(false),
  kitchenMode: kitchenModeSchema.default("screen_only"),
  serviceMode: serviceModeSchema.default("waiter"),
  kitchenQueueEtaEnabled: z.boolean().default(false),
});

export const submitOrderSchema = z.object({
  tablePin: z
    .string()
    .regex(/^\d{4}$/, "Table PIN must be 4 digits")
    .optional(),
});

export const gamerProfileUpsertSchema = z.object({
  gamerTag: z
    .string()
    .trim()
    .min(2, "Gamer Tag must be at least 2 characters")
    .max(24, "Gamer Tag cannot exceed 24 characters")
    .regex(
      /^[a-zA-Z0-9_ -]+$/,
      "Gamer Tag may only contain letters, numbers, spaces, hyphens, and underscores",
    ),
  avatarEmoji: z
    .string()
    .trim()
    .min(1, "Pick an avatar")
    .max(16, "Avatar selection is invalid"),
});

export const gamerProgressSyncSchema = z
  .object({
    gameSlug: z.enum(ARCADE_GAME_SLUGS),
    currentLevel: z.number().int().min(1).max(10),
    highestLevel: z.number().int().min(1).max(10),
    bossesDefeated: z.number().int().min(0).max(100),
    wins: z.number().int().min(0).max(100_000),
    bestScore: z.number().int().min(0).max(1_000_000),
    localTotalXp: z.number().int().min(0).max(10_000_000),
    pendingXp: z.number().int().min(0).max(1_000_000).default(0),
    pendingWins: z.number().int().min(0).max(10_000).default(0),
  })
  .refine((data) => data.currentLevel <= data.highestLevel, {
    message: "Current level cannot exceed highest level",
    path: ["currentLevel"],
  });
