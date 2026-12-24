import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { adminSettingsSchema } from "@/backend/domain/schemas";

const mockRequireAdminApiContext = vi.fn();
const mockAppendAuditLog = vi.fn();

vi.mock("@/backend/lib/admin-auth", () => ({
  requireAdminApiContext: () => mockRequireAdminApiContext(),
}));

vi.mock("@/backend/lib/guest-session", () => ({
  appendAuditLog: (...args: unknown[]) => mockAppendAuditLog(...args),
}));

import { PATCH } from "./route";

describe("adminSettingsSchema & PATCH /api/admin/settings kitchen_mode", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("defaults kitchenMode to screen_only, serviceMode to waiter, and kitchenQueueEtaEnabled to false", () => {
    const defaultParsed = adminSettingsSchema.parse({
      restaurantName: "Dhaba Express",
      scanTimeoutMinutes: 10,
      alertEscalationMinutes: 2,
    });
    expect(defaultParsed.kitchenMode).toBe("screen_only");
    expect(defaultParsed.serviceMode).toBe("waiter");
    expect(defaultParsed.kitchenQueueEtaEnabled).toBe(false);

    const thermalParsed = adminSettingsSchema.parse({
      restaurantName: "Dhaba Express",
      scanTimeoutMinutes: 10,
      alertEscalationMinutes: 2,
      kitchenMode: "thermal_printer",
      serviceMode: "cafe_direct",
      kitchenQueueEtaEnabled: true,
    });
    expect(thermalParsed.kitchenMode).toBe("thermal_printer");
    expect(thermalParsed.serviceMode).toBe("cafe_direct");
    expect(thermalParsed.kitchenQueueEtaEnabled).toBe(true);
  });

  it("persists kitchen_mode on PATCH /api/admin/settings", async () => {
    const upserted: Array<Record<string, unknown>> = [];
    const supabaseMock = {
      from: (table: string) => {
        if (table === "restaurants") {
          return {
            update: () => ({
              eq: () => ({
                select: () => ({
                  single: async () => ({
                    data: {
                      id: "r1",
                      slug: "dhaba",
                      name: "Dhaba Express",
                      city: "Jaipur",
                      logo_url: null,
                    },
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "restaurant_settings") {
          return {
            upsert: (payload: Record<string, unknown>) => {
              upserted.push(payload);
              return {
                select: () => ({
                  single: async () => ({
                    data: {
                      scan_timeout_minutes: 10,
                      alert_escalation_minutes: 2,
                      google_review_url: "",
                      require_table_pin: false,
                      kitchen_mode: payload.kitchen_mode,
                      service_mode: payload.service_mode,
                      kitchen_queue_eta_enabled: payload.kitchen_queue_eta_enabled,
                    },
                    error: null,
                  }),
                }),
              };
            },
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
    };

    mockRequireAdminApiContext.mockResolvedValue({
      ok: true,
      session: {
        staffId: "admin-1",
        restaurantId: "r1",
        name: "Owner",
        email: "owner@dhaba.in",
      },
      supabase: supabaseMock,
    });

    const req = new NextRequest("http://localhost:3000/api/admin/settings", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        restaurantName: "Dhaba Express",
        scanTimeoutMinutes: 10,
        alertEscalationMinutes: 2,
        googleReviewUrl: "",
        requireTablePin: false,
        kitchenMode: "thermal_printer",
      }),
    });

    const res = await PATCH(req);
    expect(res.status).toBe(200);
    expect(upserted[0]?.kitchen_mode).toBe("thermal_printer");
    expect(upserted[0]?.service_mode).toBe("waiter");
    expect(upserted[0]?.kitchen_queue_eta_enabled).toBe(false);
    const json = (await res.json()) as {
      settings: { kitchen_mode: string; service_mode: string; kitchen_queue_eta_enabled: boolean };
    };
    expect(json.settings.kitchen_mode).toBe("thermal_printer");
    expect(json.settings.service_mode).toBe("waiter");
    expect(json.settings.kitchen_queue_eta_enabled).toBe(false);
  });
});
