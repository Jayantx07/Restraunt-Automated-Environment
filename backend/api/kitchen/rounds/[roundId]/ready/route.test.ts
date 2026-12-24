import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mockRequireKitchenApiContext = vi.fn();
const mockAppendAuditLog = vi.fn();
const mockBroadcastRealtimeSync = vi.fn();

vi.mock("@/backend/lib/kitchen-auth", () => ({
  requireKitchenApiContext: () => mockRequireKitchenApiContext(),
}));

vi.mock("@/backend/lib/guest-session", () => ({
  appendAuditLog: (...args: unknown[]) => mockAppendAuditLog(...args),
}));

vi.mock("@/backend/lib/realtime-broadcast", () => ({
  broadcastRealtimeSync: (...args: unknown[]) =>
    mockBroadcastRealtimeSync(...args),
}));

import { POST } from "./route";

describe("POST /api/kitchen/rounds/[roundId]/ready", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("marks round served, advances table to served when no unserved rounds remain, and broadcasts order_ready", async () => {
    const roundId = "11111111-1111-4111-8111-111111111111";
    const sessionId = "22222222-2222-4222-8222-222222222222";
    const restaurantId = "33333333-3333-4333-8333-333333333333";
    const staffId = "44444444-4444-4444-8444-444444444444";

    const roundUpdates: Array<Record<string, unknown>> = [];
    const sessionUpdates: Array<Record<string, unknown>> = [];

    const supabaseMock = {
      from: (table: string) => {
        if (table === "order_rounds") {
          return {
            select: (cols: string) => {
              if (cols.includes("table_sessions!inner")) {
                return {
                  eq: () => ({
                    eq: () => ({
                      maybeSingle: async () => ({
                        data: {
                          id: roundId,
                          round_no: 1,
                          status: "confirmed",
                          session_id: sessionId,
                          table_sessions: {
                            id: sessionId,
                            state: "in_kitchen",
                            table_id: "t3",
                            dining_tables: { table_number: 3, label: "Table 3" },
                          },
                        },
                        error: null,
                      }),
                    }),
                  }),
                };
              }
              return {
                eq: () => ({
                  eq: async () => ({
                    data: [{ id: roundId, status: "confirmed" }],
                  }),
                }),
              };
            },
            update: (payload: Record<string, unknown>) => {
              roundUpdates.push(payload);
              return {
                eq: () => ({
                  eq: () => ({
                    eq: () => ({
                      select: () => ({
                        maybeSingle: async () => ({
                          data: { id: roundId },
                          error: null,
                        }),
                      }),
                    }),
                  }),
                }),
              };
            },
          };
        }
        if (table === "order_items") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  order: async () => ({
                    data: [{ name_snapshot: "Maggi", qty: 1 }],
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "table_sessions") {
          return {
            update: (payload: Record<string, unknown>) => {
              sessionUpdates.push(payload);
              return {
                eq: () => ({
                  eq: async () => ({ error: null }),
                }),
              };
            },
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
    };

    mockRequireKitchenApiContext.mockResolvedValue({
      ok: true,
      actor: {
        staffId,
        name: "Chef Kabir",
        role: "waiter",
        restaurantId,
        restaurantSlug: "cafe-mint",
        restaurantName: "Cafe Mint",
      },
      supabase: supabaseMock,
    });

    const req = new NextRequest(
      `http://localhost:3000/api/kitchen/rounds/${roundId}/ready`,
      { method: "POST" },
    );

    const res = await POST(req, { params: Promise.resolve({ roundId }) });
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      itemsSummary: string;
      tableNumber: number;
    };
    expect(json).toMatchObject({
      ok: true,
      itemsSummary: "1× Maggi",
      tableNumber: 3,
    });
    expect(roundUpdates[0]?.status).toBe("served");
    expect(sessionUpdates[0]?.state).toBe("served");
    expect(mockBroadcastRealtimeSync).toHaveBeenCalledWith(
      expect.objectContaining({
        restaurantId,
        sessionId,
        scope: "order_ready",
        readyNotice: {
          roundNo: 1,
          itemsSummary: "1× Maggi",
          tableNumber: 3,
        },
      }),
    );
  });
});
