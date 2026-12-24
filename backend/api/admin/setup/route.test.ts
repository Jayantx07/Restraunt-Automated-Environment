import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mockCreateSupabaseAdminClient = vi.fn();

vi.mock("@/backend/lib/supabase/server", () => ({
  createSupabaseAdminClient: () => mockCreateSupabaseAdminClient(),
}));

import { POST } from "./route";

function makeRequest(body: unknown, ip = "10.0.0.1"): NextRequest {
  return new NextRequest("http://localhost:3000/api/admin/setup", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": ip,
    },
    body: JSON.stringify(body),
  });
}

describe("POST /api/admin/setup", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("blocks unauthenticated setup outside development", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_ENABLE_DEV_WAITER_CONTROLS", "");

    const res = await POST(makeRequest({}, "10.0.0.10"));
    expect(res.status).toBe(403);
  });

  it("returns 503 when Supabase is not configured", async () => {
    vi.stubEnv("NODE_ENV", "development");
    mockCreateSupabaseAdminClient.mockReturnValue(null);

    const res = await POST(makeRequest({}, "10.0.0.11"));
    expect(res.status).toBe(503);
  });

  it("rejects setup when a restaurant already exists (tenant isolation)", async () => {
    vi.stubEnv("NODE_ENV", "development");
    mockCreateSupabaseAdminClient.mockReturnValue({
      from: () => ({
        select: async () => ({ count: 1, error: null }),
      }),
    });

    const res = await POST(makeRequest({}, "10.0.0.12"));
    expect(res.status).toBe(403);
  });

  it("validates payload with Zod and returns 400 on invalid input", async () => {
    vi.stubEnv("NODE_ENV", "development");
    mockCreateSupabaseAdminClient.mockReturnValue({
      from: () => ({
        select: async () => ({ count: 0, error: null }),
      }),
    });

    const res = await POST(
      makeRequest(
        {
          restaurantName: "A",
          restaurantSlug: "INVALID SLUG!",
          city: "Jaipur",
          adminName: "Admin",
          adminEmail: "not-an-email",
          adminPassword: "123",
        },
        "10.0.0.13",
      ),
    );
    expect(res.status).toBe(400);
  });

  it("creates restaurant + admin via RPC and sets admin session cookie", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const mockRpc = vi.fn().mockResolvedValue({
      data: [
        {
          restaurant_id: "11111111-1111-1111-1111-111111111111",
          restaurant_slug: "spice-garden",
          restaurant_name: "Spice Garden",
          staff_id: "22222222-2222-2222-2222-222222222222",
          admin_name: "Asha Verma",
          admin_email: "asha@spicegarden.in",
        },
      ],
      error: null,
    });

    mockCreateSupabaseAdminClient.mockReturnValue({
      from: () => ({
        select: async () => ({ count: 0, error: null }),
      }),
      rpc: mockRpc,
    });

    const res = await POST(
      makeRequest(
        {
          restaurantName: "Spice Garden",
          restaurantSlug: "spice-garden",
          city: "Jaipur",
          adminName: "Asha Verma",
          adminEmail: "Asha@SpiceGarden.in",
          adminPassword: "strongpassword123",
        },
        "10.0.0.14",
      ),
    );

    expect(res.status).toBe(201);
    const json = (await res.json()) as {
      ok: boolean;
      restaurant: { slug: string; name: string };
    };
    expect(json.ok).toBe(true);
    expect(json.restaurant.slug).toBe("spice-garden");
    expect(mockRpc).toHaveBeenCalledWith("create_restaurant_with_admin", {
      p_name: "Spice Garden",
      p_slug: "spice-garden",
      p_city: "Jaipur",
      p_admin_name: "Asha Verma",
      p_admin_email: "asha@spicegarden.in",
      p_admin_password: "strongpassword123",
    });
    expect(res.cookies.get("smart_dining_admin_session")?.value).toBeTruthy();
  });
});
