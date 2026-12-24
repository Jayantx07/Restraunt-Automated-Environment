import { NextResponse, type NextRequest } from "next/server";
import { scheduleBackgroundTask } from "@/backend/lib/background-tasks";
import { appendAuditLog } from "@/backend/lib/guest-session";
import { jsonError } from "@/backend/lib/http";
import { broadcastRealtimeSync } from "@/backend/lib/realtime-broadcast";
import { requireStaffApiContext } from "@/backend/lib/staff-auth";

/**
 * Atomic "I am going" alert claim.
 * Uses a conditional UPDATE (WHERE claimed_by_staff_id IS NULL AND resolved_at IS NULL)
 * so if two waiters tap simultaneously, only the first succeeds and the second gets 409.
 */
export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ alertId: string }> },
) {
  const auth = await requireStaffApiContext();
  if (!auth.ok) return auth.response;
  const { alertId } = await context.params;

  const nowIso = new Date().toISOString();

  const { data: claimed, error } = await auth.supabase
    .from("staff_alerts")
    .update({
      claimed_by_staff_id: auth.session.staffId,
      claimed_at: nowIso,
    })
    .eq("id", alertId)
    .eq("restaurant_id", auth.session.restaurantId)
    .is("claimed_by_staff_id", null)
    .is("resolved_at", null)
    .select("id, session_id, table_id, type")
    .maybeSingle();

  if (error) {
    return jsonError(error.message, 500);
  }

  if (!claimed) {
    const { data: existing } = await auth.supabase
      .from("staff_alerts")
      .select("id, claimed_by_staff_id, resolved_at")
      .eq("id", alertId)
      .eq("restaurant_id", auth.session.restaurantId)
      .maybeSingle();

    if (!existing) {
      return jsonError("Alert not found.", 404);
    }
    if (existing.resolved_at) {
      return jsonError("Alert is already resolved.", 409);
    }
    if (existing.claimed_by_staff_id === auth.session.staffId) {
      return NextResponse.json({ ok: true, alreadyClaimedByYou: true });
    }
    return jsonError("Alert was already claimed by another waiter.", 409);
  }

  scheduleBackgroundTask(async () => {
    await Promise.all([
      appendAuditLog(auth.supabase, {
        restaurantId: auth.session.restaurantId,
        sessionId: claimed.session_id,
        actorType: "waiter",
        actorId: auth.session.staffId,
        action: "alert_claimed",
        details: { alertId: claimed.id, type: claimed.type },
      }),
      broadcastRealtimeSync({
        restaurantId: auth.session.restaurantId,
        sessionId: claimed.session_id,
        scope: "alerts",
      }),
    ]);
  });

  return NextResponse.json({ ok: true });
}
