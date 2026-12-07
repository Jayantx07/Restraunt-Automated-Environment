import { NextResponse, type NextRequest } from "next/server";
import { removeOrReduceItemSchema } from "@/domain/schemas";
import {
  requiresRemovalReason,
  type OrderRoundStatus,
} from "@/domain/table-state";
import { appendAuditLog } from "@/lib/guest-session";
import { jsonError } from "@/lib/http";
import { requireStaffApiContext } from "@/lib/staff-auth";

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
    .select("id, name_snapshot, qty")
    .eq("id", itemId)
    .eq("round_id", roundId)
    .eq("restaurant_id", auth.session.restaurantId)
    .maybeSingle();

  if (!item) {
    return jsonError("Order item not found.", 404);
  }

  const isReducing = parsed.data.newQty < Number(item.qty);
  if (
    isReducing &&
    requiresRemovalReason(round.status as OrderRoundStatus) &&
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

  await appendAuditLog(auth.supabase, {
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
  });

  return NextResponse.json({ ok: true });
}
