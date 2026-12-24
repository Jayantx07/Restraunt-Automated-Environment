import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { transitionTableState, type TableState } from "@/backend/domain/table-state";
import { scheduleBackgroundTask } from "@/backend/lib/background-tasks";
import {
  appendAuditLog,
  getOrCreateActiveSession,
  resolveTableBySlugAndToken,
} from "@/backend/lib/guest-session";
import { jsonError } from "@/backend/lib/http";
import { createPrintJobForRound } from "@/backend/lib/printing/kot-service";
import { broadcastRealtimeSync } from "@/backend/lib/realtime-broadcast";
import { createSupabaseAdminClient } from "@/backend/lib/supabase/server";

const devActionSchema = z.object({
  restaurantSlug: z.string().min(1),
  tableToken: z.string().min(1),
  action: z.enum([
    "seat_confirm",
    "confirm_order",
    "mark_served",
    "mark_paid",
    "clear_table",
  ]),
});

const ACTION_TARGET_STATE: Record<
  z.infer<typeof devActionSchema>["action"],
  TableState
> = {
  seat_confirm: "seated",
  confirm_order: "in_kitchen",
  mark_served: "served",
  mark_paid: "paid",
  clear_table: "empty",
};

/**
 * Temporary dev-only waiter action endpoint until Stage 3 (/staff) is built.
 * Strictly gated by NODE_ENV !== 'production' or ENABLE_DEV_WAITER_CONTROLS=true.
 */
export async function POST(request: NextRequest) {
  const enabled = process.env.ENABLE_DEV_WAITER_CONTROLS === "true";

  if (!enabled) {
    return jsonError("Dev waiter controls are disabled.", 403);
  }

  const supabase = createSupabaseAdminClient();
  if (!supabase) {
    return jsonError("Supabase is not configured.", 503);
  }

  const body = await request.json().catch(() => null);
  const parsed = devActionSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError("Invalid dev action payload.", 400);
  }

  const { restaurantSlug, tableToken, action } = parsed.data;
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
    return jsonError("No active session for this table.", 409);
  }

  const targetState = ACTION_TARGET_STATE[action];
  const transition = transitionTableState(session.state, targetState, "waiter");
  if (!transition.ok) {
    return jsonError(transition.reason, 409);
  }

  const nowIso = new Date().toISOString();

  const nextDbState =
    targetState === "empty" && session.state === "paid"
      ? "paid"
      : transition.nextState;

  await supabase
    .from("table_sessions")
    .update({
      state: nextDbState,
      ...(targetState === "empty" ? { closed_at: nowIso } : {}),
    })
    .eq("id", session.id)
    .eq("restaurant_id", ctx.restaurant.id);

  if (action === "confirm_order") {
    const { data: pendingRounds } = await supabase
      .from("order_rounds")
      .select("id, round_no")
      .eq("restaurant_id", ctx.restaurant.id)
      .eq("session_id", session.id)
      .eq("status", "pending");

    for (const round of pendingRounds ?? []) {
      await supabase
        .from("order_rounds")
        .update({ status: "confirmed", confirmed_at: nowIso })
        .eq("id", round.id)
        .eq("restaurant_id", ctx.restaurant.id);

      await createPrintJobForRound(supabase, {
        restaurantId: ctx.restaurant.id,
        restaurantName: ctx.restaurant.name,
        sessionId: session.id,
        roundId: round.id,
        tableNumber: ctx.table.table_number,
        tableLabel: ctx.table.label,
        roundNo: round.round_no,
        isReprint: false,
        waiterName: "Dev Waiter",
      });
    }
  }

  if (action === "mark_served") {
    await supabase
      .from("order_rounds")
      .update({ status: "served", served_at: nowIso })
      .eq("restaurant_id", ctx.restaurant.id)
      .eq("session_id", session.id)
      .eq("status", "confirmed");
  }

  scheduleBackgroundTask(async () => {
    await Promise.all([
      appendAuditLog(supabase, {
        restaurantId: ctx.restaurant.id,
        sessionId: session.id,
        actorType: "waiter",
        actorId: "dev-waiter",
        action: `dev_${action}`,
        details: { fromState: session.state, toState: transition.nextState },
      }),
      broadcastRealtimeSync({
        restaurantId: ctx.restaurant.id,
        sessionId: session.id,
        scope: action === "mark_served" ? "order_ready" : "tables",
      }),
    ]);
  });

  return NextResponse.json({ ok: true, state: transition.nextState });
}
