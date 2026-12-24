import { NextResponse, type NextRequest } from "next/server";
import { scheduleBackgroundTask } from "@/backend/lib/background-tasks";
import {
  getOrCreateActiveSession,
  resolveTableBySlugAndToken,
  scheduleAuditLog,
} from "@/backend/lib/guest-session";
import { getClientIp, jsonError } from "@/backend/lib/http";
import { checkRateLimit } from "@/backend/lib/rate-limit";
import { broadcastRealtimeSync } from "@/backend/lib/realtime-broadcast";
import { createSupabaseAdminClient } from "@/backend/lib/supabase/server";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ restaurantSlug: string; tableToken: string }> },
) {
  const { restaurantSlug, tableToken } = await context.params;
  const ip = getClientIp(request);
  const rl = checkRateLimit(`ring:${tableToken}:${ip}`, 5, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Waiter has already been notified. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } },
    );
  }

  const supabase = createSupabaseAdminClient();
  if (!supabase) {
    return jsonError("Supabase is not configured.", 503);
  }

  const ctx = await resolveTableBySlugAndToken(
    supabase,
    restaurantSlug,
    tableToken,
  );
  if (!ctx) {
    return jsonError("Table not found.", 404);
  }

  const session = await getOrCreateActiveSession(supabase, ctx, {
    createScanIfEmpty: true,
  });
  if (!session) {
    return jsonError("Could not resolve table session.", 500);
  }

  await supabase.from("staff_alerts").insert({
    restaurant_id: ctx.restaurant.id,
    table_id: ctx.table.id,
    session_id: session.id,
    type: "ring",
  });

  scheduleAuditLog(supabase, {
    restaurantId: ctx.restaurant.id,
    sessionId: session.id,
    actorType: "guest",
    action: "waiter_called",
    details: { tableNumber: ctx.table.table_number },
  });
  scheduleBackgroundTask(() =>
    broadcastRealtimeSync({
      restaurantId: ctx.restaurant.id,
      sessionId: session.id,
      scope: "alerts",
    }),
  );

  return NextResponse.json({ ok: true });
}
