import { describe, expect, it } from "vitest";
import { getQuickRefillCandidates } from "./quick-refill";
import type {
  StaffMenuCategoryDTO,
  StaffMenuItemDTO,
  StaffRoundDTO,
} from "./staff-board";

const CATEGORIES: StaffMenuCategoryDTO[] = [
  { id: "cat-mains", name_en: "Main Course" },
  { id: "cat-breads", name_en: "Indian Breads" },
  { id: "cat-bev", name_en: "Beverages" },
];

const MENU_ITEMS: StaffMenuItemDTO[] = [
  {
    id: "item-paneer",
    category_id: "cat-mains",
    veg: true,
    name_en: "Paneer Butter Masala",
    price_paise: 32000,
    variants: [],
  },
  {
    id: "item-roti",
    category_id: "cat-breads",
    veg: true,
    name_en: "Butter Tandoori Roti",
    price_paise: 4500,
    variants: [],
  },
  {
    id: "item-coffee",
    category_id: "cat-bev",
    veg: true,
    name_en: "Cold Coffee",
    price_paise: 14000,
    variants: [],
  },
  {
    id: "item-fries",
    category_id: "cat-mains",
    veg: true,
    name_en: "Masala Fries",
    price_paise: 12000,
    variants: [],
  },
];

describe("getQuickRefillCandidates", () => {
  it("prioritizes breads/rotis first, beverages/sides second, and other items third", () => {
    const rounds: StaffRoundDTO[] = [
      {
        id: "r1",
        round_no: 1,
        status: "confirmed",
        created_at: "2026-01-01T12:00:00Z",
        confirmed_at: "2026-01-01T12:01:00Z",
        latest_print_job: null,
        items: [
          {
            id: "oi1",
            menu_item_id: "item-paneer",
            name_snapshot: "Paneer Butter Masala",
            qty: 1,
            variant: null,
            notes: null,
          },
          {
            id: "oi2",
            menu_item_id: "item-coffee",
            name_snapshot: "Cold Coffee",
            qty: 1,
            variant: null,
            notes: null,
          },
          {
            id: "oi3",
            menu_item_id: "item-fries",
            name_snapshot: "Masala Fries",
            qty: 1,
            variant: null,
            notes: null,
          },
          {
            id: "oi4",
            menu_item_id: "item-roti",
            name_snapshot: "Butter Tandoori Roti",
            qty: 2,
            variant: null,
            notes: null,
          },
        ],
      },
      {
        id: "r2",
        round_no: 2,
        status: "served",
        created_at: "2026-01-01T12:10:00Z",
        confirmed_at: "2026-01-01T12:10:00Z",
        latest_print_job: null,
        items: [
          {
            id: "oi5",
            menu_item_id: "item-roti",
            name_snapshot: "Butter Tandoori Roti",
            qty: 2,
            variant: null,
            notes: null,
          },
        ],
      },
    ];

    const candidates = getQuickRefillCandidates(rounds, MENU_ITEMS, CATEGORIES);

    expect(candidates.map((c) => c.name)).toEqual([
      "Butter Tandoori Roti",
      "Cold Coffee",
      "Masala Fries",
      "Paneer Butter Masala",
    ]);
    expect(candidates.map((c) => c.priority)).toEqual([
      "bread",
      "beverage_side",
      "beverage_side",
      "other",
    ]);
  });

  it("ignores cancelled rounds", () => {
    const rounds: StaffRoundDTO[] = [
      {
        id: "r1",
        round_no: 1,
        status: "cancelled",
        created_at: "2026-01-01T12:00:00Z",
        confirmed_at: null,
        latest_print_job: null,
        items: [
          {
            id: "oi1",
            menu_item_id: "item-roti",
            name_snapshot: "Butter Tandoori Roti",
            qty: 2,
            variant: null,
            notes: null,
          },
        ],
      },
    ];

    expect(getQuickRefillCandidates(rounds, MENU_ITEMS, CATEGORIES)).toEqual(
      [],
    );
  });
});
