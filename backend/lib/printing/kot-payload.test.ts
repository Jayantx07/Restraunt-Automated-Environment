import { describe, expect, it } from "vitest";
import {
  buildKotPayload,
  buildVoidKotPayload,
  isStationOffline,
  STATION_OFFLINE_THRESHOLD_MS,
} from "@/backend/lib/printing/kot-payload";

describe("KOT payload & station offline helpers", () => {
  it("builds a kitchen ticket with veg/non-veg, variant, notes, reprint flag, and zero prices", () => {
    const ticket = buildKotPayload({
      restaurantName: "Marigold & Mint",
      tableNumber: 4,
      tableLabel: "Table 4",
      roundNo: 2,
      isReprint: true,
      waiterName: "Aarav Sharma",
      createdAt: "2026-12-07T09:00:00.000Z",
      items: [
        {
          name_snapshot: "Tandoori Paneer Tikka",
          qty: 2,
          variant: "Half (4 pcs)",
          addons_snapshot: [{ name: "Extra Mint Chutney" }],
          quick_requests: ["Less Spicy"],
          notes: "No onion",
          menu_items: { veg: true, name_hi: "तंदूरी पनीर टिक्का" },
        },
        {
          name_snapshot: "Murgh Malai Tikka",
          qty: 1,
          variant: null,
          menu_items: { veg: false },
        },
      ],
    });

    expect(ticket.tableNumber).toBe(4);
    expect(ticket.roundNo).toBe(2);
    expect(ticket.isReprint).toBe(true);
    expect(ticket.items).toHaveLength(2);
    expect(ticket.items[0]).toMatchObject({
      name: "Tandoori Paneer Tikka",
      qty: 2,
      variant: "Half (4 pcs)",
      veg: true,
      addons: ["Extra Mint Chutney"],
      quickRequests: ["Less Spicy"],
      notes: "No onion",
    });
    expect(ticket.items[1]?.veg).toBe(false);

    // Ensure no price fields exist anywhere in the serialized KOT payload
    const json = JSON.stringify(ticket);
    expect(json).not.toContain("price");
    expect(json).not.toContain("paise");
  });

  it("builds a VOID ticket payload with table, round, item, qtyRemoved, and reason", () => {
    const voidTicket = buildVoidKotPayload({
      restaurantName: "Marigold & Mint",
      tableNumber: 2,
      tableLabel: "Table 2",
      roundNo: 1,
      isReprint: false,
      waiterName: "Aarav Sharma",
      reason: "Guest changed mind",
      createdAt: "2026-12-07T09:10:00.000Z",
      item: {
        name: "Butter Naan",
        qtyRemoved: 2,
        variant: null,
        veg: true,
      },
    });

    expect(voidTicket.jobType).toBe("void");
    expect(voidTicket.voidReason).toBe("Guest changed mind");
    expect(voidTicket.tableNumber).toBe(2);
    expect(voidTicket.roundNo).toBe(1);
    expect(voidTicket.items).toEqual([
      {
        name: "Butter Naan",
        nameHi: null,
        qty: 2,
        variant: null,
        veg: true,
        addons: [],
        quickRequests: [],
        notes: null,
      },
    ]);
  });

  it("detects when the print station is offline", () => {
    const now = new Date("2026-12-07T09:05:00.000Z");
    expect(isStationOffline(null, now)).toBe(true);

    const recent = new Date(now.getTime() - 10_000).toISOString();
    expect(isStationOffline(recent, now)).toBe(false);

    const stale = new Date(
      now.getTime() - STATION_OFFLINE_THRESHOLD_MS - 1_000,
    ).toISOString();
    expect(isStationOffline(stale, now)).toBe(true);
  });
});
