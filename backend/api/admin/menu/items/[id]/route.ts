import { NextResponse, type NextRequest } from "next/server";
import { adminMenuItemPatchSchema } from "@/backend/domain/schemas";
import { requireAdminApiContext } from "@/backend/lib/admin-auth";
import { scheduleBackgroundTask } from "@/backend/lib/background-tasks";
import { appendAuditLog } from "@/backend/lib/guest-session";
import { jsonError } from "@/backend/lib/http";
import { broadcastRealtimeSync } from "@/backend/lib/realtime-broadcast";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminApiContext();
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("Invalid JSON body.", 400);
  }

  const parsed = adminMenuItemPatchSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      parsed.error.issues[0]?.message ?? "Invalid dish update.",
      400,
    );
  }

  const d = parsed.data;
  const updates: Record<string, unknown> = {};
  if (d.categoryId !== undefined) updates.category_id = d.categoryId;
  if (d.veg !== undefined) updates.veg = d.veg;
  if (d.nameEn !== undefined) updates.name_en = d.nameEn;
  if (d.nameHi !== undefined) updates.name_hi = d.nameHi || null;
  if (d.subtitleEn !== undefined) updates.subtitle_en = d.subtitleEn || null;
  if (d.subtitleHi !== undefined) updates.subtitle_hi = d.subtitleHi || null;
  if (d.description !== undefined) updates.description = d.description || null;
  if (d.photoUrl !== undefined) updates.photo_url = d.photoUrl || null;
  if (d.tags !== undefined) updates.tags = d.tags;
  if (d.spiceLevel !== undefined) updates.spice_level = d.spiceLevel ?? null;
  if (d.serves !== undefined) updates.serves = d.serves ?? null;
  if (d.isSignature !== undefined) updates.is_signature = d.isSignature;
  if (d.variants !== undefined) updates.variants = d.variants;
  if (d.pricePaise !== undefined) updates.price_paise = d.pricePaise;
  if (d.prepTimeMinutes !== undefined)
    updates.prep_time_minutes = d.prepTimeMinutes;
  if (d.available !== undefined) updates.available = d.available;
  if (d.sortOrder !== undefined) updates.sort_order = d.sortOrder;

  if (Object.keys(updates).length === 0) {
    return jsonError("No fields provided to update.", 400);
  }

  const { data, error } = await auth.supabase
    .from("menu_items")
    .update(updates)
    .eq("id", id)
    .eq("restaurant_id", auth.session.restaurantId)
    .select("*")
    .maybeSingle();

  if (error || !data) {
    return jsonError(error?.message ?? "Dish not found.", 404);
  }

  const action =
    d.available !== undefined && Object.keys(updates).length === 1
      ? d.available
        ? "dish_back_in_stock"
        : "dish_marked_out_of_stock"
      : d.pricePaise !== undefined && Object.keys(updates).length <= 2
        ? "dish_price_updated"
        : "dish_updated";

  scheduleBackgroundTask(async () => {
    await Promise.all([
      appendAuditLog(auth.supabase, {
        restaurantId: auth.session.restaurantId,
        sessionId: null,
        actorType: "admin",
        actorId: auth.session.staffId,
        action,
        details: {
          dishId: data.id,
          nameEn: data.name_en,
          available: data.available,
          pricePaise: data.price_paise,
        },
      }),
      broadcastRealtimeSync({
        restaurantId: auth.session.restaurantId,
        scope: "menu",
      }),
    ]);
  });

  return NextResponse.json({ item: data });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminApiContext();
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  const { data: existing } = await auth.supabase
    .from("menu_items")
    .select("id, name_en")
    .eq("id", id)
    .eq("restaurant_id", auth.session.restaurantId)
    .maybeSingle();

  if (!existing) {
    return jsonError("Dish not found.", 404);
  }

  const { error } = await auth.supabase
    .from("menu_items")
    .delete()
    .eq("id", id)
    .eq("restaurant_id", auth.session.restaurantId);

  if (error) {
    // If referenced by historical order_items, mark unavailable instead of failing FK constraint
    if (error.code === "23503") {
      await auth.supabase
        .from("menu_items")
        .update({ available: false })
        .eq("id", id)
        .eq("restaurant_id", auth.session.restaurantId);
      return jsonError(
        "This dish has past orders, so it was marked out-of-stock instead of permanently deleted.",
        409,
      );
    }
    return jsonError(error.message, 500);
  }

  scheduleBackgroundTask(async () => {
    await Promise.all([
      appendAuditLog(auth.supabase, {
        restaurantId: auth.session.restaurantId,
        sessionId: null,
        actorType: "admin",
        actorId: auth.session.staffId,
        action: "dish_deleted",
        details: { dishId: id, nameEn: existing.name_en },
      }),
      broadcastRealtimeSync({
        restaurantId: auth.session.restaurantId,
        scope: "menu",
      }),
    ]);
  });

  return NextResponse.json({ ok: true });
}
