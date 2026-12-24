import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  canCancelPendingRound,
  deriveTableStateBeforePending,
  transitionTableState,
  type OrderRoundStatus,
} from "@/backend/domain/table-state";
import { scheduleBackgroundTask } from "@/backend/lib/background-tasks";
import {
  getOrCreateActiveSession,
  resolveTableBySlugAndToken,
  scheduleAuditLog,
} from "@/backend/lib/guest-session";
import { jsonError } from "@/backend/lib/http";
import { broadcastRealtimeSync } from "@/backend/lib/realtime-broadcast";
import { createSupabaseAdminClient } from "@/backend/lib/supabase/server";

const cancelRoundSchema = z.object({
  reason: z.string().trim().max(200).optional(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ restaurantSlug: string; tableToken: string }> },
) {
  const { restaurantSlug, tableToken } = await context.params;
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
    createScanIfEmpty: false,
  });
  if (!session) {
    return jsonError("No active table session.", 409);
  }

  const body = await request.json().catch(() => ({}));
  const parsed = cancelRoundSchema.safeParse(body);
  const reason =
    parsed.success && parsed.data.reason && parsed.data.reason.length > 0
      ? parsed.data.reason
      : "Cancelled by guest before confirmation";

  const { data: rounds } = await supabase
    .from("order_rounds")
    .select("id, round_no, status")
    .eq("restaurant_id", ctx.restaurant.id)
    .eq("session_id", session.id)
    .order("round_no", { ascending: false });

  const allRounds = (rounds ?? []) as Array<{
    id: string;
    round_no: number;
    status: OrderRoundStatus;
  }>;

  const pendingRound = allRounds.find((r) =>
    canCancelPendingRound(r.status, "guest"),
  );
  if (!pendingRound) {
    return jsonError("No pending order to cancel.", 409);
  }

  const remainingRounds = allRounds.filter((r) => r.id !== pendingRound.id);
  const restoredState = deriveTableStateBeforePending(remainingRounds);
  const transition = transitionTableState(
    session.state,
    restoredState,
    "guest",
  );
  if (!transition.ok) {
    return jsonError(transition.reason, 409);
  }

  const nowIso = new Date().toISOString();

  await Promise.all([
    supabase
      .from("order_rounds")
      .update({
        status: "cancelled",
        cancelled_at: nowIso,
        cancel_reason: reason,
        cancelled_by: "guest",
      })
      .eq("id", pendingRound.id)
      .eq("restaurant_id", ctx.restaurant.id),
    supabase
      .from("table_sessions")
      .update({ state: transition.nextState })
      .eq("id", session.id)
      .eq("restaurant_id", ctx.restaurant.id),
    supabase
      .from("staff_alerts")
      .update({ resolved_at: nowIso })
      .eq("restaurant_id", ctx.restaurant.id)
      .eq("session_id", session.id)
      .eq("type", "order_pending")
      .is("resolved_at", null),
  ]);

  scheduleAuditLog(supabase, {
    restaurantId: ctx.restaurant.id,
    sessionId: session.id,
    actorType: "guest",
    action: "order_cancelled",
    details: {
      roundId: pendingRound.id,
      roundNo: pendingRound.round_no,
      reason,
      restoredState: transition.nextState,
    },
  });
  scheduleBackgroundTask(() =>
    broadcastRealtimeSync({
      restaurantId: ctx.restaurant.id,
      sessionId: session.id,
      scope: "tables",
    }),
  );

  return NextResponse.json({
    ok: true,
    state: transition.nextState,
    reason,
  });
}
