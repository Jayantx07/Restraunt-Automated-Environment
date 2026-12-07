import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { transitionTableState, type TableState } from "@/domain/table-state";
import { appendAuditLog } from "@/lib/guest-session";
import { jsonError } from "@/lib/http";
import { createPrintJobForRound } from "@/lib/printing/kot-service";
import { requireStaffApiContext } from "@/lib/staff-auth";

const actionSchema = z.object({
  action: z.enum([
    "seat_confirm",
    "confirm_order",
    "mark_served",
    "mark_paid",
    "clear_table",
  ]),
});

const ACTION_TARGET_STATE: Record<
  z.infer<typeof actionSchema>["action"],
  TableState
> = {
  seat_confirm: "seated",
  confirm_order: "in_kitchen",
  mark_served: "served",
  mark_paid: "paid",
  clear_table: "empty",
};

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ tableId: string }> },
) {
  const auth = await requireStaffApiContext();
  if (!auth.ok) return auth.response;
  const { tableId } = await context.params;

  const body = await request.json().catch(() => null);
  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError("Invalid waiter action.", 400);
  }

  const { data: table } = await auth.supabase
    .from("dining_tables")
    .select("id, table_number, label")
    .eq("id", tableId)
    .eq("restaurant_id", auth.session.restaurantId)
    .eq("active", true)
    .maybeSingle();

  if (!table) {
    return jsonError("Table not found.", 404);
  }

  const { data: session } = await auth.supabase
    .from("table_sessions")
    .select("id, state")
    .eq("restaurant_id", auth.session.restaurantId)
    .eq("table_id", tableId)
    .is("closed_at", null)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const currentState: TableState = (session?.state as TableState) ?? "empty";
  const targetState = ACTION_TARGET_STATE[parsed.data.action];
  const transition = transitionTableState(currentState, targetState, "waiter");
  if (!transition.ok) {
    return jsonError(transition.reason, 409);
  }

  const nowIso = new Date().toISOString();
  let activeSessionId = session?.id ?? null;

  if (!activeSessionId && targetState === "seated") {
    const tablePin = String(Math.floor(1000 + Math.random() * 9000));
    const { data: created, error } = await auth.supabase
      .from("table_sessions")
      .insert({
        restaurant_id: auth.session.restaurantId,
        table_id: tableId,
        state: "seated",
        table_pin: tablePin,
        seated_by: auth.session.staffId,
        started_at: nowIso,
      })
      .select("id")
      .single();

    if (error || !created) {
      return jsonError(error?.message ?? "Could not seat table.", 500);
    }
    activeSessionId = created.id;
  } else if (activeSessionId) {
    await auth.supabase
      .from("table_sessions")
      .update({
        state: transition.nextState,
        ...(targetState === "seated" ? { seated_by: auth.session.staffId } : {}),
        ...(targetState === "empty" ? { closed_at: nowIso } : {}),
      })
      .eq("id", activeSessionId)
      .eq("restaurant_id", auth.session.restaurantId);
  }

  if (parsed.data.action === "confirm_order" && activeSessionId) {
    const { data: pendingRounds } = await auth.supabase
      .from("order_rounds")
      .select("id, round_no")
      .eq("restaurant_id", auth.session.restaurantId)
      .eq("session_id", activeSessionId)
      .eq("status", "pending");

    for (const round of pendingRounds ?? []) {
      await auth.supabase
        .from("order_rounds")
        .update({ status: "confirmed", confirmed_at: nowIso })
        .eq("id", round.id)
        .eq("restaurant_id", auth.session.restaurantId);

      await createPrintJobForRound(auth.supabase, {
        restaurantId: auth.session.restaurantId,
        restaurantName: auth.session.restaurantName,
        sessionId: activeSessionId,
        roundId: round.id,
        tableNumber: table.table_number,
        tableLabel: table.label,
        roundNo: round.round_no,
        isReprint: false,
        waiterName: auth.session.name,
      });
    }
  }

  if (parsed.data.action === "mark_served" && activeSessionId) {
    await auth.supabase
      .from("order_rounds")
      .update({ status: "served", served_at: nowIso })
      .eq("restaurant_id", auth.session.restaurantId)
      .eq("session_id", activeSessionId)
      .eq("status", "confirmed");
  }

  // Resolve open alerts when relevant action is taken
  if (activeSessionId) {
    const resolveTypes =
      parsed.data.action === "seat_confirm"
        ? ["scan"]
        : parsed.data.action === "confirm_order"
          ? ["order_pending"]
          : parsed.data.action === "mark_paid" ||
              parsed.data.action === "clear_table"
            ? ["scan", "order_pending", "ring", "bill_requested"]
            : [];

    if (resolveTypes.length > 0) {
      await auth.supabase
        .from("staff_alerts")
        .update({ resolved_at: nowIso })
        .eq("restaurant_id", auth.session.restaurantId)
        .eq("session_id", activeSessionId)
        .in("type", resolveTypes)
        .is("resolved_at", null);
    }
  }

  await appendAuditLog(auth.supabase, {
    restaurantId: auth.session.restaurantId,
    sessionId: activeSessionId,
    actorType: "waiter",
    actorId: auth.session.staffId,
    action:
      parsed.data.action === "confirm_order"
        ? "order_confirmed"
        : parsed.data.action === "mark_served"
          ? "order_served"
          : parsed.data.action === "seat_confirm"
            ? "table_seated"
            : parsed.data.action,
    details: {
      tableNumber: table.table_number,
      fromState: currentState,
      toState: transition.nextState,
    },
  });

  return NextResponse.json({ ok: true, state: transition.nextState });
}
