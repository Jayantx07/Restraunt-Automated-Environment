import { NextResponse, type NextRequest } from "next/server";
import { removeOrReduceItemSchema } from "@/backend/domain/schemas";
import {
  requiresRemovalReason,
  type OrderRoundStatus,
} from "@/backend/domain/table-state";
import { scheduleBackgroundTask } from "@/backend/lib/background-tasks";
import { appendAuditLog } from "@/backend/lib/guest-session";
import { jsonError } from "@/backend/lib/http";
import { createVoidPrintJob } from "@/backend/lib/printing/kot-service";
import { broadcastRealtimeSync } from "@/backend/lib/realtime-broadcast";
import { requireStaffApiContext } from "@/backend/lib/staff-auth";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ roundId: string; itemId: string }> },
) {
  const auth = await requireStaffApiContext();
  if (!auth.ok) return auth.response;
  const { roundId, itemId } = await context.params;

  const body = await request.json().catch(() => null);
  const parsed = removeOrReduceItemSchema.safeParse({
    ...(body && typeof body === "object" ? body : {}),
    orderItemId: itemId,
  });
  if (!parsed.success) {
    return jsonError(
      parsed.error.issues[0]?.message ?? "Invalid item removal payload.",
      400,
    );
  }

  const { data: round } = await auth.supabase
    .from("order_rounds")
    .select("id, session_id, round_no, status")
    .eq("id", roundId)
    .eq("restaurant_id", auth.session.restaurantId)
    .maybeSingle();

  if (!round) {
    return jsonError("Order round not found.", 404);
  }

  const { data: item } = await auth.supabase
    .from("order_items")
    .select("id, name_snapshot, qty, variant, menu_items(veg, name_hi)")
    .eq("id", itemId)
    .eq("round_id", roundId)
    .eq("restaurant_id", auth.session.restaurantId)
    .maybeSingle();

  if (!item) {
    return jsonError("Order item not found.", 404);
  }

  const isPostPrint = requiresRemovalReason(round.status as OrderRoundStatus);
  const isReducing = parsed.data.newQty < Number(item.qty);
  if (
    isReducing &&
    isPostPrint &&
    (!parsed.data.reason || parsed.data.reason.trim().length < 2)
  ) {
    return jsonError(
      "A reason is required to remove or reduce an item after kitchen confirmation.",
      400,
    );
  }

  if (parsed.data.newQty === 0) {
    await auth.supabase
      .from("order_items")
      .delete()
      .eq("id", itemId)
      .eq("restaurant_id", auth.session.restaurantId);
  } else {
    await auth.supabase
      .from("order_items")
      .update({ qty: parsed.data.newQty })
      .eq("id", itemId)
      .eq("restaurant_id", auth.session.restaurantId);
  }

  if (isReducing && isPostPrint) {
    const { data: sessRow } = await auth.supabase
      .from("table_sessions")
      .select("dining_tables(table_number, label)")
      .eq("id", round.session_id)
      .eq("restaurant_id", auth.session.restaurantId)
      .maybeSingle();

    const rawTable = sessRow?.dining_tables;
    const tableMeta = Array.isArray(rawTable) ? rawTable[0] : rawTable;
    const rawMenu = item.menu_items;
    const menuMeta = Array.isArray(rawMenu) ? rawMenu[0] : rawMenu;

    await createVoidPrintJob(auth.supabase, {
      restaurantId: auth.session.restaurantId,
      restaurantName: auth.session.restaurantName,
      sessionId: round.session_id,
      roundId,
      tableNumber: Number(tableMeta?.table_number ?? 0),
      tableLabel: String(
        tableMeta?.label ?? `Table ${tableMeta?.table_number ?? ""}`,
      ),
      roundNo: Number(round.round_no),
      isReprint: false,
      waiterName: auth.session.name,
      reason: parsed.data.reason?.trim() ?? "",
      item: {
        name: item.name_snapshot,
        nameHi: menuMeta?.name_hi ?? null,
        qtyRemoved: Number(item.qty) - parsed.data.newQty,
        variant: item.variant ?? null,
        veg: menuMeta?.veg !== false,
      },
    });
  }

  scheduleBackgroundTask(async () => {
    await Promise.all([
      appendAuditLog(auth.supabase, {
        restaurantId: auth.session.restaurantId,
        sessionId: round.session_id,
        actorType: "waiter",
        actorId: auth.session.staffId,
        action: parsed.data.newQty === 0 ? "item_removed" : "item_reduced",
        details: {
          roundId,
          roundNo: round.round_no,
          itemId,
          name: item.name_snapshot,
          oldQty: item.qty,
          newQty: parsed.data.newQty,
          reason: parsed.data.reason ?? null,
        },
      }),
      broadcastRealtimeSync({
        restaurantId: auth.session.restaurantId,
        sessionId: round.session_id,
        scope: "kitchen",
      }),
    ]);
  });

  return NextResponse.json({ ok: true });
}
