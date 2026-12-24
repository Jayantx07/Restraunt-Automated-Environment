import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { canGuestEditCart } from "@/backend/domain/table-state";
import {
  getOrCreateActiveSession,
  resolveTableBySlugAndToken,
  scheduleAuditLog,
} from "@/backend/lib/guest-session";
import { broadcastRealtimeSync } from "@/backend/lib/realtime-broadcast";
import { scheduleBackgroundTask } from "@/backend/lib/background-tasks";
import { jsonError } from "@/backend/lib/http";
import { createSupabaseAdminClient } from "@/backend/lib/supabase/server";

const updateQtySchema = z.object({
  qty: z.number().int().min(0).max(20),
});

export async function PATCH(
  request: NextRequest,
  context: {
    params: Promise<{
      restaurantSlug: string;
      tableToken: string;
      itemId: string;
    }>;
  },
) {
  const { restaurantSlug, tableToken, itemId } = await context.params;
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
  if (!session || !canGuestEditCart(session.state)) {
    return jsonError("Cart cannot be modified right now.", 403);
  }

  const body = await request.json().catch(() => null);
  const parsed = updateQtySchema.safeParse(body);
  if (!parsed.success) {
    return jsonError("Invalid quantity.", 400);
  }

  // Ensure the item belongs to a 'draft' round of this session & restaurant
  const { data: item } = await supabase
    .from("order_items")
    .select("id, round_id, qty, name_snapshot")
    .eq("id", itemId)
    .eq("restaurant_id", ctx.restaurant.id)
    .maybeSingle();

  if (!item) {
    return jsonError("Cart item not found.", 404);
  }

  const { data: round } = await supabase
    .from("order_rounds")
    .select("id, status, session_id")
    .eq("id", item.round_id)
    .eq("restaurant_id", ctx.restaurant.id)
    .eq("session_id", session.id)
    .maybeSingle();

  if (!round || round.status !== "draft") {
    return jsonError(
      "Only items in the unsubmitted cart can be changed by guests.",
      403,
    );
  }

  if (parsed.data.qty === 0) {
    await supabase
      .from("order_items")
      .delete()
      .eq("id", item.id)
      .eq("restaurant_id", ctx.restaurant.id);

    scheduleAuditLog(supabase, {
      restaurantId: ctx.restaurant.id,
      sessionId: session.id,
      actorType: "guest",
      action: "cart_item_removed",
      details: { orderItemId: item.id, name: item.name_snapshot },
    });
  } else {
    await supabase
      .from("order_items")
      .update({ qty: parsed.data.qty })
      .eq("id", item.id)
      .eq("restaurant_id", ctx.restaurant.id);

    scheduleAuditLog(supabase, {
      restaurantId: ctx.restaurant.id,
      sessionId: session.id,
      actorType: "guest",
      action: "cart_item_updated",
      details: {
        orderItemId: item.id,
        fromQty: item.qty,
        toQty: parsed.data.qty,
      },
    });
  }

  scheduleBackgroundTask(() =>
    broadcastRealtimeSync({
      restaurantId: ctx.restaurant.id,
      sessionId: session.id,
      scope: "session",
    }),
  );

  return NextResponse.json({ ok: true });
}
