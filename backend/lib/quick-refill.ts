import type {
  StaffMenuCategoryDTO,
  StaffMenuItemDTO,
  StaffRoundDTO,
} from "@/backend/lib/staff-board";

export interface QuickRefillCandidate {
  menuItemId: string;
  name: string;
  variant: string | null;
  priority: "bread" | "beverage_side" | "other";
}

const BREAD_KEYWORDS = [
  "roti",
  "naan",
  "paratha",
  "kulcha",
  "chapati",
  "bhakri",
  "puri",
  "bhatura",
  "bread",
  "pav",
  "phulka",
  "missi",
];

const BEVERAGE_SIDE_KEYWORDS = [
  "chai",
  "tea",
  "coffee",
  "lassi",
  "chaas",
  "buttermilk",
  "juice",
  "shake",
  "soda",
  "cola",
  "water",
  "mojito",
  "cooler",
  "drink",
  "beverage",
  "fries",
  "raita",
  "papad",
  "salad",
  "chutney",
  "rice",
  "jeera",
  "side",
];

function classifyRefillPriority(
  itemName: string,
  categoryName: string | undefined,
): QuickRefillCandidate["priority"] {
  const haystack = `${itemName} ${categoryName ?? ""}`.toLowerCase();
  if (BREAD_KEYWORDS.some((kw) => haystack.includes(kw))) {
    return "bread";
  }
  if (BEVERAGE_SIDE_KEYWORDS.some((kw) => haystack.includes(kw))) {
    return "beverage_side";
  }
  return "other";
}

const PRIORITY_RANK: Record<QuickRefillCandidate["priority"], number> = {
  bread: 0,
  beverage_side: 1,
  other: 2,
};

/**
 * Extracts unique items already ordered in non-cancelled rounds at a table,
 * prioritizing breads/rotis first, then beverages/sides, then other dishes.
 */
export function getQuickRefillCandidates(
  rounds: StaffRoundDTO[],
  menuItems: StaffMenuItemDTO[],
  menuCategories: StaffMenuCategoryDTO[],
): QuickRefillCandidate[] {
  const categoryNameById = new Map(
    menuCategories.map((c) => [c.id, c.name_en]),
  );
  const menuItemById = new Map(menuItems.map((m) => [m.id, m]));

  const seen = new Set<string>();
  const candidates: Array<QuickRefillCandidate & { orderIdx: number }> = [];

  for (const round of rounds) {
    if (round.status === "cancelled" || round.status === "draft") continue;
    for (const item of round.items) {
      if (!item.menu_item_id) continue;
      // Only offer quick refill if the menu item is currently available
      const menuItem = menuItemById.get(item.menu_item_id);
      if (!menuItem) continue;

      const key = `${item.menu_item_id}::${item.variant ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const categoryName = categoryNameById.get(menuItem.category_id);
      candidates.push({
        menuItemId: item.menu_item_id,
        name: item.name_snapshot,
        variant: item.variant ?? null,
        priority: classifyRefillPriority(item.name_snapshot, categoryName),
        orderIdx: candidates.length,
      });
    }
  }

  candidates.sort((a, b) => {
    const rankDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    return rankDiff !== 0 ? rankDiff : a.orderIdx - b.orderIdx;
  });

  return candidates.map(({ menuItemId, name, variant, priority }) => ({
    menuItemId,
    name,
    variant,
    priority,
  }));
}
