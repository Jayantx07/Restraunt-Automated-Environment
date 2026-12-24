import { NextResponse, type NextRequest } from "next/server";
import {
  deriveTableStatus,
  type OrderRoundStatus,
  type TableState,
} from "@/backend/domain/table-state";
import { scheduleBackgroundTask } from "@/backend/lib/background-tasks";
import { appendAuditLog } from "@/backend/lib/guest-session";
import { jsonError } from "@/backend/lib/http";
import { requireKitchenApiContext } from "@/backend/lib/kitchen-auth";
import { broadcastRealtimeSync } from "@/backend/lib/realtime-broadcast";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ roundId: string }> },
) {
  const auth = await requireKitchenApiContext();
  if (!auth.ok) return auth.response;
  const { roundId } = await context.params;
  const nowIso = new Date().toISOString();

  const { data: round, error: roundErr } = await auth.supabase
    .from("order_rounds")
    .select(
      "id, round_no, status, session_id, table_sessions!inner(id, state, table_id, dining_tables(table_number, label))",
    )
    .eq("id", roundId)
    .eq("restaurant_id", auth.actor.restaurantId)
    .maybeSingle();

  if (roundErr || !round) {
    return jsonError("Order round not found.", 404);
  }

  if (round.status === "served") {
    return NextResponse.json({ ok: true, alreadyReady: true });
  }
  if (round.status !== "confirmed") {
    return jsonError(
      "Only confirmed kitchen rounds can be marked ready.",
      409,
    );
  }

  const rawSess = Array.isArray(round.table_sessions)
    ? round.table_sessions[0]
    : round.table_sessions;
  const sessObj = (rawSess ?? {}) as {
    id?: string;
    state?: TableState;
    table_id?: string;
    dining_tables?:
      | { table_number?: number; label?: string }
      | Array<{ table_number?: number; label?: string }>;
  };
  const rawTbl = Array.isArray(sessObj.dining_tables)
    ? sessObj.dining_tables[0]
    : sessObj.dining_tables;
  const tableNumber = Number(rawTbl?.table_number ?? 0);
  const currentTableState = (sessObj.state ?? "in_kitchen") as TableState;

  const [updateRoundRes, siblingRoundsRes, roundItemsRes] = await Promise.all([
    auth.supabase
      .from("order_rounds")
      .update({ status: "served", served_at: nowIso })
      .eq("id", roundId)
      .eq("restaurant_id", auth.actor.restaurantId)
      .eq("status", "confirmed")
      .select("id")
      .maybeSingle(),
    auth.supabase
      .from("order_rounds")
      .select("id, status")
      .eq("restaurant_id", auth.actor.restaurantId)
      .eq("session_id", round.session_id),
    auth.supabase
      .from("order_items")
      .select("name_snapshot, qty")
      .eq("restaurant_id", auth.actor.restaurantId)
      .eq("round_id", roundId)
      .order("created_at", { ascending: true }),
  ]);

  if (updateRoundRes.error) {
    return jsonError(updateRoundRes.error.message, 500);
  }

  const updatedRounds = ((siblingRoundsRes.data ?? []) as Array<{
    id: string;
    status: OrderRoundStatus;
  }>).map((r) => (r.id === roundId ? { ...r, status: "served" as const } : r));

  const derived = deriveTableStatus({ state: currentTableState }, updatedRounds);
  if (
    !derived.hasUnservedRounds &&
    currentTableState !== "bill_requested" &&
    currentTableState !== "paid" &&
    currentTableState !== "served"
  ) {
    await auth.supabase
      .from("table_sessions")
      .update({ state: "served" })
      .eq("id", round.session_id)
      .eq("restaurant_id", auth.actor.restaurantId);
  }

  const itemsList = (roundItemsRes.data ?? []) as Array<{
    name_snapshot: string;
    qty: number;
  }>;
  const itemsSummary =
    itemsList.length > 0
      ? itemsList
          .slice(0, 3)
          .map((i) => `${i.qty}× ${i.name_snapshot}`)
          .join(", ") + (itemsList.length > 3 ? ` +${itemsList.length - 3} more` : "")
      : `Round ${round.round_no}`;

  scheduleBackgroundTask(async () => {
    await Promise.all([
      appendAuditLog(auth.supabase, {
        restaurantId: auth.actor.restaurantId,
        sessionId: round.session_id,
        actorType: auth.actor.role === "admin" ? "admin" : "waiter",
        actorId: auth.actor.staffId,
        action: "kitchen_order_ready",
        details: {
          roundId,
          roundNo: round.round_no,
          tableNumber,
          itemsSummary,
        },
      }),
      broadcastRealtimeSync({
        restaurantId: auth.actor.restaurantId,
        sessionId: round.session_id,
        scope: "order_ready",
        readyNotice: {
          roundNo: Number(round.round_no),
          itemsSummary,
          tableNumber,
        },
      }),
    ]);
  });

  return NextResponse.json({
    ok: true,
    roundId,
    itemsSummary,
    tableNumber,
  });
}
