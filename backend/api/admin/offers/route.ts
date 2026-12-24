import { NextResponse, type NextRequest } from "next/server";
import { adminOfferSchema } from "@/backend/domain/schemas";
import { requireAdminApiContext } from "@/backend/lib/admin-auth";
import { scheduleBackgroundTask } from "@/backend/lib/background-tasks";
import { appendAuditLog } from "@/backend/lib/guest-session";
import { jsonError } from "@/backend/lib/http";
import { broadcastRealtimeSync } from "@/backend/lib/realtime-broadcast";

export async function POST(request: NextRequest) {
  const auth = await requireAdminApiContext();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("Invalid JSON body.", 400);
  }

  const parsed = adminOfferSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      parsed.error.issues[0]?.message ?? "Invalid offer data.",
      400,
    );
  }

  const d = parsed.data;
  const startAt = new Date(d.startAt);
  const endAt = new Date(d.endAt);
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) {
    return jsonError("Invalid start or end date.", 400);
  }
  if (endAt.getTime() <= startAt.getTime()) {
    return jsonError("End date must be after start date.", 400);
  }

  if (d.type === "free_item_when_buy_x") {
    if (!d.buyQty || !d.freeMenuItemId || !d.freeQty) {
      return jsonError(
        "Buy quantity, free item, and free quantity are required.",
        400,
      );
    }
    if (!d.triggerMenuItemId && !d.triggerCategoryId) {
      return jsonError(
        "Select a trigger dish or category for this offer.",
        400,
      );
    }
  } else {
    if (!d.percentOff) {
      return jsonError("Percentage discount (1-100%) is required.", 400);
    }
    if (!d.targetMenuItemId && !d.targetCategoryId) {
      return jsonError(
        "Select a target dish or category for this offer.",
        400,
      );
    }
  }

  const { data, error } = await auth.supabase
    .from("offers")
    .insert({
      restaurant_id: auth.session.restaurantId,
      name: d.name,
      banner_text: d.bannerText || null,
      type: d.type,
      active: d.active,
      start_at: startAt.toISOString(),
      end_at: endAt.toISOString(),
      trigger_menu_item_id: d.triggerMenuItemId ?? null,
      trigger_category_id: d.triggerCategoryId ?? null,
      buy_qty: d.buyQty ?? null,
      free_menu_item_id: d.freeMenuItemId ?? null,
      free_qty: d.freeQty ?? null,
      target_menu_item_id: d.targetMenuItemId ?? null,
      target_category_id: d.targetCategoryId ?? null,
      percent_off: d.percentOff ?? null,
    })
    .select("*")
    .single();

  if (error || !data) {
    return jsonError(error?.message ?? "Could not create offer.", 500);
  }

  scheduleBackgroundTask(async () => {
    await Promise.all([
      appendAuditLog(auth.supabase, {
        restaurantId: auth.session.restaurantId,
        sessionId: null,
        actorType: "admin",
        actorId: auth.session.staffId,
        action: "offer_created",
        details: { offerId: data.id, name: data.name, type: data.type },
      }),
      broadcastRealtimeSync({
        restaurantId: auth.session.restaurantId,
        scope: "menu",
      }),
    ]);
  });

  return NextResponse.json({ offer: data }, { status: 201 });
}
