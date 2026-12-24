import crypto from "node:crypto";

export type SyncScope =
  | "tables"
  | "alerts"
  | "kitchen"
  | "menu"
  | "session"
  | "print_jobs"
  | "order_ready";

export interface ReadyNotificationPayload {
  roundNo: number;
  itemsSummary: string;
  tableNumber: number;
}

export interface RealtimeSyncEventPayload {
  scope: SyncScope;
  ts: number;
  readyNotice?: ReadyNotificationPayload;
}

function getBroadcastSecret(): string {
  return (
    process.env.GUEST_TOKEN_SECRET ||
    process.env.STAFF_SESSION_SECRET ||
    process.env.ADMIN_SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    "smart-dining-dev-broadcast-secret"
  );
}

function signTopicTag(input: string): string {
  return crypto
    .createHmac("sha256", getBroadcastSecret())
    .update(input)
    .digest("base64url")
    .slice(0, 16);
}

/**
 * Unguessable restaurant-scoped topic shared only with authenticated /staff, /admin,
 * /kitchen, and /station sessions.
 */
export function getStaffSyncChannel(restaurantId: string): string {
  return `staff-sync:${restaurantId}:${signTopicTag(`staff:${restaurantId}`)}`;
}

/**
 * Unguessable session-scoped topic shared only with guests holding that table's QR session.
 */
export function getGuestSyncChannel(
  restaurantId: string,
  sessionId: string,
): string {
  return `guest-sync:${sessionId}:${signTopicTag(`guest:${restaurantId}:${sessionId}`)}`;
}

/**
 * Sends a zero-PII invalidation / notification ping over Supabase Realtime HTTP Broadcast API.
 * Does NOT require anon RLS table access, avoiding the 10-15s polling delay while keeping
 * strict multi-tenant RLS lockdown intact.
 */
export async function broadcastRealtimeSync(params: {
  restaurantId: string;
  sessionId?: string | null;
  scope: SyncScope;
  readyNotice?: ReadyNotificationPayload;
}): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return;

  const endpoint = `${url.replace(/\/+$/, "")}/realtime/v1/api/broadcast`;
  const payload: RealtimeSyncEventPayload = {
    scope: params.scope,
    ts: Date.now(),
    ...(params.readyNotice ? { readyNotice: params.readyNotice } : {}),
  };

  const messages: Array<{
    topic: string;
    event: string;
    payload: RealtimeSyncEventPayload;
    private: boolean;
  }> = [
    {
      topic: getStaffSyncChannel(params.restaurantId),
      event: "sync",
      payload,
      private: false,
    },
  ];

  if (params.sessionId) {
    messages.push({
      topic: getGuestSyncChannel(params.restaurantId, params.sessionId),
      event: "sync",
      payload,
      private: false,
    });
  }

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ messages }),
      signal: AbortSignal.timeout(1500),
    });
    await res.body?.cancel();
  } catch {
    // Best-effort real-time nudge; fallback polling covers network blips
  }
}
