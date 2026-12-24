import { describe, expect, it, vi, afterEach } from "vitest";
import {
  broadcastRealtimeSync,
  getGuestSyncChannel,
  getStaffSyncChannel,
} from "@/backend/lib/realtime-broadcast";

describe("realtime-broadcast signed topics & HTTP dispatch", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("derives deterministic, unguessable, tenant-isolated staff and guest channels", () => {
    const s1 = getStaffSyncChannel("rest-a");
    const s2 = getStaffSyncChannel("rest-b");
    expect(s1).toMatch(/^staff-sync:rest-a:[A-Za-z0-9_-]{16}$/);
    expect(s2).toMatch(/^staff-sync:rest-b:[A-Za-z0-9_-]{16}$/);
    expect(s1).not.toBe(s2);
    expect(getStaffSyncChannel("rest-a")).toBe(s1);

    const g1 = getGuestSyncChannel("rest-a", "sess-1");
    const g2 = getGuestSyncChannel("rest-b", "sess-1");
    expect(g1).toMatch(/^guest-sync:sess-1:[A-Za-z0-9_-]{16}$/);
    expect(g1).not.toBe(g2);
  });

  it("posts batched zero-PII sync messages to Supabase Realtime broadcast endpoint", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key-123";

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(null, { status: 202 }),
    );

    await broadcastRealtimeSync({
      restaurantId: "rest-1",
      sessionId: "sess-1",
      scope: "order_ready",
      readyNotice: {
        roundNo: 2,
        itemsSummary: "1x Maggi",
        tableNumber: 3,
      },
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(url).toBe("https://example.supabase.co/realtime/v1/api/broadcast");
    const parsedBody = JSON.parse(String(init?.body)) as {
      messages: Array<{ topic: string; event: string; payload: { scope: string; readyNotice?: { itemsSummary: string } } }>;
    };
    expect(parsedBody.messages).toHaveLength(2);
    expect(parsedBody.messages[0]?.topic).toBe(getStaffSyncChannel("rest-1"));
    expect(parsedBody.messages[1]?.topic).toBe(
      getGuestSyncChannel("rest-1", "sess-1"),
    );
    expect(parsedBody.messages[1]?.payload.scope).toBe("order_ready");
    expect(parsedBody.messages[1]?.payload.readyNotice?.itemsSummary).toBe("1x Maggi");
  });
});
