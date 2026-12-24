import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mockRequireStaffApiContext = vi.fn();
const mockAppendAuditLog = vi.fn();
const mockCreatePrintJobForRound = vi.fn();

vi.mock("@/backend/lib/staff-auth", () => ({
  requireStaffApiContext: () => mockRequireStaffApiContext(),
}));

vi.mock("@/backend/lib/guest-session", () => ({
  appendAuditLog: (...args: unknown[]) => mockAppendAuditLog(...args),
}));

vi.mock("@/backend/lib/printing/kot-service", () => ({
  createPrintJobForRound: (...args: unknown[]) =>
    mockCreatePrintJobForRound(...args),
}));

import { POST } from "./route";

describe("POST /api/staff/tables/[tableId]/order (1-tap quick refill)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates a confirmed round, inserts waiter-attributed order_items, and writes audit_log", async () => {
    const tableId = "11111111-1111-4111-8111-111111111111";
    const menuItemId = "22222222-2222-4222-8222-222222222222";
    const staffId = "33333333-3333-4333-8333-333333333333";
    const restaurantId = "44444444-4444-4444-8444-444444444444";
    const sessionId = "55555555-5555-4555-8555-555555555555";
    const roundId = "66666666-6666-4666-8666-666666666666";

    const insertedOrderItems: Array<Record<string, unknown>> = [];
    const insertedRounds: Array<Record<string, unknown>> = [];

    const supabaseMock = {
      from: (table: string) => {
        if (table === "dining_tables") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  eq: () => ({
                    maybeSingle: async () => ({
                      data: { id: tableId, table_number: 1, label: "Window 1" },
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "table_sessions") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  is: () => ({
                    order: () => ({
                      limit: () => ({
                        maybeSingle: async () => ({
                          data: { id: sessionId, state: "served" },
                        }),
                      }),
                    }),
                  }),
                }),
              }),
            }),
            update: () => ({
              eq: () => ({
                eq: async () => ({ error: null }),
              }),
            }),
          };
        }
        if (table === "menu_items") {
          return {
            select: () => ({
              eq: () => ({
                in: async () => ({
                  data: [
                    {
                      id: menuItemId,
                      name_en: "Butter Tandoori Roti",
                      price_paise: 4500,
                      available: true,
                      variants: [],
                    },
                  ],
                }),
              }),
            }),
          };
        }
        if (table === "order_rounds") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  order: () => ({
                    limit: () => ({
                      maybeSingle: async () => ({
                        data: { round_no: 1 },
                      }),
                    }),
                  }),
                }),
              }),
            }),
            insert: (payload: Record<string, unknown>) => {
              insertedRounds.push(payload);
              return {
                select: () => ({
                  single: async () => ({
                    data: { id: roundId },
                    error: null,
                  }),
                }),
              };
            },
          };
        }
        if (table === "order_items") {
          return {
            insert: async (rows: Array<Record<string, unknown>>) => {
              insertedOrderItems.push(...rows);
              return { error: null };
            },
          };
        }
        if (table === "staff_alerts") {
          return {
            update: () => ({
              eq: () => ({
                eq: () => ({
                  in: () => ({
                    is: async () => ({ error: null }),
                  }),
                }),
              }),
            }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
    };

    mockRequireStaffApiContext.mockResolvedValue({
      ok: true,
      session: {
        staffId,
        name: "Aarav Sharma",
        role: "waiter",
        restaurantId,
        restaurantSlug: "marigold-jaipur",
        restaurantName: "Marigold & Mint",
      },
      supabase: supabaseMock,
    });

    const req = new NextRequest(
      `http://localhost:3000/api/staff/tables/${tableId}/order`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          source: "quick_refill",
          items: [{ menuItemId, qty: 4 }],
        }),
      },
    );

    const res = await POST(req, { params: Promise.resolve({ tableId }) });
    expect(res.status).toBe(201);
    const json = (await res.json()) as { ok: boolean; roundNo: number };
    expect(json).toEqual({ ok: true, roundNo: 2 });

    expect(insertedRounds[0]).toMatchObject({
      round_no: 2,
      status: "confirmed",
    });

    expect(insertedOrderItems[0]).toMatchObject({
      menu_item_id: menuItemId,
      name_snapshot: "Butter Tandoori Roti",
      qty: 4,
      added_by: "waiter",
      staff_id: staffId,
    });

    expect(mockAppendAuditLog).toHaveBeenCalledWith(
      supabaseMock,
      expect.objectContaining({
        restaurantId,
        sessionId,
        actorType: "waiter",
        actorId: staffId,
        action: "round_confirmed",
        details: expect.objectContaining({
          tableNumber: 1,
          roundNo: 2,
          source: "quick_refill",
          added_by: "waiter",
          staff_id: staffId,
        }),
      }),
    );
  });
});
